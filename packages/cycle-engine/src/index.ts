/**
 * Growing Rose cycle engine.
 *
 * Pure functions over the user's own recorded period start/end dates.
 * It never generates observations, never assumes a 28-day cycle or day-14
 * ovulation, and abstains when there is not enough history.
 *
 * Method and parameters are described in docs/proposal/PROPOSAL.md §6.3 and are
 * PENDING CLINICAL REVIEW. Fertile-window and ovulation estimates are not
 * implemented: their method must first be sourced in the evidence register and
 * approved by the clinical reviewer.
 *
 * The same behaviour is pinned by the shared test vectors in spec/cycle-vectors,
 * which any other implementation (for example the iOS app) must also pass.
 */

export const ENGINE_VERSION = "0.1.0";

/** Proposed starting parameters. Status: pending clinical review (proposal §6.3). */
export const PARAMETERS = {
  /** Completed cycles needed before a next-period range is shown. */
  minCompletedCycles: 3,
  /** Number of most recent completed cycles used for the range. */
  recentCycleWindow: 6,
} as const;

export const METHOD_ID = "calendar-range-v1";

/** A calendar date, YYYY-MM-DD, in the user's local calendar. */
export type ISODate = string;

export interface PeriodInput {
  start: ISODate;
  /** Last day of bleeding, inclusive. Null or absent while ongoing or not logged. */
  end?: ISODate | null;
}

/**
 * Optional context the user may report. Predictions are not supported for some
 * contexts until their evidence has been reviewed (proposal D4).
 */
export type UserContext =
  | "none"
  | "prefer_not_to_say"
  | "postpartum_or_breastfeeding"
  | "hormonal_contraception"
  | "perimenopause";

export const UNSUPPORTED_CONTEXTS: ReadonlySet<UserContext> = new Set([
  "postpartum_or_breastfeeding",
  "hormonal_contraception",
  "perimenopause",
]);

export interface EngineInput {
  periods: PeriodInput[];
  today: ISODate;
  context?: UserContext;
}

export interface CompletedCycle {
  /** First day of the period that starts the cycle. */
  start: ISODate;
  /** First day of the next recorded period. */
  nextStart: ISODate;
  /** Days from start to nextStart. */
  length: number;
  /** Days of the period that starts the cycle, inclusive, if an end was logged. */
  periodLength: number | null;
}

export type NoPredictionReason = "no_periods" | "insufficient_history" | "unsupported_context";

export type Prediction =
  | {
      status: "estimate";
      method: typeof METHOD_ID;
      /** Earliest and latest estimated first day of the next period, inclusive. */
      earliestStart: ISODate;
      latestStart: ISODate;
      basis: { cyclesUsed: number; shortestCycle: number; longestCycle: number };
      /** True when today is after latestStart and no newer period is recorded. */
      pastEstimate: boolean;
    }
  | {
      status: "none";
      reason: NoPredictionReason;
      completedCycles: number;
      /** Completed cycles needed, for reason insufficient_history. */
      needed?: number;
    };

export type Warning = "future_periods_ignored" | "duplicate_starts_ignored";

