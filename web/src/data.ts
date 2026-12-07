import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { summarize, type Summary, type UserContext } from "@growing-rose/cycle-engine";
import { api, ApiError } from "./api";

export type Flow = "none" | "spotting" | "light" | "medium" | "heavy";
export interface Period {
  start: string;
  end: string | null;
}
export interface Bbt {
  value: number;
  unit: "C" | "F";
  time?: string;
  context?: string;
}
export interface DayLog {
  date: string;
  flow?: Flow;
  symptoms?: string[];
  pain?: number;
  mood?: string[];
  cervicalFluid?: string;
  bbt?: Bbt;
  ovulationTest?: string;
  pregnancyTest?: string;
  medication?: string[];
  intimacy?: string;
  weight?: { value: number; unit: "kg" | "lb" };
  note?: string;
}
export type TrackingKey = "symptoms" | "mood" | "cervicalFluid" | "bbt" | "tests" | "medication" | "intimacy" | "weight";
export interface Settings {
  context: UserContext;
  tracking?: Partial<Record<TrackingKey, boolean>>;
  showFertility?: boolean;
  showLikely?: boolean;
  reminders?: boolean;
  weekStart?: 0 | 1;
  bbtUnit?: "C" | "F";
  weightUnit?: "kg" | "lb";
}

/** Settings with the defaults filled in. Optional observations are off until chosen. */
export function withDefaults(s: Settings) {
  return {
    context: s.context,
    tracking: (key: TrackingKey) => s.tracking?.[key] === true,
    showFertility: s.showFertility !== false,
    showLikely: s.showLikely !== false,
    reminders: s.reminders !== false,
    weekStart: s.weekStart ?? 0,
    bbtUnit: s.bbtUnit ?? "C",
    weightUnit: s.weightUnit ?? "kg",
  };
}

/** True when a day log holds nothing, so it should be removed rather than saved. */
export function isEmptyLog(d: Omit<DayLog, "date">): boolean {
  return Object.values(d).every((v) => v === undefined || v === "" || (Array.isArray(v) && v.length === 0));
}

interface Rec<T = unknown> {
  id: string;
  kind: "period" | "daylog" | "settings";
  seq: number;
  updatedAt: string;
  deletedAt: string | null;
  data: T | null;
}

export interface PeriodRec extends Rec<Period> {
  data: Period;
}
export interface DayLogRec extends Rec<DayLog> {
  data: DayLog;
}

