/**
 * Growing Rose cycle engine.
 *
 * Pure functions over the user's own recorded period start/end dates.
 * It never generates observations, never assumes a 28-day cycle or day-14
 * ovulation, and abstains when there is not enough history.
 *
 * Method and parameters are described in docs/proposal/PROPOSAL.md §6.3 and are
 * PENDING CLINICAL REVIEW.
 *
 * Ovulation and fertile-window estimates (decision D7, product owner) are
 * calendar arithmetic: they count back from the estimated next period using a
 * range of luteal-phase lengths, and then extend the fertile window back from
 * ovulation. They are estimates only. They are never a confirmation of
 * ovulation, never a "safe day", and are not contraception. The parameters are
 * deliberately wide and are listed in docs/medical/evidence-register.md.
 *
 * The same behaviour is pinned by the shared test vectors in spec/cycle-vectors,
 * which any other implementation (for example the iOS app) must also pass.
 */

export const ENGINE_VERSION = "0.2.0";

/** Proposed starting parameters. Status: pending clinical review (proposal §6.3). */
export const PARAMETERS = {
  /** Completed cycles needed before a next-period range is shown. */
  minCompletedCycles: 3,
  /** Number of most recent completed cycles used for the range. */
  recentCycleWindow: 6,
  /**
   * Luteal phase = days from ovulation to the first day of the next period.
   * "possible" is a wide range used for the outer estimate; "typical" is the
   * narrower range used for the "most likely" estimate.
   */
  lutealPossible: { min: 10, max: 16 },
  lutealTypical: { min: 12, max: 14 },
  /** Days before ovulation on which intercourse can lead to pregnancy (sperm survive up to about 5 days). */
  fertileDaysBeforeOvulation: 5,
} as const;

export const METHOD_ID = "calendar-range-v1";
export const FERTILITY_METHOD_ID = "calendar-luteal-v1";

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

export interface DateSpan {
  /** First day, inclusive. */
  start: ISODate;
  /** Last day, inclusive. */
  end: ISODate;
}

export type Prediction =
  | {
      status: "estimate";
      method: typeof METHOD_ID;
      /** Earliest and latest estimated first day of the next period, inclusive. */
      earliestStart: ISODate;
      latestStart: ISODate;
      /**
       * The middle half of the user's own recent cycle lengths (rounded inward),
       * as the first day of the next period. Always inside earliestStart..latestStart.
       */
      likelyStart: ISODate;
      likelyEnd: ISODate;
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

export type FertilityUnavailableReason = NoPredictionReason | "period_overdue";

export type Fertility =
  | {
      status: "estimate";
      method: typeof FERTILITY_METHOD_ID;
      /** Estimated ovulation day: a wide "possible" range and a narrower "likely" range. */
      ovulation: { possible: DateSpan; likely: DateSpan };
      /** Days on which intercourse could lead to pregnancy, if ovulation happens in the matching range. */
      fertileWindow: { possible: DateSpan; likely: DateSpan };
      assumptions: {
        lutealPossible: { min: number; max: number };
        lutealTypical: { min: number; max: number };
        fertileDaysBeforeOvulation: number;
      };
    }
  | { status: "unavailable"; reason: FertilityUnavailableReason };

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
  /** Calendar-based estimate for the current cycle. Not a confirmation of ovulation. */
  fertility: Fertility;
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
    fertility: estimateFertility(prediction, latest?.start ?? null),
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
  const sorted = [...recent].sort((a, b) => a - b);
  let likelyLo = Math.ceil(quantile(sorted, 0.25) - 1e-9);
  let likelyHi = Math.floor(quantile(sorted, 0.75) + 1e-9);
  if (likelyLo > likelyHi) likelyLo = likelyHi = Math.round(quantile(sorted, 0.5));
  return {
    status: "estimate",
    method: METHOD_ID,
    earliestStart: fromDayNumber(latestStart + shortest),
    latestStart: fromDayNumber(latestEstimate),
    likelyStart: fromDayNumber(latestStart + likelyLo),
    likelyEnd: fromDayNumber(latestStart + likelyHi),
    basis: { cyclesUsed: recent.length, shortestCycle: shortest, longestCycle: longest },
    pastEstimate: today > latestEstimate,
  };
}

/** Linear-interpolated quantile of an ascending list. */
function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/**
 * Counts back from the estimated next period. Ovulation is estimated to be
 * lutealPossible.max..min days before the earliest..latest next period (wide), and
 * lutealTypical.max..min days before the likely range (narrow). The fertile
 * window starts fertileDaysBeforeOvulation days before the earliest possible
 * ovulation and ends on the latest. Nothing is shown before day 1 of the cycle.
 */
function estimateFertility(prediction: Prediction, latestStart: number | null): Fertility {
  if (prediction.status === "none") return { status: "unavailable", reason: prediction.reason };
  if (prediction.pastEstimate || latestStart === null) return { status: "unavailable", reason: "period_overdue" };

  const P = PARAMETERS;
  const span = (start: number, end: number): DateSpan => {
    const s = Math.max(start, latestStart);
    return { start: fromDayNumber(s), end: fromDayNumber(Math.max(end, s)) };
  };
  const earliest = toDayNumber(prediction.earliestStart);
  const latest = toDayNumber(prediction.latestStart);
  const likelyFrom = toDayNumber(prediction.likelyStart);
  const likelyTo = toDayNumber(prediction.likelyEnd);

  const ovPossible = span(earliest - P.lutealPossible.max, latest - P.lutealPossible.min);
  const ovLikely = span(likelyFrom - P.lutealTypical.max, likelyTo - P.lutealTypical.min);
  const before = P.fertileDaysBeforeOvulation;
  const fertile = (ov: DateSpan) => span(toDayNumber(ov.start) - before, toDayNumber(ov.end));

  return {
    status: "estimate",
    method: FERTILITY_METHOD_ID,
    ovulation: { possible: ovPossible, likely: ovLikely },
    fertileWindow: { possible: fertile(ovPossible), likely: fertile(ovLikely) },
    assumptions: {
      lutealPossible: { ...P.lutealPossible },
      lutealTypical: { ...P.lutealTypical },
      fertileDaysBeforeOvulation: before,
    },
  };
}
