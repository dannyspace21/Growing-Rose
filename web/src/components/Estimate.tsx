import type { Summary } from "@growing-rose/cycle-engine";
import { dateRange, plural } from "../format";

const CONTEXT_TEXT: Record<string, string> = {
  postpartum_or_breastfeeding: "recently giving birth or breastfeeding",
  hormonal_contraception: "using hormonal contraception",
  perimenopause: "perimenopause",
};

/** The next-period estimate, or a plain explanation of why there isn't one. */
export function NextPeriod({ summary, contextLabel }: { summary: Summary; contextLabel: string }) {
  const p = summary.prediction;
  if (p.status === "estimate") {
    return (
      <>
        <p className="big">
          Next period: <span className="estimate-tag">Estimate</span> {dateRange(p.earliestStart, p.latestStart)}
        </p>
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

export function FertilityUnavailable() {
  return (
    <p className="muted">
      Fertile-window and ovulation estimates are not available yet. They will only appear once their method is based
      on documented evidence and has been checked by a qualified clinician. <a href="#learn">Why</a>
    </p>
  );
}
