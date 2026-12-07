import { PARAMETERS, type Summary } from "@growing-rose/cycle-engine";
import { dateRange, daysBetween, plural } from "../format";

const CONTEXT_TEXT: Record<string, string> = {
  postpartum_or_breastfeeding: "recently giving birth or breastfeeding",
  hormonal_contraception: "using hormonal contraception",
  perimenopause: "perimenopause",
};

/** The next-period estimate, or a plain explanation of why there isn't one. */
export function NextPeriod({
  summary,
  contextLabel,
  showLikely = true,
}: {
  summary: Summary;
  contextLabel: string;
  showLikely?: boolean;
}) {
  const p = summary.prediction;
  if (p.status === "estimate") {
    const narrower = p.likelyStart !== p.earliestStart || p.likelyEnd !== p.latestStart;
    return (
      <>
        <p className="big">
          Next period: <span className="estimate-tag">Estimate</span> {dateRange(p.earliestStart, p.latestStart)}
        </p>
        {showLikely && narrower && (
          <p>
            Most likely: <strong>{dateRange(p.likelyStart, p.likelyEnd)}</strong>{" "}
            <span className="muted">(the middle of your own recent cycles)</span>
          </p>
        )}
        <p className="muted">
          Based only on your last {plural(p.basis.cyclesUsed, "cycle")} ({p.basis.shortestCycle}
          {p.basis.shortestCycle !== p.basis.longestCycle ? `–${p.basis.longestCycle}` : ""} days). Cycles vary, so your
          period may start outside this range. <a href="#learn">How this works</a>
        </p>
        {p.pastEstimate && (
          <p className="note">
            No period has been logged by the end of this range. Estimates are often off when cycles vary. If you have
            concerns, talk to a healthcare professional.
          </p>
        )}
      </>
    );
  }
  if (p.reason === "no_periods") return <p>Log a period to get started. You can also add past periods from the Calendar.</p>;
  if (p.reason === "insufficient_history") {
    return (
      <p>
        <strong>No estimate yet.</strong> Estimates start once you have logged {p.needed} complete cycles; you have{" "}
        {p.completedCycles}. Adding past periods from the Calendar helps.
      </p>
    );
  }
  return (
    <p>
      <strong>No estimate.</strong> You told us about {CONTEXT_TEXT[contextLabel] ?? "a situation"}. Growing Rose does not
      make estimates for this yet, because its method has not been reviewed for it. Your logs are still kept. You can
      change this in Settings.
    </p>
  );
}

/** Ovulation and fertile-window estimate, always labelled as an estimate with its limits. */
export function FertilityEstimate({ summary, contextLabel }: { summary: Summary; contextLabel: string }) {
  const f = summary.fertility;
  if (f.status === "unavailable") {
    return (
      <p className="muted">
        {f.reason === "period_overdue"
          ? "Your period is later than the estimated range, so a calendar cannot estimate ovulation for this cycle. Cycles can be longer than usual for many reasons. If you are concerned, talk to a healthcare professional."
          : f.reason === "unsupported_context"
            ? `No estimate, because you told us about ${CONTEXT_TEXT[contextLabel] ?? "a situation"} that this method has not been reviewed for.`
            : "Shown once your next-period estimate is available, which needs a few complete cycles."}
      </p>
    );
  }
  const likelyFertile = f.fertileWindow.likely;
  const possibleFertile = f.fertileWindow.possible;
  const likelyOv = f.ovulation.likely;
  const possibleOv = f.ovulation.possible;
  const a = f.assumptions;
  return (
    <div className="stack">
      <p className="big">
        <span className="estimate-tag">Estimate</span> Most likely fertile days:{" "}
        <strong>{dateRange(likelyFertile.start, likelyFertile.end)}</strong>
      </p>
      <p>
        Ovulation, most likely: <strong>{dateRange(likelyOv.start, likelyOv.end)}</strong>
      </p>
      <p className="muted">
        Wider possible range: fertile days {dateRange(possibleFertile.start, possibleFertile.end)}, ovulation{" "}
        {dateRange(possibleOv.start, possibleOv.end)}. Ovulation can fall outside even the wider range.
      </p>
      <p className="note">
        This is an <strong>estimate from counting calendar days</strong>. It does not show that ovulation has happened or
        will happen, and timing can change from one cycle to the next. <strong>It is not contraception.</strong> Do not
        use it to decide when unprotected sex is safe.
      </p>
      <details>
        <summary>How these dates are worked out</summary>
        <p className="muted">
          Growing Rose counts back from your estimated next period. Most likely: {a.lutealTypical.min}–{a.lutealTypical.max}{" "}
          days before it. Possible: {a.lutealPossible.min}–{a.lutealPossible.max} days before it. The fertile days start{" "}
          {a.fertileDaysBeforeOvulation} days before ovulation and end on the last possible ovulation day. These numbers
          are wide on purpose and are still waiting for review by a qualified clinician.{" "}
          <a href="#learn">Read more</a>
        </p>
      </details>
    </div>
  );
}

/** A gentle in-app heads-up shortly before the estimated range. Nothing is sent anywhere. */
export function PeriodHeadsUp({ summary, today }: { summary: Summary; today: string }) {
  const p = summary.prediction;
  if (p.status !== "estimate" || p.pastEstimate || summary.inPeriodToday) return null;
  const until = daysBetween(today, p.earliestStart);
  if (until > 3 || today > p.latestStart) return null;
  return (
    <div className="banner" role="status">
      {until > 0
        ? `Heads-up: your period could start as early as ${until === 1 ? "tomorrow" : `in ${until} days`}.`
        : "Heads-up: you are in the estimated range for your next period."}
    </div>
  );
}

export const MIN_CYCLES = PARAMETERS.minCompletedCycles;
