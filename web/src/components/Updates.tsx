import { useCallback, useEffect, useState } from "react";
import { api, ApiError, describeError } from "../api";

interface Status {
  state: "idle" | "checking" | "checked" | "updating" | "done" | "error";
  detail?: string;
  at?: string;
  current?: string;
  latest?: string;
  behind?: number;
  commits?: string[];
}
interface Info {
  updater: boolean;
  status: Status | null;
}

const UPDATING_KEY = "gr-updating";
const MANUAL = "cd Growing-Rose\ngit pull\nsudo docker compose up -d --build";

/** Check for and install a new version. Nothing happens unless a button is pressed. */
export function Updates({ isAdmin }: { isAdmin: boolean }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [offline, setOffline] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setInfo(await api<Info>("GET", "/api/system"));
      setOffline(false);
    } catch {
      // While Growing Rose restarts for an update, requests fail for a minute or so. That is expected.
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const state = info?.status?.state;
  const restarting = offline && sessionStorage.getItem(UPDATING_KEY) !== null;
  const busy = state === "checking" || state === "updating" || restarting;

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void load(), 2000);
    return () => clearInterval(t);
  }, [busy, load]);

  // After an update this page is the old version: reload once to get the new one.
  useEffect(() => {
    if (state === "done" && sessionStorage.getItem(UPDATING_KEY) !== null) {
      sessionStorage.removeItem(UPDATING_KEY);
      window.location.reload();
    }
  }, [state]);

  const start = async (action: "check" | "update") => {
    setMessage(null);
    if (action === "update") sessionStorage.setItem(UPDATING_KEY, new Date().toISOString());
    try {
      await api("POST", `/api/system/${action}`);
      await load();
    } catch (err) {
      if (action === "update") sessionStorage.removeItem(UPDATING_KEY);
      setMessage(err instanceof ApiError ? err.message : describeError(err));
    }
  };

  const s = info?.status;
  return (
    <div className="card stack">
      <h2>Updates</h2>
      <p className="muted">
        Growing Rose never updates by itself. When you press <strong>Check</strong>, your server asks GitHub whether a
        newer version exists. Nothing about you or your data is sent.
      </p>

      {message && (
        <p role="alert" className="error">
          {message}
        </p>
      )}

      {info && !info.updater ? (
        <>
          <p>
            The updater is not running on this server, so updating from here is not available. To update by hand, run
            these on the server:
          </p>
          <pre className="code">{MANUAL}</pre>
        </>
      ) : (
        <>
          {restarting && <p aria-live="polite">Restarting Growing Rose with the new version. This page will reload by itself.</p>}
          {!restarting && state === "checking" && <p aria-busy="true">Checking for a newer version…</p>}
          {!restarting && state === "updating" && (
            <p aria-busy="true" aria-live="polite">
              <strong>Updating.</strong> {s?.detail} Your data is not touched. Keep this page open.
            </p>
          )}
          {state === "error" && (
            <p role="alert" className="error">
              {s?.detail}
            </p>
          )}
          {state === "checked" && s?.behind === 0 && <p>You have the latest version ({s.current}).</p>}
          {state === "checked" && !!s?.behind && (
            <div className="stack">
              <p>
                <strong>A newer version is available</strong> ({s.behind} {s.behind === 1 ? "change" : "changes"}, you
                have {s.current}).
              </p>
              {s.commits && s.commits.length > 0 && (
                <ul>
                  {s.commits.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {(state === undefined || state === "idle") && !busy && info && <p className="muted">Not checked yet.</p>}

          {isAdmin ? (
            <div className="row wrap">
              <button disabled={busy || !info} onClick={() => void start("check")}>
                Check for updates
              </button>
              {state === "checked" && !!s?.behind && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Update now? Growing Rose will keep running while the new version is built, then restart for about a minute. Your data and keys are kept.",
                      )
                    )
                      void start("update");
                  }}
                >
                  Update now
                </button>
              )}
            </div>
          ) : (
            <p className="muted">Only the admin can check for or install updates.</p>
          )}
          <p className="muted">
            The updater is a separate container with access to Docker on this server, which is how it can rebuild the app.
            It only runs fixed steps, and only when you press a button here. If you would rather update by hand, remove the{" "}
            <code>updater</code> service from <code>docker-compose.yml</code>.
          </p>
        </>
      )}
    </div>
  );
}
