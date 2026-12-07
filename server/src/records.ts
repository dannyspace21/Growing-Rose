import { z } from "zod";
import { isValidDate } from "@growing-rose/cycle-engine";
import { decryptJson, encryptJson } from "./crypto.ts";
import type { DB } from "./db.ts";

/**
 * Every piece of health data is a "record": a small JSON document, encrypted at
 * rest, with a kind, a client-generated id, a server timestamp and a sync sequence.
 * Deleting leaves a tombstone (no payload) so other devices learn about it.
 */

const isoDate = z.string().refine(isValidDate, "Must be a valid date, YYYY-MM-DD");

export const PeriodData = z
  .object({ start: isoDate, end: isoDate.nullable() })
  .strict()
  .refine((p) => p.end === null || p.end >= p.start, { message: "End date is before start date", path: ["end"] });

export const FLOW = ["none", "spotting", "light", "medium", "heavy"] as const;

/** Fixed vocabularies keep stored data consistent. Labels live in the web app. */
export const SYMPTOMS = [
  "cramps", "headache", "backache", "breast_tenderness", "bloating", "nausea", "fatigue", "acne",
  "food_cravings", "poor_sleep", "diarrhea", "constipation", "dizziness", "pelvic_pain",
] as const;
export const MOODS = ["calm", "happy", "energetic", "sensitive", "irritable", "anxious", "sad", "low_energy"] as const;
/** Cervical fluid, as commonly described in fertility-awareness education. */
export const CERVICAL_FLUID = ["none_dry", "sticky", "creamy", "watery", "egg_white"] as const;
export const OVULATION_TEST = ["negative", "faint", "positive"] as const;
export const PREGNANCY_TEST = ["negative", "positive", "invalid"] as const;
export const INTIMACY = ["protected", "unprotected", "not_specified"] as const;

const Bbt = z
  .object({
    value: z.number().finite(),
    unit: z.enum(["C", "F"]),
    /** Time of the reading, HH:MM, 24-hour. */
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    /** Context that can affect a reading, in the user's words (for example "slept badly"). */
    context: z.string().max(200).optional(),
  })
  .strict()
  .refine((b) => (b.unit === "C" ? b.value >= 34 && b.value <= 42 : b.value >= 93 && b.value <= 108), {
    message: "That temperature is outside the range a thermometer reading would normally be",
    path: ["value"],
  });

const Weight = z
  .object({ value: z.number().finite(), unit: z.enum(["kg", "lb"]) })
  .strict()
  .refine((w) => (w.unit === "kg" ? w.value >= 20 && w.value <= 400 : w.value >= 44 && w.value <= 880), {
    message: "That weight is outside the expected range",
    path: ["value"],
  });

const uniqueSet = <T extends z.ZodType>(item: T, max: number) =>
  z.array(item).max(max).refine((a) => new Set(a).size === a.length, "Duplicate entries");

export const DayLogData = z
  .object({
    date: isoDate,
    flow: z.enum(FLOW).optional(),
    symptoms: uniqueSet(z.enum(SYMPTOMS), SYMPTOMS.length).optional(),
    /** Overall pain, 0 (none) to 10 (worst). */
    pain: z.number().int().min(0).max(10).optional(),
    mood: uniqueSet(z.enum(MOODS), MOODS.length).optional(),
    cervicalFluid: z.enum(CERVICAL_FLUID).optional(),
    bbt: Bbt.optional(),
    ovulationTest: z.enum(OVULATION_TEST).optional(),
    pregnancyTest: z.enum(PREGNANCY_TEST).optional(),
    medication: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
    intimacy: z.enum(INTIMACY).optional(),
    weight: Weight.optional(),
    note: z.string().max(2000).optional(),
  })
  .strict();

export const CONTEXTS = [
  "none",
  "prefer_not_to_say",
  "postpartum_or_breastfeeding",
  "hormonal_contraception",
  "perimenopause",
] as const;

/** Which optional observations the person wants to see in the daily log. Everything is off unless chosen. */
export const TRACKING_KEYS = [
  "symptoms", "mood", "cervicalFluid", "bbt", "tests", "medication", "intimacy", "weight",
] as const;

export const SettingsData = z
  .object({
    context: z.enum(CONTEXTS),
    tracking: z.object(Object.fromEntries(TRACKING_KEYS.map((k) => [k, z.boolean().optional()]))).strict().optional(),
    /** Show the estimated ovulation and fertile window. Default on. */
    showFertility: z.boolean().optional(),
    /** Highlight the most likely days for the next period. Default on. */
    showLikely: z.boolean().optional(),
    /** Show a gentle in-app heads-up when the next period may be close. Default on. */
    reminders: z.boolean().optional(),
    /** First day of the week in the calendar: 0 = Sunday, 1 = Monday. */
    weekStart: z.union([z.literal(0), z.literal(1)]).optional(),
    bbtUnit: z.enum(["C", "F"]).optional(),
    weightUnit: z.enum(["kg", "lb"]).optional(),
  })
  .strict();

export const KIND_SCHEMAS = {
  period: PeriodData,
  daylog: DayLogData,
  settings: SettingsData,
} as const;

export type Kind = keyof typeof KIND_SCHEMAS;
export const KINDS = Object.keys(KIND_SCHEMAS) as Kind[];

/** Client ids: a UUID, or the fixed id "settings" for the one settings record. */
export const RecordId = z.union([z.uuid(), z.literal("settings")]);

export interface RecordOut {
  id: string;
  kind: Kind;
  seq: number;
  updatedAt: string;
  deletedAt: string | null;
  data: unknown | null;
}

