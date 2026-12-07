import { useEffect, useRef, useState } from "react";
import type { Flow, Store } from "../data";
import { long, short } from "../format";
import { PeriodEditor } from "./PeriodEditor";

const FLOWS: { value: Flow; label: string }[] = [
  { value: "none", label: "None" },
  { value: "spotting", label: "Spotting" },
  { value: "light", label: "Light" },
  { value: "medium", label: "Medium" },
  { value: "heavy", label: "Heavy" },
];

/** A dialog for one day: period start/end, flow and a note. Every field is optional. */
export function DaySheet({ date, store, onClose }: { date: string; store: Store; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const existing = store.dayLogs.get(date)?.data;
  const [flow, setFlow] = useState<Flow | undefined>(existing?.flow);
  const [note, setNote] = useState(existing?.note ?? "");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);

  const containing = store.periods.find((p) => p.data.start <= date && date <= (p.data.end ?? p.data.start));
  const openBefore = [...store.periods]
    .reverse()
    .find((p) => p.data.end === null && p.data.start < date);
  const isFuture = date > store.today;

  const save = async () => {
    setBusy(true);
    const ok =
      !flow && !note.trim() ? await store.deleteDayLog(date) : await store.saveDayLog(date, { flow, note });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <dialog ref={ref} className="sheet" onClose={onClose} aria-labelledby="sheet-title">
      <div className="stack">
        <div className="row between">
          <h2 id="sheet-title">{long(date)}</h2>
          <button className="link" onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>

        {isFuture ? (
          <p className="muted">This day is in the future. You can log it when it arrives.</p>
        ) : (
          <>
            <section className="stack">
              <h3>Period</h3>
              {editing && containing ? (
                <PeriodEditor store={store} period={containing} onDone={() => setEditing(false)} />
              ) : containing ? (
                <>
                  <p>
                    Part of your period from {short(containing.data.start)}
                    {containing.data.end ? ` to ${short(containing.data.end)}` : " (no end date logged yet)"}.
                  </p>
                  <div className="row wrap">
                    <button onClick={() => setEditing(true)}>Edit period dates</button>
                  </div>
                </>
              ) : (
                <div className="row wrap">
                  {openBefore && (
                    <button
                      onClick={() => void store.savePeriod(openBefore.id, { start: openBefore.data.start, end: date })}
                    >
                      Period ended this day
                    </button>
                  )}
                  <button onClick={() => void store.savePeriod(null, { start: date, end: null })}>
                    Period started this day
                  </button>
                </div>
              )}
            </section>

            <fieldset>
              <legend>Flow (optional)</legend>
              <div className="chips">
                {FLOWS.map((f) => (
                  <label key={f.value} className={flow === f.value ? "chip on" : "chip"}>
                    <input
                      type="radio"
                      name="flow"
                      value={f.value}
                      checked={flow === f.value}
                      onChange={() => setFlow(f.value)}
                    />
                    {f.label}
                  </label>
                ))}
                {flow && (
                  <button type="button" className="link" onClick={() => setFlow(undefined)}>
                    Clear
                  </button>
                )}
              </div>
            </fieldset>

            <label>
              Note (optional)
              <textarea value={note} maxLength={2000} rows={3} onChange={(e) => setNote(e.target.value)} />
            </label>

            <div className="row">
              <button className="primary" disabled={busy} onClick={() => void save()}>
                Save
              </button>
              <button onClick={onClose}>Cancel</button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
