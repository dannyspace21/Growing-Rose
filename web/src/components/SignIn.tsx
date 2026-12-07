import { useState, type FormEvent } from "react";
import { api, describeError, register, signIn } from "../api";

type Mode = "signin" | "join" | "recover";

export function SignIn({
  setupRequired,
  onSignedIn,
}: {
  setupRequired: boolean;
  onSignedIn: (recoveryCodes?: string[]) => void;
}) {
  const [mode, setMode] = useState<Mode>("signin");
  const [handle, setHandle] = useState("");
  const [invite, setInvite] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const create = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => onSignedIn(await register(handle.trim(), setupRequired ? undefined : invite)));
  };

  const recover = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api("POST", "/api/auth/recover", { handle: handle.trim(), code });
      onSignedIn();
    });
  };

  return (
    <main className="center signin">
      <img src="/icon.svg" alt="" width={96} height={96} />
      <h1>Growing Rose</h1>
      <p className="muted">A private period and cycle tracker.</p>

      {setupRequired ? (
        <form onSubmit={create} className="card stack">
          <h2>Set up Growing Rose</h2>
          <p>
            You are the first person here, so this account will be the administrator. You will sign in with a passkey
            (Face ID, Touch ID, Windows Hello or a security key). There is no password.
          </p>
          <HandleField value={handle} onChange={setHandle} />
          <button className="primary" disabled={busy}>
            Create account with a passkey
          </button>
        </form>
      ) : mode === "signin" ? (
        <div className="card stack">
          <button className="primary" disabled={busy} onClick={() => void run(async () => { await signIn(); onSignedIn(); })}>
            Sign in with a passkey
          </button>
          <button className="link" onClick={() => setMode("join")}>
            I have an invite code
          </button>
          <button className="link" onClick={() => setMode("recover")}>
            Use a recovery code
          </button>
        </div>
      ) : mode === "join" ? (
        <form onSubmit={create} className="card stack">
          <h2>Join with an invite</h2>
          <HandleField value={handle} onChange={setHandle} />
          <label>
            Invite code
            <input value={invite} onChange={(e) => setInvite(e.target.value)} autoComplete="off" required />
          </label>
          <button className="primary" disabled={busy}>
            Create account with a passkey
          </button>
          <button type="button" className="link" onClick={() => setMode("signin")}>
            Back
          </button>
        </form>
      ) : (
        <form onSubmit={recover} className="card stack">
          <h2>Use a recovery code</h2>
          <p>Each code works once. After signing in, add a new passkey in Settings.</p>
          <HandleField value={handle} onChange={setHandle} />
          <label>
            Recovery code
            <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required />
          </label>
          <button className="primary" disabled={busy}>
            Sign in
          </button>
          <button type="button" className="link" onClick={() => setMode("signin")}>
            Back
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </main>
  );
}

function HandleField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label>
      Account name
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="username webauthn"
        autoCapitalize="none"
        spellCheck={false}
        minLength={3}
        maxLength={32}
        pattern="[A-Za-z0-9_.\-]+"
        required
      />
      <span className="hint">Letters, numbers, dot, dash or underscore. Not shown to anyone else.</span>
    </label>
  );
}
