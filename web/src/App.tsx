import { useCallback, useEffect, useState } from "react";
import { getAuthState, type AuthState } from "./api";
import { useStore } from "./data";
import { SignIn } from "./components/SignIn";
import { RecoveryCodes } from "./components/RecoveryCodes";
import { Today } from "./components/Today";
import { Calendar } from "./components/Calendar";
import { Insights } from "./components/Insights";
import { Learn } from "./components/Learn";
import { Settings } from "./components/Settings";
import { DaySheet } from "./components/DaySheet";

const TABS = [
  { id: "today", label: "Today" },
  { id: "calendar", label: "Calendar" },
  { id: "insights", label: "Insights" },
  { id: "learn", label: "Learn" },
  { id: "settings", label: "Settings" },
] as const;
type Tab = (typeof TABS)[number]["id"];

function tabFromHash(): Tab {
  const h = window.location.hash.replace("#", "");
  return (TABS.find((t) => t.id === h)?.id ?? "today") as Tab;
}

export function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [failed, setFailed] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);

  const refresh = useCallback(async () => {
    try {
      setAuth(await getAuthState());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (failed) {
    return (
      <main className="center">
        <p>Growing Rose could not reach its server. Check your connection and reload.</p>
      </main>
    );
  }
  if (!auth) return <main className="center" aria-busy="true" />;
  if (codes) return <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />;
  if (!auth.signedIn || !auth.account) {
    return (
      <SignIn
        setupRequired={auth.setupRequired}
        onSignedIn={(newCodes) => {
          if (newCodes) setCodes(newCodes);
          void refresh();
        }}
      />
    );
  }
  return <Shell account={auth.account} open={auth.open} canProtect={auth.canProtect} onAuthChange={refresh} onCodes={setCodes} />;
}

function Shell({
  account,
  open,
  canProtect,
  onAuthChange,
  onCodes,
}: {
  account: NonNullable<AuthState["account"]>;
  open: boolean;
  canProtect: boolean;
  onAuthChange: () => Promise<void>;
  onCodes: (codes: string[]) => void;
}) {
  const store = useStore();
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [sheetDate, setSheetDate] = useState<string | null>(null);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <img src="/icon.svg" alt="" width={32} height={32} />
        <span className="brand">Growing Rose</span>
      </header>

      <nav className="tabs" aria-label="Main">
        {TABS.map((t) => (
          <a key={t.id} href={`#${t.id}`} aria-current={tab === t.id ? "page" : undefined}>
            {t.label}
          </a>
        ))}
      </nav>

      <main className="content">
        {account.mustAddPasskey && (
          <div className="banner" role="status">
            You signed in with a recovery code. Add a new passkey in <a href="#settings">Settings</a> so you can sign in
            next time.
          </div>
        )}
        {store.notice && (
          <div className="banner" role="alert">
            {store.notice}{" "}
            <button className="link" onClick={store.clearNotice}>
              Dismiss
            </button>
          </div>
        )}
        {store.error ? (
          <p role="alert">{store.error}</p>
        ) : store.loading ? (
          <p aria-busy="true">Loading…</p>
        ) : (
          <>
            {tab === "today" && <Today store={store} onOpenDay={setSheetDate} />}
            {tab === "calendar" && <Calendar store={store} onOpenDay={setSheetDate} />}
            {tab === "insights" && <Insights store={store} />}
            {tab === "learn" && <Learn />}
            {tab === "settings" && <Settings store={store} account={account} open={open} canProtect={canProtect} onAuthChange={onAuthChange} onCodes={onCodes} />}
          </>
        )}
        <p className="disclaimer">
          Growing Rose is for tracking and education. It is not medical advice, cannot diagnose any condition, and is not
          a method of contraception.
        </p>
      </main>

      {sheetDate && <DaySheet date={sheetDate} store={store} onClose={() => setSheetDate(null)} />}
    </div>
  );
}
