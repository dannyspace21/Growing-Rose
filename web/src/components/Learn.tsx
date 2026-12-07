import { ENGINE_VERSION, FERTILITY_METHOD_ID, METHOD_ID, PARAMETERS } from "@growing-rose/cycle-engine";

/**
 * Educational text. Every claim here is listed, with its source and review status, in
 * docs/medical/evidence-register.md. Nothing on this page has been reviewed by a clinician yet.
 */
export function Learn() {
  const P = PARAMETERS;
  return (
    <section className="stack">
      <h1>Learn</h1>

      <p className="note">
        Written for education, not medical advice. This text has <strong>not yet been reviewed by a clinician</strong>.
        Bodies and cycles differ, and these descriptions cannot tell you what is happening in yours.
      </p>

      <article className="card stack">
        <h2>The cycle in four phases</h2>
        <p>
          A menstrual cycle is counted from the first day of one period to the day before the next. Hormones from the
          brain and the ovaries move the cycle through phases. The timing of each phase differs between people, and
          between cycles in the same person.
        </p>
        <ol className="stack">
          <li>
            <strong>Menstruation.</strong> The uterine lining that built up in the last cycle is shed as a period.
            Hormone levels are low.
          </li>
          <li>
            <strong>Follicular phase.</strong> From the start of the period until ovulation. The brain releases
            follicle-stimulating hormone (FSH), which helps follicles in the ovary grow. The growing follicles make
            oestrogen, which rebuilds the uterine lining. This phase is the one that varies most in length, and it is why
            some cycles are longer than others.
          </li>
          <li>
            <strong>Ovulation.</strong> A surge of luteinising hormone (LH) triggers the ovary to release an egg,
            usually within about a day or two of the surge. The egg can be fertilised for only a short time, around a
            day.
          </li>
          <li>
            <strong>Luteal phase.</strong> From ovulation until the next period. The empty follicle becomes the corpus
            luteum and makes progesterone, which prepares the lining. If there is no pregnancy, it breaks down,
            hormone levels fall, and the lining is shed. The luteal phase is usually the steadier part of the cycle, but
            it is not the same for everyone.
          </li>
        </ol>
        <p className="muted">
          Some people notice changes in mood, energy, sleep, breasts or appetite at different points in the cycle.
          Others notice nothing. Logging these in Growing Rose only shows your own pattern; it does not explain a cause.
        </p>
      </article>

      <article className="card stack">
        <h2>How the next-period estimate works</h2>
        <p>
          Once you have logged at least {P.minCompletedCycles} complete cycles, Growing Rose looks at up to your{" "}
          {P.recentCycleWindow} most recent cycle lengths. The estimate starts on the day your shortest recent cycle would
          end, and finishes on the day your longest would end. "Most likely" is the middle half of your own recent
          lengths.
        </p>
        <p>
          It uses only your own records and does not assume a 28-day cycle. If your cycles vary a lot, the range is wide.
          That is an honest reflection of your history, not an error. With fewer than {P.minCompletedCycles} complete
          cycles, the app shows no estimate rather than a guess.
        </p>
      </article>

      <article className="card stack">
        <h2>How the ovulation and fertile-window estimate works</h2>
        <p>
          Growing Rose counts back from your estimated next period. The time from ovulation to the next period (the
          luteal phase) is often around two weeks in research studies, but it is not the same for everyone, and one
          recent study found it is not reliably 13–14 days. So the app uses a range:
        </p>
        <ul>
          <li>
            <strong>Most likely:</strong> ovulation {P.lutealTypical.min}–{P.lutealTypical.max} days before your most
            likely next period.
          </li>
          <li>
            <strong>Possible:</strong> {P.lutealPossible.min}–{P.lutealPossible.max} days before the earliest to latest
            estimate of your next period.
          </li>
          <li>
            <strong>Fertile days:</strong> the {P.fertileDaysBeforeOvulation} days before ovulation and the day of
            ovulation. In one well-known study, pregnancy happened only when sex took place in this six-day window, and
            was most likely in the two days before ovulation and on the day itself. Sperm can survive for several days,
            and the egg only about a day.
          </li>
        </ul>
        <p className="note">
          <strong>These are estimates from counting days.</strong> A calendar cannot tell when ovulation happens, and it
          can be wrong by days, especially if your cycles vary, if you are stressed or unwell, or if you travel. They do
          not confirm that you ovulated. Growing Rose is <strong>not contraception</strong>: never use these dates to
          decide when unprotected sex is safe. The same research found the fertile window moves from cycle to cycle,
          even in regular cycles.
        </p>
        <p>
          Tests and body signs can give more direct clues than a calendar. Ovulation tests detect the LH surge that comes
          before ovulation. Cervical fluid usually becomes clear, wet and stretchy near ovulation. Basal body temperature
          usually rises by a few tenths of a degree after ovulation, because of progesterone. Each of these has limits,
          and none of them alone proves that an egg was released.
        </p>
        <p className="muted">
          No estimate is shown if you tell the app you are recently postpartum or breastfeeding, using hormonal
          contraception, or in perimenopause, because this method has not been reviewed for those situations.
        </p>
      </article>

      <article className="card stack">
        <h2>What Growing Rose is not</h2>
        <ul>
          <li>It is not a method of contraception. Do not use it to decide when unprotected sex is "safe".</li>
          <li>It cannot tell you whether you are pregnant. Only a pregnancy test or a clinician can.</li>
          <li>It cannot diagnose any condition, and it gives no treatment advice.</li>
        </ul>
        <p>
          Talk to a healthcare professional if your periods stop, are very heavy or painful, change suddenly, or if you
          have any concern about your health or fertility.
        </p>
      </article>

      <article className="card stack">
        <h2>Sources</h2>
        <ul className="stack">
          <li>
            Wilcox AJ, Weinberg CR, Baird DD. Timing of sexual intercourse in relation to ovulation. N Engl J Med
            1995;333:1517–21. (six-day fertile window ending on ovulation)
          </li>
          <li>
            Wilcox AJ, Dunson D, Baird DD. The timing of the "fertile window" in the menstrual cycle: day specific
            estimates from a prospective study. BMJ 2000;321:1259–62. (the window varies from cycle to cycle)
          </li>
          <li>
            Lenton EA, Landgren BM, Sexton L. Normal variation in the length of the luteal phase of the menstrual cycle:
            identification of the short luteal phase. PubMed 6743610. (luteal phase length in research cohorts)
          </li>
          <li>
            Human Reproduction 2024, PubMed 39320898. (luteal phase length varies and is not reliably 13–14 days)
          </li>
        </ul>
        <p className="muted">
          Descriptions of the phases and hormones are standard physiology. Authoritative guidance (for example ACOG, NIH
          and WHO) still needs to be added and checked by a qualified clinician. Every claim, its source and its review
          status is listed in the project's evidence register.
        </p>
      </article>

      <article className="card stack">
        <h2>Review status</h2>
        <p className="muted">
          Methods {METHOD_ID} and {FERTILITY_METHOD_ID}, engine version {ENGINE_VERSION}. The methods, their parameters
          and this text are pending review by a qualified clinician. Growing Rose has not been clinically reviewed or
          medically validated.
        </p>
      </article>
    </section>
  );
}