/** Today's date in the user's own calendar (not UTC). */
export function localToday(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export interface Store {
  loading: boolean;
  error: string | null;
  notice: string | null;
  clearNotice(): void;
  periods: PeriodRec[];
  dayLogs: Map<string, DayLogRec>;
  settings: Settings;
  summary: Summary;
  /** Settings with defaults applied. */
  prefs: ReturnType<typeof withDefaults>;
  today: string;
  savePeriod(id: string | null, data: Period): Promise<boolean>;
  deletePeriod(id: string): Promise<boolean>;
  saveDayLog(date: string, data: Omit<DayLog, "date">): Promise<boolean>;
  deleteDayLog(date: string): Promise<boolean>;
  saveSettings(data: Settings): Promise<boolean>;
}

export function useStore(): Store {
  const [records, setRecordsState] = useState<Map<string, Rec>>(new Map());
  // The latest records, readable synchronously: saves are chained and must see each other's results.
  const recordsRef = useRef(records);
  const setRecords = useCallback((next: Map<string, Rec>) => {
    recordsRef.current = next;
    setRecordsState(next);
  }, []);
  const settingsQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [today, setToday] = useState(localToday);

  const load = useCallback(async () => {
    try {
      const res = await api<{ records: Rec[] }>("GET", "/api/records?since=0");
      const map = new Map<string, Rec>();
      for (const r of res.records) if (!r.deletedAt) map.set(r.id, r);
      setRecords(map);
      setError(null);
    } catch {
      setError("Could not load your data. Check your connection and reload.");
    } finally {
      setLoading(false);
    }
  }, [setRecords]);

  useEffect(() => {
    void load();
    // Keep "today" correct if the app stays open past midnight.
    const t = setInterval(() => setToday(localToday()), 60_000);
    return () => clearInterval(t);
  }, [load]);

  const upsertLocal = (r: Rec) => {
    const next = new Map(recordsRef.current);
    if (r.deletedAt) next.delete(r.id);
    else next.set(r.id, r);
    setRecords(next);
  };

  /** Runs a write; on conflict reloads and explains, on validation error shows the message. */
  const write = useCallback(async (fn: () => Promise<Rec>): Promise<boolean> => {
    try {
      upsertLocal(await fn());
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setNotice("This entry was changed on another device. The latest version is shown; please check it and try again.");
        await load();
      } else if (err instanceof ApiError && err.status === 400) {
        setNotice(err.message);
      } else if (err instanceof ApiError) {
        setNotice(`Could not save (the server answered ${err.status}${err.code ? `: ${err.code}` : ""}). Please reload the page and try again.`);
      } else {
        setNotice("Could not save. Check your connection and try again.");
      }
      return false;
    }
  }, [load]);

  const periods = useMemo(
    () =>
      [...records.values()]
        .filter((r): r is PeriodRec => r.kind === "period" && !!r.data)
        .sort((a, b) => a.data.start.localeCompare(b.data.start)),
    [records],
  );
  const dayLogs = useMemo(() => {
    const m = new Map<string, DayLogRec>();
    for (const r of records.values()) if (r.kind === "daylog" && r.data) m.set((r.data as DayLog).date, r as DayLogRec);
    return m;
  }, [records]);
  const settings: Settings = (records.get("settings")?.data as Settings | undefined) ?? { context: "none" };

  const summary = useMemo(
    () => summarize({ periods: periods.map((p) => p.data), today, context: settings.context }),
    [periods, today, settings.context],
  );

  const put = (id: string, kind: Rec["kind"], data: unknown) =>
    api<Rec>("PUT", `/api/records/${id}`, { kind, data, baseUpdatedAt: recordsRef.current.get(id)?.updatedAt || null });

  return {
    loading,
    error,
    notice,
    clearNotice: () => setNotice(null),
    periods,
    dayLogs,
    settings,
    prefs: withDefaults(settings),
    summary,
    today,
    savePeriod: (id, data) => write(() => put(id ?? crypto.randomUUID(), "period", data)),
    deletePeriod: (id) =>
      write(() => api<Rec>("DELETE", `/api/records/${id}`, { baseUpdatedAt: recordsRef.current.get(id)?.updatedAt ?? null })),
    saveDayLog: (date, data) => {
      const existing = dayLogs.get(date);
      const clean: DayLog = { date, ...stripEmpty(data) };
      return write(() => put(existing?.id ?? crypto.randomUUID(), "daylog", clean));
    },
    deleteDayLog: (date) => {
      const existing = dayLogs.get(date);
      if (!existing) return Promise.resolve(true);
      return write(() => api<Rec>("DELETE", `/api/records/${existing.id}`, { baseUpdatedAt: existing.updatedAt }));
    },
    // Settings apply at once and are saved in order, so quick successive taps never conflict.
    saveSettings: (data) => {
      const prev = recordsRef.current.get("settings");
      const blank: Rec = { id: "settings", kind: "settings", seq: 0, updatedAt: "", deletedAt: null, data: null };
      upsertLocal({ ...(prev ?? blank), data });
      const task = settingsQueue.current.then(() => write(() => put("settings", "settings", data)));
      settingsQueue.current = task.catch(() => undefined);
      return task.then(async (ok) => {
        if (!ok) await load();
        return ok;
      });
    },
  };
}

function stripEmpty(d: Omit<DayLog, "date">): Omit<DayLog, "date"> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (typeof v === "string") out[k] = v.trim();
    else out[k] = v;
  }
  return out as Omit<DayLog, "date">;
}
