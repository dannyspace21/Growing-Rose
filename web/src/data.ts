import { useCallback, useEffect, useMemo, useState } from "react";
import { summarize, type Summary, type UserContext } from "@growing-rose/cycle-engine";
import { api, ApiError } from "./api";

export type Flow = "none" | "spotting" | "light" | "medium" | "heavy";
export interface Period {
  start: string;
  end: string | null;
}
export interface DayLog {
  date: string;
  flow?: Flow;
  note?: string;
}
export interface Settings {
  context: UserContext;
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
  today: string;
  savePeriod(id: string | null, data: Period): Promise<boolean>;
  deletePeriod(id: string): Promise<boolean>;
  saveDayLog(date: string, data: Omit<DayLog, "date">): Promise<boolean>;
  deleteDayLog(date: string): Promise<boolean>;
  saveSettings(data: Settings): Promise<boolean>;
}

export function useStore(): Store {
  const [records, setRecords] = useState<Map<string, Rec>>(new Map());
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
  }, []);

  useEffect(() => {
    void load();
    // Keep "today" correct if the app stays open past midnight.
    const t = setInterval(() => setToday(localToday()), 60_000);
    return () => clearInterval(t);
  }, [load]);

  const upsertLocal = (r: Rec) =>
    setRecords((prev) => {
      const next = new Map(prev);
      if (r.deletedAt) next.delete(r.id);
      else next.set(r.id, r);
      return next;
    });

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
    api<Rec>("PUT", `/api/records/${id}`, { kind, data, baseUpdatedAt: records.get(id)?.updatedAt ?? null });

  return {
    loading,
    error,
    notice,
    clearNotice: () => setNotice(null),
    periods,
    dayLogs,
    settings,
    summary,
    today,
    savePeriod: (id, data) => write(() => put(id ?? crypto.randomUUID(), "period", data)),
    deletePeriod: (id) =>
      write(() => api<Rec>("DELETE", `/api/records/${id}`, { baseUpdatedAt: records.get(id)?.updatedAt ?? null })),
    saveDayLog: (date, data) => {
      const existing = dayLogs.get(date);
      const clean: DayLog = { date, ...(data.flow ? { flow: data.flow } : {}), ...(data.note?.trim() ? { note: data.note.trim() } : {}) };
      return write(() => put(existing?.id ?? crypto.randomUUID(), "daylog", clean));
    },
    deleteDayLog: (date) => {
      const existing = dayLogs.get(date);
      if (!existing) return Promise.resolve(true);
      return write(() => api<Rec>("DELETE", `/api/records/${existing.id}`, { baseUpdatedAt: existing.updatedAt }));
    },
    saveSettings: (data) => write(() => put("settings", "settings", data)),
  };
}
