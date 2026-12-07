import type { Store } from "../data";
import { long, short } from "../format";
import { FertilityEstimate, NextPeriod, PeriodHeadsUp } from "./Estimate";

export function Today({ store, onOpenDay }: { store: Store; onOpenDay: (date: string) => void }) {
  const { summary, today, periods, prefs } = store;
  const latest = periods.at(-1);
  const openPeriod = latest && latest.data.end === null && latest.data.start <= today ? latest : null;
  const todayLog = store.dayLogs.get(today)?.data;

  return (
    <section className="stack">
      <h1>{long(today)}</h1>

      {prefs.reminders && <PeriodHeadsUp summary={summary} today={today} />}

      <div className="card hero">
        {summary.cycleDay !== null && summary.latestPeriod ? (
          <>
            <p className="cycle-day">Cycle day {summary.cycleDay}</p>
            <p className="muted">
              Day 1 was {short(summary.latestPeriod.start)}, the first day of your last logged period.
            </p>
          </>
        ) : (
          <p className="cycle-day">No periods logged yet</p>
        )}
        <NextPeriod summary={summary} contextLabel={prefs.context} showLikely={prefs.showLikely} />
      </div>

      <div className="row wrap">
        {openPeriod ? (
          <button
            className="primary"
            onClick={() => void store.savePeriod(openPeriod.id, { start: openPeriod.data.start, end: today })}
          >
            My period ended today
          </button>
        ) : (
          !summary.inPeriodToday && (
            <button className="primary" onClick={() => void store.savePeriod(null, { start: today, end: null })}>
              My period started today
            </button>
          )
        )}
        <button onClick={() => onOpenDay(today)}>{todayLog ? "Edit today's log" : "Log today"}</button>
      </div>
      {openPeriod && (
        <p className="muted">
          Your period that started {short(openPeriod.data.start)} has no end date yet. Nothing is filled in for days you
          have not logged.
        </p>
      )}

      {prefs.showFertility ? (
        <div className="card stack">
          <h2>Fertile window and ovulation</h2>
          <FertilityEstimate summary={summary} contextLabel={prefs.context} />
        </div>
      ) : (
        <p className="muted">
          Fertile-window and ovulation estimates are hidden. You can show them again in <a href="#settings">Settings</a>.
        </p>
      )}
    </section>
  );
}
