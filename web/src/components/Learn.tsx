import { ENGINE_VERSION, METHOD_ID, PARAMETERS } from "@growing-rose/cycle-engine";

/**
 * Explains what the app does and does not do. This text describes the app's own
 * method and limits only; medical education articles will be added from the
 * evidence register, with sources and review dates, after clinical review.
 */
export function Learn() {
  return (
    <section className="stack">
      <h1>Learn</h1>

      <article className="card stack">
        <h2>How the next-period estimate works</h2>
        <p>
          Once you have logged at least {PARAMETERS.minCompletedCycles} complete cycles, Growing Rose looks at up to your{" "}
          {PARAMETERS.recentCycleWindow} most recent cycle lengths. The estimate starts on the day your shortest recent
          cycle would end, and finishes on the day your longest recent cycle would end.
        </p>
        <p>
          It uses only your own records. It does not assume a 28-day cycle. If your cycles vary a lot, the range is wide;
          that is an honest reflection of your history, not an error.
        </p>
        <p>With fewer than {PARAMETERS.minCompletedCycles} complete cycles, the app shows no estimate rather than a guess.</p>
      </article>

      <article className="card stack">
        <h2>Why there is no fertile-window or ovulation estimate yet</h2>
        <p>
          Growing Rose will only show these once the method behind them is based on documented evidence and has been
          checked by a qualified clinician. Counting days on a calendar cannot confirm whether or when ovulation
          happened.
        </p>
      </article>

      <article className="card stack">
        <h2>What Growing Rose is not</h2>
        <ul>
          <li>It is not a method of contraception. Do not use it to decide when unprotected sex is "safe".</li>
          <li>It cannot tell you whether you are pregnant.</li>
          <li>It cannot diagnose any condition.</li>
        </ul>
        <p>If you have concerns about your periods or your health, talk to a qualified healthcare professional.</p>
      </article>

      <article className="card stack">
        <h2>Review status</h2>
        <p className="muted">
          Method {METHOD_ID}, engine version {ENGINE_VERSION}. The method and its parameters are pending review by a
          qualified clinician. Growing Rose has not been clinically reviewed or medically validated.
        </p>
      </article>
    </section>
  );
}
