import type { Store } from "../data";
import { plural, withYear } from "../format";

export function Insights({ store }: { store: Store }) {
  const cycles = [...store.summary.completedCycles].reverse();
  const lengths = cycles.map((c) => c.length);
  const periodLengths = cycles.map((c) => c.periodLength).filter((n): n is number => n !== null);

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
      <p className="muted">
        Symptom, temperature and test charts will come in a later version, and will show missing days as gaps.
      </p>
    </section>
  );
}
