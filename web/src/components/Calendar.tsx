import { useMemo, useState } from "react";
import type { Store } from "../data";
import { addDays, long, monthTitle } from "../format";
import { PeriodEditor } from "./PeriodEditor";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function monthStart(d: string) {
  return `${d.slice(0, 7)}-01`;
}
function shiftMonth(first: string, delta: number) {
  const [y, m] = first.split("-").map(Number) as [number, number];
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  return date.toISOString().slice(0, 10);
}

export function Calendar({ store, onOpenDay }: { store: Store; onOpenDay: (date: string) => void }) {
  const [month, setMonth] = useState(() => monthStart(store.today));
  const [adding, setAdding] = useState(false);
  const { summary, periods, dayLogs, today } = store;

  const logged = useMemo(() => {
    const set = new Set<string>();
    for (const p of periods) {
      // An ongoing period with no end shows only its start day: nothing is filled in.
      const end = p.data.end ?? p.data.start;
      for (let d = p.data.start; d <= end; d = addDays(d, 1)) set.add(d);
    }
    return set;
  }, [periods]);

  const predicted = useMemo(() => {
    const set = new Set<string>();
    const p = summary.prediction;
    if (p.status === "estimate") {
      for (let d = p.earliestStart; d <= p.latestStart; d = addDays(d, 1)) if (!logged.has(d)) set.add(d);
    }
    return set;
  }, [summary, logged]);

  const first = month;
  const lead = new Date(`${first}T00:00:00Z`).getUTCDay();
  const nextFirst = shiftMonth(first, 1);
  const days: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = first; d < nextFirst; d = addDays(d, 1)) days.push(d);

  return (
    <section className="stack">
      <div className="row between">
        <button aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
          ‹
        </button>
        <h1 aria-live="polite">{monthTitle(first)}</h1>
        <button aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
          ›
        </button>
      </div>

      <div className="calendar" role="grid" aria-label={monthTitle(first)}>
        {WEEKDAYS.map((w, i) => (
          <div key={i} className="weekday" role="columnheader" aria-label={WEEKDAY_NAMES[i]}>
            {w}
          </div>
        ))}
        {days.map((d, i) =>
          d === null ? (
            <div key={`x${i}`} aria-hidden="true" />
          ) : (
            <button
              key={d}
              role="gridcell"
              className={[
                "day",
                logged.has(d) ? "logged" : "",
                predicted.has(d) ? "predicted" : "",
                d === today ? "today" : "",
              ].join(" ")}
              aria-label={[
                long(d),
                logged.has(d) ? "logged period day" : "",
                predicted.has(d) ? "estimated period range" : "",
                dayLogs.has(d) ? "has a log" : "",
                d === today ? "today" : "",
              ]
                .filter(Boolean)
                .join(", ")}
              onClick={() => onOpenDay(d)}
            >
              {Number(d.slice(8))}
              {dayLogs.has(d) && <span className="dot" aria-hidden="true" />}
            </button>
          ),
        )}
      </div>

      <ul className="legend" aria-label="Legend">
        <li>
          <span className="swatch logged" /> Logged period (your entry)
        </li>
        <li>
          <span className="swatch predicted" /> Estimated next period
        </li>
        <li>
          <span className="swatch today" /> Today
        </li>
        <li>
          <span className="swatch dotted" /> Day has a log
        </li>
      </ul>

      {adding ? (
        <div className="card">
          <h2>Add a past period</h2>
          <PeriodEditor
            store={store}
            onDone={() => setAdding(false)}
          />
        </div>
      ) : (
        <button onClick={() => setAdding(true)}>Add a past period</button>
      )}
    </section>
  );
}
