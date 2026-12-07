import { useCallback, useEffect, useState } from "react";
import type { UserContext } from "@growing-rose/cycle-engine";
import { addPasskey, api, describeError, type AuthState } from "../api";
import type { Settings as Prefs, Store, TrackingKey } from "../data";
import { withYear } from "../format";
import { TRACKING } from "../vocab";
import { Updates } from "./Updates";

const CONTEXTS: { value: UserContext; label: string }[] = [
  { value: "none", label: "None of these" },
  { value: "postpartum_or_breastfeeding", label: "Recently gave birth, or breastfeeding" },
  { value: "hormonal_contraception", label: "Using hormonal contraception" },
  { value: "perimenopause", label: "Perimenopause" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

interface SessionRow {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}
interface PasskeyRow {
  id: string;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export function Settings({
  store,
  account,
  open,
  canProtect,
  onAuthChange,
  onCodes,
}: {
  store: Store;
  account: NonNullable<AuthState["account"]>;
  /** No sign-in is set up. */
  open: boolean;
  canProtect: boolean;
  onAuthChange: () => Promise<void>;
  onCodes: (codes: string[]) => void;
}) {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [passkeys, setPasskeys] = useState<PasskeyRow[]>([]);
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  // Shown immediately on tap; rolled back if saving fails.
  const [context, setContext] = useState<UserContext>(store.settings.context);
  useEffect(() => setContext(store.settings.context), [store.settings.context]);
  const save = (patch: Partial<Prefs>) => store.saveSettings({ ...store.settings, ...patch });
  const chooseContext = async (value: UserContext) => {
    const previous = context;
    setContext(value);
    if (!(await save({ context: value }))) setContext(previous);
  };

  const reload = useCallback(async () => {
    const [s, p] = await Promise.all([
      api<{ sessions: SessionRow[] }>("GET", "/api/account/sessions"),
      api<{ passkeys: PasskeyRow[] }>("GET", "/api/account/passkeys"),
    ]);
    setSessions(s.sessions);
    setPasskeys(p.passkeys);
  }, []);

  useEffect(() => {
    void reload().catch(() => setMessage("Could not load account details."));
  }, [reload]);

  const act = async (fn: () => Promise<void>) => {
    setMessage(null);
    try {
      await fn();
    } catch (err) {
      setMessage(describeError(err));
    }
  };

  return (
    <section className="stack">
      <h1>Settings</h1>
      {message && (
        <p role="alert" className="error">
          {message}
        </p>
      )}

      <div className="card stack">
        <h2>What do you want to track?</h2>
        <p className="muted">
          Choose what appears when you log a day. Everything is optional, and anything you turn off stays out of your
          way. Entries you already made are kept.
        </p>
        {TRACKING.map(([key, label]) => (
          <label key={key} className="check">
            <input
              type="checkbox"
              checked={store.prefs.tracking(key as TrackingKey)}
              onChange={(e) => void save({ tracking: { ...store.settings.tracking, [key]: e.target.checked } })}
            />
            {label}
          </label>
        ))}
      </div>

      <div className="card stack">
        <h2>How it looks</h2>
        <label className="check">
          <input
            type="checkbox"
            checked={store.prefs.showFertility}
            onChange={(e) => void save({ showFertility: e.target.checked })}
          />
          Show estimated fertile window and ovulation
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={store.prefs.showLikely}
            onChange={(e) => void save({ showLikely: e.target.checked })}
          />
          Highlight the most likely days for my next period
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={store.prefs.reminders}
            onChange={(e) => void save({ reminders: e.target.checked })}
          />
          Show a heads-up in the app shortly before my period may start
        </label>
        <div className="row wrap">
          <label>
            Week starts on
            <select value={store.prefs.weekStart} onChange={(e) => void save({ weekStart: Number(e.target.value) as 0 | 1 })}>
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
            </select>
          </label>
          <label>
            Temperature
            <select value={store.prefs.bbtUnit} onChange={(e) => void save({ bbtUnit: e.target.value as "C" | "F" })}>
              <option value="C">°C</option>
              <option value="F">°F</option>
            </select>
          </label>
          <label>
            Weight
            <select value={store.prefs.weightUnit} onChange={(e) => void save({ weightUnit: e.target.value as "kg" | "lb" })}>
              <option value="kg">kg</option>
              <option value="lb">lb</option>
            </select>
          </label>
        </div>
        <p className="muted">
          Heads-ups appear inside the app only. Nothing is sent to your phone or anywhere else.
        </p>
      </div>

      <div className="card stack protect">
        <h2>Privacy and sign-in</h2>
        {open ? (
          <>
            <p>
              <strong>Sign-in is off.</strong> Anyone who can open this address can see and change your data. That is
              fine if only you can reach it, for example on your home network or through Tailscale.
            </p>
            {canProtect ? (
              <>
                <p>You can lock it with a passkey (fingerprint, face or device PIN). You will get recovery codes too.</p>
                <button
                  className="primary"
                  onClick={() =>
                    void act(async () => {
                      const codes = await addPasskey();
                      await onAuthChange();
                      if (codes) onCodes(codes);
                    })
                  }
                >
                  Turn on sign-in with a passkey
                </button>
              </>
            ) : (
              <p className="muted">
                Passkeys need a secure (HTTPS) address, and this one is plain HTTP. The setup guide shows how to get an
                HTTPS address with Tailscale; open the app there to turn sign-in on.
              </p>
            )}
          </>
        ) : (
          <p>
            <strong>Sign-in is on.</strong> Only people with a passkey for this account can open it.
          </p>
        )}
        <p className="muted">
          Your data stays on the server you run it on. Growing Rose sends nothing to anyone else: no analytics, no
          adverts, no outside services. The only time your server contacts anyone is when you press "Check for
          updates", and then it only asks GitHub whether a newer version exists.
        </p>
      </div>

      <div className="card stack">
        <h2>Does any of these apply to you?</h2>
        <p className="muted">
          Optional. Growing Rose does not make period estimates in these situations yet, because its method has not been
          reviewed for them. Your logs are kept either way.
        </p>
        <fieldset>
          <legend className="visually-hidden">Your situation</legend>
          {CONTEXTS.map((c) => (
            <label key={c.value} className="check">
              <input
                type="radio"
                name="context"
                checked={context === c.value}
                onChange={() => void chooseContext(c.value)}
              />
              {c.label}
            </label>
          ))}
        </fieldset>
      </div>

      {!open && (
      <>
      <div className="card stack">
        <h2>Passkeys</h2>
        <ul className="list">
          {passkeys.map((p) => (
            <li key={p.id} className="row between">
              <span>
                {p.label} · added {withYear(p.createdAt.slice(0, 10))}
              </span>
              {passkeys.length > 1 && (
                <button
                  className="link"
                  onClick={() =>
                    void act(async () => {
                      if (!confirm_(`Remove ${p.label}?`)) return;
                      await api("DELETE", `/api/account/passkeys/${encodeURIComponent(p.id)}`);
                      await reload();
                    })
                  }
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        <button
          onClick={() =>
            void act(async () => {
              await addPasskey();
              await reload();
              await onAuthChange();
            })
          }
        >
          Add a passkey on this device
        </button>
        <button
          onClick={() =>
            void act(async () => {
              if (!confirm_("Make new recovery codes? Your old codes will stop working.")) return;
              onCodes((await api<{ recoveryCodes: string[] }>("POST", "/api/account/recovery-codes")).recoveryCodes);
            })
          }
        >
          Make new recovery codes
        </button>
      </div>

      <div className="card stack">
        <h2>Signed-in devices</h2>
        <ul className="list">
          {sessions.map((s) => (
            <li key={s.id} className="row between">
              <span>
                {s.current ? "This device" : "Another device"} · signed in {withYear(s.createdAt.slice(0, 10))}
              </span>
              {!s.current && (
                <button
                  className="link"
                  onClick={() =>
                    void act(async () => {
                      await api("DELETE", `/api/account/sessions/${s.id}`);
                      await reload();
                    })
                  }
                >
                  Sign out
                </button>
              )}
            </li>
          ))}
        </ul>
        <button
          onClick={() =>
            void act(async () => {
              await api("POST", "/api/auth/logout");
              await onAuthChange();
            })
          }
        >
          Sign out of this device
        </button>
      </div>

      {account.isAdmin && (
        <div className="card stack">
          <h2>Invite someone</h2>
          <p className="muted">
            Each person gets a separate, private account. You cannot see their data, and they cannot see yours.
          </p>
          {invite ? (
            <p>
              Invite code: <code>{invite.code}</code> (works once, until {withYear(invite.expiresAt.slice(0, 10))})
            </p>
          ) : null}
          <button onClick={() => void act(async () => setInvite(await api("POST", "/api/admin/invites")))}>
            Create an invite code
          </button>
        </div>
      )}

      <div className="card stack">
        <h2>Turn sign-in off</h2>
        <p className="muted">
          Returns to no sign-in: anyone who can reach this address can open the app. Only do this if the address is
          private.
        </p>
        <button
          onClick={() =>
            void act(async () => {
              if (!confirm_("Turn sign-in off? Anyone who can reach this address will be able to see your data.")) return;
              await api("DELETE", "/api/account/protection");
              await onAuthChange();
            })
          }
        >
          Turn sign-in off
        </button>
      </div>
      </>
      )}

      <Updates isAdmin={account.isAdmin} />

      <div className="card stack">
        <h2>Your data</h2>
        <p>Download everything in your account as a file.</p>
        <a className="button" href="/api/export" download>
          Export my data
        </a>
      </div>

      <div className="card stack danger-zone">
        <h2>Delete account</h2>
        <p>
          This permanently deletes {open ? "all of your data" : "your account and all of your data"} from this server now. Encrypted backups that
          contain it expire on the server's backup schedule. This cannot be undone.
        </p>
        <label>
          {open ? (
            <>
              Type <strong>delete</strong> to confirm
            </>
          ) : (
            <>
              Type your account name, <strong>{account.handle}</strong>, to confirm
            </>
          )}
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
        </label>
        <button
          className="danger"
          disabled={confirm.trim().toLowerCase() !== (open ? "delete" : account.handle.toLowerCase())}
          onClick={() =>
            void act(async () => {
              const res = await api<{ backupNotice: string }>("DELETE", "/api/account", { confirmHandle: confirm });
              alert(`Your data has been deleted. ${res.backupNotice}`);
              // Start clean: drop everything held in this page.
              window.location.hash = "#today";
              window.location.reload();
            })
          }
        >
          Delete my account and data
        </button>
      </div>
    </section>
  );
}

function confirm_(text: string) {
  return window.confirm(text);
}