export interface Summary {
  engineVersion: string;
  today: ISODate;
  /** Day 1 is the first day of the most recent period started on or before today. */
  cycleDay: number | null;
  latestPeriod: { start: ISODate; end: ISODate | null } | null;
  /** True when today falls inside the most recent period (end logged and today <= end, or end not logged and today == start). */
  inPeriodToday: boolean;
  /** Chronological completed cycles from the user's records. */
  completedCycles: CompletedCycle[];
  prediction: Prediction;
  /** Not implemented on purpose until the method is clinically reviewed. */
  fertility: { status: "unavailable"; reason: "pending_clinical_review" };
  warnings: Warning[];
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** Parses YYYY-MM-DD into a day number. Throws on malformed or impossible dates. */
export function toDayNumber(date: ISODate): number {
  const m = DATE_RE.exec(date);
  if (!m) throw new RangeError(`Invalid date: ${date}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    throw new RangeError(`Invalid date: ${date}`);
  }
  return ms / DAY_MS;
}

export function fromDayNumber(day: number): ISODate {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function isValidDate(date: unknown): date is ISODate {
  if (typeof date !== "string") return false;
  try {
    toDayNumber(date);
    return true;
  } catch {
    return false;
  }
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromDayNumber(toDayNumber(date) + days);
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return toDayNumber(to) - toDayNumber(from);
}

export function summarize(input: EngineInput): Summary {
  const today = toDayNumber(input.today);
  const warnings: Warning[] = [];

  // Only periods that have started on or before today count. Future entries are ignored.
  const parsed = input.periods.map((p) => ({
    start: toDayNumber(p.start),
    end: p.end ? toDayNumber(p.end) : null,
  }));
  const past = parsed.filter((p) => p.start <= today);
  if (past.length !== parsed.length) warnings.push("future_periods_ignored");

  // Sort and drop repeated start dates (keep the entry with an end date, if any).
  past.sort((a, b) => a.start - b.start || (b.end ?? -Infinity) - (a.end ?? -Infinity));
  const periods: { start: number; end: number | null }[] = [];
  for (const p of past) {
    const last = periods[periods.length - 1];
    if (last && last.start === p.start) {
      if (!warnings.includes("duplicate_starts_ignored")) warnings.push("duplicate_starts_ignored");
      continue;
    }
    periods.push(p);
  }

  const completedCycles: CompletedCycle[] = [];
  for (let i = 0; i + 1 < periods.length; i++) {
    const cur = periods[i]!;
    const next = periods[i + 1]!;
    completedCycles.push({
      start: fromDayNumber(cur.start),
      nextStart: fromDayNumber(next.start),
      length: next.start - cur.start,
      periodLength: cur.end !== null && cur.end >= cur.start ? cur.end - cur.start + 1 : null,
    });
  }

  const latest = periods[periods.length - 1] ?? null;
  const cycleDay = latest ? today - latest.start + 1 : null;
  const inPeriodToday = latest
    ? latest.end !== null
      ? today >= latest.start && today <= latest.end
      : today === latest.start
    : false;

  const prediction = predict(latest?.start ?? null, completedCycles, today, input.context ?? "none");

  return {
    engineVersion: ENGINE_VERSION,
    today: input.today,
    cycleDay,
    latestPeriod: latest
      ? { start: fromDayNumber(latest.start), end: latest.end !== null ? fromDayNumber(latest.end) : null }
      : null,
    inPeriodToday,
    completedCycles,
    prediction,
    fertility: { status: "unavailable", reason: "pending_clinical_review" },
    warnings,
  };
}

function predict(
  latestStart: number | null,
  cycles: CompletedCycle[],
  today: number,
  context: UserContext,
): Prediction {
  const completed = cycles.length;
  if (UNSUPPORTED_CONTEXTS.has(context)) {
    return { status: "none", reason: "unsupported_context", completedCycles: completed };
  }
  if (latestStart === null) {
    return { status: "none", reason: "no_periods", completedCycles: 0 };
  }
  if (completed < PARAMETERS.minCompletedCycles) {
    return {
      status: "none",
      reason: "insufficient_history",
      completedCycles: completed,
      needed: PARAMETERS.minCompletedCycles,
    };
  }
  const recent = cycles.slice(-PARAMETERS.recentCycleWindow).map((c) => c.length);
  const shortest = Math.min(...recent);
  const longest = Math.max(...recent);
  const latestEstimate = latestStart + longest;
  return {
    status: "estimate",
    method: METHOD_ID,
    earliestStart: fromDayNumber(latestStart + shortest),
    latestStart: fromDayNumber(latestEstimate),
    basis: { cyclesUsed: recent.length, shortestCycle: shortest, longestCycle: longest },
    pastEstimate: today > latestEstimate,
  };
}
