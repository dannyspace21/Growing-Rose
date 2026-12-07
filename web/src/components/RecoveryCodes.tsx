import { useState } from "react";

export function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const text = `Growing Rose recovery codes\nEach code works once.\n\n${codes.join("\n")}\n`;

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "growing-rose-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="center">
      <div className="card stack">
        <h1>Save your recovery codes</h1>
        <p>
          If you lose your passkey, one of these codes lets you back in. Each works once. Store them somewhere safe,
          such as a password manager. <strong>They will not be shown again.</strong>
        </p>
        <ol className="codes">
          {codes.map((c) => (
            <li key={c}>
              <code>{c}</code>
            </li>
          ))}
        </ol>
        <div className="row">
          <button onClick={() => void navigator.clipboard?.writeText(text)}>Copy</button>
          <button onClick={download}>Download</button>
        </div>
        <label className="check">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />I have saved these codes
        </label>
        <button className="primary" disabled={!saved} onClick={onDone}>
          Continue
        </button>
      </div>
    </main>
  );
}
