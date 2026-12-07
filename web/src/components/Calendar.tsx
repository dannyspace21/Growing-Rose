import { useMemo, useState } from "react";
import type { Store } from "../data";
import { addDays, dateRange, long, monthTitle } from "../format";
import { PeriodEditor } from "./PeriodEditor";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function daysIn(set: Set<string>, start: string, end: string, skip?: Set<string>) {
  for (let d = start; d <= end; d = addDays(d, 1)) if (!skip?.has(d)) set.add(d);
}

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
  const { summary, periods, dayLogs, today, prefs } = store;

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
    if (p.status === "estimate") daysIn(set, p.earliestStart, p.latestStart, logged);
    return set;
  }, [summary, logged]);

  const likelyPeriod = useMemo(() => {
    const set = new Set<string>();
    const p = summary.prediction;
    if (p.status === "estimate" && prefs.showLikely) daysIn(set, p.likelyStart, p.likelyEnd, logged);
    return set;
  }, [summary, logged, prefs.showLikely]);

  const fertile = useMemo(() => {
    const possible = new Set<string>();
    const likely = new Set<string>();
    const ovulation = new Set<string>();
    const f = summary.fertility;
    if (f.status === "estimate" && prefs.showFertility) {
      daysIn(possible, f.fertileWindow.possible.start, f.fertileWindow.possible.end, logged);
      daysIn(likely, f.fertileWindow.likely.start, f.fertileWindow.likely.end, logged);
      daysIn(ovulation, f.ovulation.likely.start, f.ovulation.likely.end, logged);
    }
    return { possible, likely, ovulation };
  }, [summary, logged, prefs.showFertility]);

  const first = month;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() - prefs.weekStart + 7) % 7;
  const order = Array.from({ length: 7 }, (_, i) => (i + prefs.weekStart) % 7);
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
        {order.map((dow) => (
          <div key={dow} className="weekday" role="columnheader" aria-label={WEEKDAY_NAMES[dow]}>
            {WEEKDAYS[dow]}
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
                likelyPeriod.has(d) ? "likely" : "",
                fertile.possible.has(d) ? "fertile-possible" : "",
                fertile.likely.has(d) ? "fertile-likely" : "",
                fertile.ovulation.has(d) ? "ovulation" : "",
                d === today ? "today" : "",
              ].join(" ")}
              aria-label={[
                long(d),
                logged.has(d) ? "logged period day" : "",
                likelyPeriod.has(d) ? "most likely days for the next period (estimate)" : predicted.has(d) ? "estimated period range" : "",
                fertile.ovulation.has(d)
                  ? "estimated most likely ovulation days"
                  : fertile.likely.has(d)
                    ? "estimated most likely fertile days"
                    : fertile.possible.has(d)
                      ? "estimated possible fertile days"
                      : "",
                dayLogs.get(d)?.data.ovulationTest === "positive" ? "positive ovulation test" : "",
                dayLogs.has(d) ? "has a log" : "",
                d === today ? "today" : "",
              ]
                .filter(Boolean)
                .join(", ")}
              onClick={() => onOpenDay(d)}
            >
              {Number(d.slice(8))}
              {dayLogs.has(d) && <span className="dot" aria-hidden="true" />}
              {dayLogs.get(d)?.data.ovulationTest === "positive" && (
                <span className="lh" aria-hidden="true">
                  ◆
                </span>
              )}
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
        {prefs.showLikely && (
          <li>
            <span className="swatch likely" /> Most likely days for the next period (estimate)
          </li>
        )}
        {prefs.showFertility && (
          <>
            <li>
              <span className="swatch fertile-possible" /> Possible fertile days (estimate)
            </li>
            <li>
              <span className="swatch fertile-likely" /> Most likely fertile days (estimate)
            </li>
            <li>
              <span className="swatch ovulation" /> Most likely ovulation days (estimate)
            </li>
          </>
        )}
        <li>
          <span className="swatch today" /> Today
        </li>
        <li>
          <span className="swatch dotted" /> Day has a log
        </li>
        <li>
          <span className="lh-key" aria-hidden="true">
            ◆
          </span>{" "}
          Positive ovulation test (your entry)
        </li>
      </ul>
      <p className="muted">
        Dashed or tinted days are <strong>estimates</strong>, not facts, and not contraception. Solid filled days are what
        you logged.
      </p>

      <EstimateList store={store} />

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

/** The same estimates as text, for screen readers and anyone who finds the colours hard to tell apart. */
function EstimateList({ store }: { store: Store }) {
  const { summary, prefs } = store;
  const p = summary.prediction;
  const f = summary.fertility;
  if (p.status !== "estimate") return null;
  return (
    <section className="card stack" aria-label="Estimates as a list">
      <h2>Estimates in words</h2>
      <ul className="list">
        <li>
          Next period (estimate): {dateRange(p.earliestStart, p.latestStart)}
          {prefs.showLikely && ` — most likely ${dateRange(p.likelyStart, p.likelyEnd)}`}
        </li>
        {f.status === "estimate" && prefs.showFertility && (
          <>
            <li>
              Fertile days (estimate): most likely {dateRange(f.fertileWindow.likely.start, f.fertileWindow.likely.end)},
              possibly {dateRange(f.fertileWindow.possible.start, f.fertileWindow.possible.end)}
            </li>
            <li>
              Ovulation (estimate): most likely {dateRange(f.ovulation.likely.start, f.ovulation.likely.end)}, possibly{" "}
              {dateRange(f.ovulation.possible.start, f.ovulation.possible.end)}
            </li>
          </>
        )}
      </ul>
    </section>
  );
}
