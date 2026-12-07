import { useEffect, useRef, useState, type ReactNode } from "react";
import { isEmptyLog, type DayLog, type Flow, type Store, type TrackingKey } from "../data";
import { long, short } from "../format";
import {
  CERVICAL_FLUID,
  FLOWS,
  INTIMACY,
  MOODS,
  OVULATION_TEST,
  PREGNANCY_TEST,
  SYMPTOMS,
} from "../vocab";
import { PeriodEditor } from "./PeriodEditor";

type Option = readonly [string, string, ...string[]];

function SingleChoice({
  name,
  legend,
  options,
  value,
  onChange,
  describe,
}: {
  name: string;
  legend: ReactNode;
  options: readonly Option[];
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  describe?: boolean;
}) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="chips">
        {options.map(([v, label, hint]) => (
          <label key={v} className={value === v ? "chip on" : "chip"}>
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
            {label}
            {describe && hint ? <span className="chip-hint"> · {hint}</span> : null}
          </label>
        ))}
        {value && (
          <button type="button" className="link" onClick={() => onChange(undefined)}>
            Clear
          </button>
        )}
      </div>
    </fieldset>
  );
}

function MultiChoice({
  legend,
  options,
  values,
  onChange,
}: {
  legend: ReactNode;
  options: readonly Option[];
  values: string[];
  onChange: (v: string[]) => void;
}) {
  const toggle = (v: string) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="chips">
        {options.map(([v, label]) => (
          <label key={v} className={values.includes(v) ? "chip on" : "chip"}>
            <input type="checkbox" checked={values.includes(v)} onChange={() => toggle(v)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A dialog for one day: period start/end and every optional observation the person has turned on. */
export function DaySheet({ date, store, onClose }: { date: string; store: Store; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const existing = store.dayLogs.get(date)?.data;
  const { prefs } = store;

  const [flow, setFlow] = useState<Flow | undefined>(existing?.flow);
  const [symptoms, setSymptoms] = useState<string[]>(existing?.symptoms ?? []);
  const [pain, setPain] = useState<number | undefined>(existing?.pain);
  const [mood, setMood] = useState<string[]>(existing?.mood ?? []);
  const [fluid, setFluid] = useState<string | undefined>(existing?.cervicalFluid);
  const [bbtValue, setBbtValue] = useState(existing?.bbt ? String(existing.bbt.value) : "");
  const [bbtUnit, setBbtUnit] = useState<"C" | "F">(existing?.bbt?.unit ?? prefs.bbtUnit);
  const [bbtTime, setBbtTime] = useState(existing?.bbt?.time ?? "");
  const [bbtContext, setBbtContext] = useState(existing?.bbt?.context ?? "");
  const [ovTest, setOvTest] = useState<string | undefined>(existing?.ovulationTest);
  const [pregTest, setPregTest] = useState<string | undefined>(existing?.pregnancyTest);
  const [meds, setMeds] = useState((existing?.medication ?? []).join(", "));
  const [intimacy, setIntimacy] = useState<string | undefined>(existing?.intimacy);
  const [weightValue, setWeightValue] = useState(existing?.weight ? String(existing.weight.value) : "");
  const [weightUnit, setWeightUnit] = useState<"kg" | "lb">(existing?.weight?.unit ?? prefs.weightUnit);
  const [note, setNote] = useState(existing?.note ?? "");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    store.clearNotice();
    return () => d?.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const containing = store.periods.find((p) => p.data.start <= date && date <= (p.data.end ?? p.data.start));
  const openBefore = [...store.periods].reverse().find((p) => p.data.end === null && p.data.start < date);
  const isFuture = date > store.today;

  // A section shows when the person turned it on, or when this day already holds something for it.
  const show = (key: TrackingKey, has: boolean) => prefs.tracking(key) || has;

  const save = async () => {
    setBusy(true);
    const bbt = bbtValue.trim()
      ? {
          value: Number(bbtValue),
          unit: bbtUnit,
          ...(bbtTime ? { time: bbtTime } : {}),
          ...(bbtContext.trim() ? { context: bbtContext.trim() } : {}),
        }
      : undefined;
    const weight = weightValue.trim() ? { value: Number(weightValue), unit: weightUnit } : undefined;
    const medication = meds
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean);
    const data: Omit<DayLog, "date"> = {
      flow,
      symptoms,
      pain,
      mood,
      cervicalFluid: fluid,
      bbt,
      ovulationTest: ovTest,
      pregnancyTest: pregTest,
      medication,
      intimacy,
      weight,
      note,
    };
    const ok = isEmptyLog(data) ? await store.deleteDayLog(date) : await store.saveDayLog(date, data);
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

            <SingleChoice
              name="flow"
              legend="Flow (optional)"
              options={FLOWS}
              value={flow}
              onChange={(v) => setFlow(v as Flow | undefined)}
            />

            {show("symptoms", symptoms.length > 0 || pain !== undefined) && (
              <>
                <MultiChoice legend="Symptoms (optional)" options={SYMPTOMS} values={symptoms} onChange={setSymptoms} />
                <SingleChoice
                  name="pain"
                  legend="Pain, 0 is none and 10 is the worst (optional)"
                  options={Array.from({ length: 11 }, (_, i) => [String(i), String(i)] as const)}
                  value={pain === undefined ? undefined : String(pain)}
                  onChange={(v) => setPain(v === undefined ? undefined : Number(v))}
                />
              </>
            )}

            {show("mood", mood.length > 0) && (
              <MultiChoice legend="Mood and wellbeing (optional)" options={MOODS} values={mood} onChange={setMood} />
            )}

            {show("cervicalFluid", fluid !== undefined) && (
              <SingleChoice
                name="fluid"
                legend="Cervical fluid (optional)"
                options={CERVICAL_FLUID}
                value={fluid}
                onChange={setFluid}
                describe
              />
            )}

            {show("bbt", bbtValue !== "") && (
              <fieldset className="stack">
                <legend>Basal body temperature (optional)</legend>
                <div className="row wrap">
                  <label>
                    Temperature
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={bbtValue}
                      onChange={(e) => setBbtValue(e.target.value)}
                    />
                  </label>
                  <label>
                    Unit
                    <select value={bbtUnit} onChange={(e) => setBbtUnit(e.target.value as "C" | "F")}>
                      <option value="C">°C</option>
                      <option value="F">°F</option>
                    </select>
                  </label>
                  <label>
                    Time
                    <input type="time" value={bbtTime} onChange={(e) => setBbtTime(e.target.value)} />
                  </label>
                </div>
                <label>
                  Anything that could affect it <span className="hint">(for example: slept badly, alcohol, illness)</span>
                  <input value={bbtContext} maxLength={200} onChange={(e) => setBbtContext(e.target.value)} />
                </label>
              </fieldset>
            )}

            {show("tests", ovTest !== undefined || pregTest !== undefined) && (
              <>
                <SingleChoice
                  name="ovtest"
                  legend="Ovulation test (optional)"
                  options={OVULATION_TEST}
                  value={ovTest}
                  onChange={setOvTest}
                />
                <SingleChoice
                  name="pregtest"
                  legend="Pregnancy test (optional)"
                  options={PREGNANCY_TEST}
                  value={pregTest}
                  onChange={setPregTest}
                />
              </>
            )}

            {show("medication", meds.trim() !== "") && (
              <label>
                Medication taken (optional) <span className="hint">separate with commas</span>
                <input value={meds} onChange={(e) => setMeds(e.target.value)} />
              </label>
            )}

            {show("intimacy", intimacy !== undefined) && (
              <SingleChoice
                name="intimacy"
                legend="Intimacy (optional, private)"
                options={INTIMACY}
                value={intimacy}
                onChange={setIntimacy}
              />
            )}

            {show("weight", weightValue !== "") && (
              <div className="row wrap">
                <label>
                  Weight (optional)
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    value={weightValue}
                    onChange={(e) => setWeightValue(e.target.value)}
                  />
                </label>
                <label>
                  Unit
                  <select value={weightUnit} onChange={(e) => setWeightUnit(e.target.value as "kg" | "lb")}>
                    <option value="kg">kg</option>
                    <option value="lb">lb</option>
                  </select>
                </label>
              </div>
            )}

            <label>
              Note (optional)
              <textarea value={note} maxLength={2000} rows={3} onChange={(e) => setNote(e.target.value)} />
            </label>

            <p className="muted">
              Want to track more, or less? Choose what appears here in <a href="#settings" onClick={onClose}>Settings</a>.
            </p>

            {store.notice && (
              <p role="alert" className="error">
                {store.notice}
              </p>
            )}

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
