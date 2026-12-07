import { useState, type FormEvent } from "react";
import type { PeriodRec, Store } from "../data";

/** Add or correct a period's first and last day. */
export function PeriodEditor({
  store,
  period,
  initialStart,
  onDone,
}: {
  store: Store;
  period?: PeriodRec;
  initialStart?: string;
  onDone: () => void;
}) {
  const [start, setStart] = useState(period?.data.start ?? initialStart ?? "");
  const [end, setEnd] = useState(period?.data.end ?? "");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await store.savePeriod(period?.id ?? null, { start, end: end || null });
    setBusy(false);
    if (ok) onDone();
  };

  const remove = async () => {
    if (!period || !confirm("Remove this period? This cannot be undone.")) return;
    if (await store.deletePeriod(period.id)) onDone();
  };

  return (
    <form className="stack" onSubmit={(e) => void submit(e)}>
      <label>
        First day
        <input type="date" value={start} max={store.today} onChange={(e) => setStart(e.target.value)} required />
      </label>
      <label>
        Last day <span className="hint">(leave empty if it has not ended or you do not know)</span>
        <input type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
      </label>
      <div className="row wrap">
        <button className="primary" disabled={busy}>
          Save period
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
        {period && (
          <button type="button" className="danger" onClick={() => void remove()}>
            Remove period
          </button>
        )}
      </div>
    </form>
  );
}