interface Row {
  account_id: string;
  id: string;
  kind: Kind;
  seq: number;
  updated_at: string;
  deleted_at: string | null;
  payload: Buffer | null;
}

export class RecordError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly current?: RecordOut,
  ) {
    super(message);
  }
}

const aad = (accountId: string, kind: string, id: string) => `${accountId}|${kind}|${id}`;

export class RecordStore {
  constructor(
    private readonly db: DB,
    private readonly key: Buffer,
  ) {}

  private nextSeq(): number {
    const row = this.db
      .prepare("UPDATE counters SET value = value + 1 WHERE name = 'record_seq' RETURNING value")
      .get() as { value: number };
    return row.value;
  }

  private toOut(row: Row): RecordOut {
    return {
      id: row.id,
      kind: row.kind,
      seq: row.seq,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
      data: row.payload ? decryptJson(this.key, row.payload, aad(row.account_id, row.kind, row.id)) : null,
    };
  }

  /** All records changed after `since` (a seq), including tombstones. */
  changes(accountId: string, since = 0): { records: RecordOut[]; cursor: number } {
    const rows = this.db
      .prepare("SELECT * FROM records WHERE account_id = ? AND seq > ? ORDER BY seq")
      .all(accountId, since) as Row[];
    const records = rows.map((r) => this.toOut(r));
    const cursor = rows.length ? rows[rows.length - 1]!.seq : since;
    return { records, cursor };
  }

  /** Live (not deleted) records of one kind. */
  live(accountId: string, kind: Kind): RecordOut[] {
    const rows = this.db
      .prepare("SELECT * FROM records WHERE account_id = ? AND kind = ? AND deleted_at IS NULL")
      .all(accountId, kind) as Row[];
    return rows.map((r) => this.toOut(r));
  }

  get(accountId: string, id: string): RecordOut | null {
    const row = this.db.prepare("SELECT * FROM records WHERE account_id = ? AND id = ?").get(accountId, id) as
      | Row
      | undefined;
    return row ? this.toOut(row) : null;
  }

  /**
   * Create or replace a record. To replace an existing record the caller must send
   * the updatedAt it last saw (baseUpdatedAt); otherwise it gets a 409 conflict with
   * the current copy, so edits from another device are never silently overwritten.
   */
  put(accountId: string, id: string, kind: Kind, input: unknown, baseUpdatedAt?: string | null): RecordOut {
    const parsed = KIND_SCHEMAS[kind].safeParse(input);
    if (!parsed.success) {
      throw new RecordError(400, "invalid", parsed.error.issues.map((i) => i.message).join("; "));
    }
    const data = parsed.data;
    if (kind === "settings" && id !== "settings") throw new RecordError(400, "invalid", "Settings id must be 'settings'");
    if (kind !== "settings" && id === "settings") throw new RecordError(400, "invalid", "Reserved id");

    return this.db.transaction(() => {
      const existing = this.get(accountId, id);
      if (existing && existing.kind !== kind) throw new RecordError(400, "invalid", "Record kind cannot change");
      if (existing && !existing.deletedAt && existing.updatedAt !== baseUpdatedAt) {
        throw new RecordError(409, "conflict", "This record was changed elsewhere", existing);
      }
      this.checkConstraints(accountId, id, kind, data);
      const now = new Date().toISOString();
      const seq = this.nextSeq();
      const payload = encryptJson(this.key, data, aad(accountId, kind, id));
      this.db
        .prepare(
          `INSERT INTO records (account_id, id, kind, seq, updated_at, deleted_at, payload)
           VALUES (?, ?, ?, ?, ?, NULL, ?)
           ON CONFLICT (account_id, id) DO UPDATE SET seq = excluded.seq, updated_at = excluded.updated_at,
             deleted_at = NULL, payload = excluded.payload`,
        )
        .run(accountId, id, kind, seq, now, payload);
      return { id, kind, seq, updatedAt: now, deletedAt: null, data };
    })();
  }

  remove(accountId: string, id: string, baseUpdatedAt?: string | null): RecordOut {
    return this.db.transaction(() => {
      const existing = this.get(accountId, id);
      if (!existing) throw new RecordError(404, "not_found", "No such record");
      if (existing.deletedAt) return existing;
      if (existing.updatedAt !== baseUpdatedAt) {
        throw new RecordError(409, "conflict", "This record was changed elsewhere", existing);
      }
      const now = new Date().toISOString();
      const seq = this.nextSeq();
      this.db
        .prepare("UPDATE records SET seq = ?, updated_at = ?, deleted_at = ?, payload = NULL WHERE account_id = ? AND id = ?")
        .run(seq, now, now, accountId, id);
      return { ...existing, seq, updatedAt: now, deletedAt: now, data: null };
    })();
  }

  private checkConstraints(accountId: string, id: string, kind: Kind, data: unknown): void {
    if (kind === "period") {
      const p = data as z.infer<typeof PeriodData>;
      for (const other of this.live(accountId, "period")) {
        if (other.id === id) continue;
        const o = other.data as z.infer<typeof PeriodData>;
        // An open period (no end) occupies only its start day for overlap purposes.
        const aEnd = p.end ?? p.start;
        const bEnd = o.end ?? o.start;
        if (p.start <= bEnd && o.start <= aEnd) {
          throw new RecordError(400, "overlap", `Overlaps the period starting ${o.start}`);
        }
      }
    }
    if (kind === "daylog") {
      const d = data as z.infer<typeof DayLogData>;
      for (const other of this.live(accountId, "daylog")) {
        if (other.id !== id && (other.data as z.infer<typeof DayLogData>).date === d.date) {
          throw new RecordError(400, "duplicate", "There is already a log for this date");
        }
      }
    }
  }
}
