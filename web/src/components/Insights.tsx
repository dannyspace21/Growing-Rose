import { useMemo } from "react";
import type { DayLog, Store } from "../data";
import { addDays, daysBetween, plural, short, withYear } from "../format";
import { CERVICAL_FLUID, OVULATION_TEST, SYMPTOMS, labelOf } from "../vocab";

const toUnit = (value: number, from: "C" | "F", to: "C" | "F") =>
  from === to ? value : from === "F" ? ((value - 32) * 5) / 9 : (value * 9) / 5 + 32;

export function Insights({ store }: { store: Store }) {
  const cycles = [...store.summary.completedCycles].reverse();
  const lengths = cycles.map((c) => c.length);
  const periodLengths = cycles.map((c) => c.periodLength).filter((n): n is number => n !== null);
  const logs = useMemo(() => [...store.dayLogs.values()].map((r) => r.data).sort((a, b) => a.date.localeCompare(b.date)), [store.dayLogs]);

  return (
    <section className="stack">
      <h1>Insights</h1>
      {cycles.length === 0 ? (
        <p>
          Cycle history appears once you have logged two periods. A cycle is counted from the first day of one period
          to the first day of the next.
        </p>
      ) : (
        <>
          <div className="card stack">
            <h2>Cycle length</h2>
            <p>
              {plural(cycles.length, "complete cycle")} logged.{" "}
              {cycles.length > 1 && (
                <>
                  Shortest {Math.min(...lengths)} days, longest {Math.max(...lengths)} days.
                </>
              )}
            </p>
            <h2>Period length</h2>
            <p>
              {periodLengths.length === 0
                ? "No period end dates logged yet, so period length is unknown."
                : `From ${plural(periodLengths.length, "period")} with an end date: ${Math.min(...periodLengths)}–${Math.max(...periodLengths)} days.`}
            </p>
            <p className="muted">
              These figures come only from what you have logged. If a period was missed, the cycle around it will look
              longer than it was. You can add missed periods from the Calendar.
            </p>
          </div>

          <table className="history">
            <caption>Your cycles, newest first</caption>
            <thead>
              <tr>
                <th scope="col">Started</th>
                <th scope="col">Cycle</th>
                <th scope="col">Period</th>
              </tr>
            </thead>
            <tbody>
              {cycles.map((c) => (
                <tr key={c.start}>
                  <td>{withYear(c.start)}</td>
                  <td>{c.length} days</td>
                  <td>{c.periodLength === null ? "Not logged" : `${c.periodLength} days`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <BbtChart store={store} logs={logs} />
      <SymptomHistory store={store} logs={logs} />
      <TestsAndFluid logs={logs} />
    </section>
  );
}

const DAYS_BBT = 60;
const DAYS_SYMPTOMS = 28;

function BbtChart({ store, logs }: { store: Store; logs: DayLog[] }) {
  const unit = store.prefs.bbtUnit;
  const start = addDays(store.today, -(DAYS_BBT - 1));
  const readings = logs
    .filter((l) => l.bbt && l.date >= start && l.date <= store.today)
    .map((l) => ({ date: l.date, v: toUnit(l.bbt!.value, l.bbt!.unit, unit) }));
  const anyEver = logs.some((l) => l.bbt);
  if (!anyEver && !store.prefs.tracking("bbt")) return null;

  const W = 640;
  const H = 220;
  const pad = { l: 52, r: 12, t: 12, b: 34 };
  const x = (date: string) => pad.l + (daysBetween(start, date) / (DAYS_BBT - 1)) * (W - pad.l - pad.r);
  const vals = readings.map((r) => r.v);
  const step = unit === "C" ? 0.1 : 0.2;
  const lo = vals.length ? Math.floor((Math.min(...vals) - step) / step) * step : unit === "C" ? 36 : 97;
  const hi = vals.length ? Math.ceil((Math.max(...vals) + step) / step) * step : unit === "C" ? 37 : 99;
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);

  // Draw a line only between readings on consecutive days. A gap in the data stays a gap.
  const segments: { date: string; v: number }[][] = [];
  for (const r of readings) {
    const last = segments.at(-1);
    if (last && daysBetween(last.at(-1)!.date, r.date) === 1) last.push(r);
    else segments.push([r]);
  }
  const ticks = [0, 10, 20, 30, 40, 50, DAYS_BBT - 1].map((n) => addDays(start, n));
  const periodDays = new Set<string>();
  for (const p of store.periods) for (let d = p.data.start; d <= (p.data.end ?? p.data.start); d = addDays(d, 1)) periodDays.add(d);
  const positives = logs.filter((l) => l.ovulationTest === "positive" && l.date >= start && l.date <= store.today);

  return (
    <div className="card stack">
      <h2>Basal body temperature</h2>
      {readings.length === 0 ? (
        <p>No temperature readings in the last {DAYS_BBT} days. Log one from any day in the Calendar.</p>
      ) : (
        <svg
          className="chart"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Temperature chart for the last ${DAYS_BBT} days with ${plural(readings.length, "reading")}. Days without a reading are left blank.`}
        >
          {[lo, (lo + hi) / 2, hi].map((v) => (
            <g key={v}>
              <line className="axis" x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} />
              <text x={pad.l - 6} y={y(v) + 4} textAnchor="end">
                {v.toFixed(unit === "C" ? 1 : 1)}°{unit}
              </text>
            </g>
          ))}
          {ticks.map((d) => (
            <text key={d} x={x(d)} y={H - 12} textAnchor="middle">
              {short(d)}
            </text>
          ))}
          {[...periodDays]
            .filter((d) => d >= start && d <= store.today)
            .map((d) => (
              <rect key={d} x={x(d) - 2} y={H - pad.b - 5} width={4} height={5} fill="var(--period)" />
            ))}
          {positives.map((l) => (
            <text key={l.date} x={x(l.date)} y={pad.t + 10} textAnchor="middle" style={{ fill: "var(--fertile)" }}>
              ◆
            </text>
          ))}
          {segments.map((seg, i) =>
            seg.length > 1 ? (
              <polyline key={i} className="line" points={seg.map((r) => `${x(r.date)},${y(r.v)}`).join(" ")} />
            ) : null,
          )}
          {readings.map((r) => (
            <circle key={r.date} className="pt" cx={x(r.date)} cy={y(r.v)} r={3.5} />
          ))}
        </svg>
      )}
      <p className="muted">
        {plural(readings.length, "reading")} in the last {DAYS_BBT} days. Days with no reading are left blank, never
        filled in. Rose marks along the bottom are logged period days; ◆ is a positive ovulation test.
      </p>
      <p className="muted">
        A temperature that stays higher for several days after it was lower can be one sign that ovulation has already
        happened. Growing Rose does not decide this for you: readings are affected by sleep, illness, alcohol, travel and
        the time you measure. A chart cannot confirm ovulation and is not a method of contraception.
      </p>
    </div>
  );
}

function SymptomHistory({ store, logs }: { store: Store; logs: DayLog[] }) {
  const days = Array.from({ length: DAYS_SYMPTOMS }, (_, i) => addDays(store.today, -(DAYS_SYMPTOMS - 1 - i)));
  const byDate = new Map(logs.map((l) => [l.date, l]));
  const rows = SYMPTOMS.map(([key, label]) => ({
    key,
    label,
    count: days.filter((d) => byDate.get(d)?.symptoms?.includes(key)).length,
  })).filter((r) => r.count > 0);
  const painDays = days.filter((d) => byDate.get(d)?.pain !== undefined);
  const logged = days.filter((d) => byDate.has(d)).length;
  if (rows.length === 0 && !store.prefs.tracking("symptoms")) return null;

  return (
    <div className="card stack">
      <h2>Symptoms, last {DAYS_SYMPTOMS} days</h2>
      {rows.length === 0 ? (
        <p>No symptoms logged in the last {DAYS_SYMPTOMS} days.</p>
      ) : (
        <div
          className="heat"
          style={{ gridTemplateColumns: `auto repeat(${DAYS_SYMPTOMS}, minmax(0, 1fr))` }}
          role="table"
          aria-label="Symptoms by day"
        >
          {rows.map((r) => (
            <div key={r.key} style={{ display: "contents" }} role="row">
              <span className="heat-label" role="rowheader">
                {r.label} ({r.count})
              </span>
              {days.map((d) => {
                const l = byDate.get(d);
                const has = l?.symptoms?.includes(r.key);
                return (
                  <span
                    key={d}
                    role="cell"
                    className={has ? "cell has" : l ? "cell logged" : "cell"}
                    aria-label={`${short(d)}: ${has ? "logged" : l ? "day logged, not this symptom" : "nothing logged"}`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      )}
      <p className="muted">
        Dark = symptom logged. Light = you logged something else that day. Blank = nothing logged, which is not the same
        as "no symptoms". You logged {plural(logged, "day")} of the last {DAYS_SYMPTOMS}
        {painDays.length ? `, and pain on ${plural(painDays.length, "day")}` : ""}.
      </p>
    </div>
  );
}

function TestsAndFluid({ logs }: { logs: DayLog[] }) {
  const tests = logs.filter((l) => l.ovulationTest).slice(-10).reverse();
  const fluid = logs.filter((l) => l.cervicalFluid).slice(-10).reverse();
  if (tests.length === 0 && fluid.length === 0) return null;
  return (
    <div className="card stack">
      {tests.length > 0 && (
        <>
          <h2>Ovulation tests</h2>
          <ul className="list">
            {tests.map((l) => (
              <li key={l.date} className="stat">
                <span>{withYear(l.date)}</span>
                <span>{labelOf(OVULATION_TEST, l.ovulationTest!)}</span>
              </li>
            ))}
          </ul>
          <p className="muted">
            Ovulation tests detect a hormone (LH) that rises before ovulation. A positive result suggests ovulation may
            follow soon; it does not confirm that it happened.
          </p>
        </>
      )}
      {fluid.length > 0 && (
        <>
          <h2>Cervical fluid</h2>
          <ul className="list">
            {fluid.map((l) => (
              <li key={l.date} className="stat">
                <span>{withYear(l.date)}</span>
                <span>{labelOf(CERVICAL_FLUID, l.cervicalFluid!)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
