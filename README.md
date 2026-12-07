# 🌹 Red Mist

**A private period and ovulation tracker that runs on your own NAS or computer.** Nothing is sent to anyone: no accounts with a company, no analytics, no adverts, no cloud. Your cycle history belongs to you.

<p align="center">
  <img src="docs/screenshots/mobile-today.png" alt="Today screen on a phone" width="22%">
  <img src="docs/screenshots/mobile-calendar.png" alt="Calendar on a phone" width="22%">
  <img src="docs/screenshots/mobile-log.png" alt="Logging a day on a phone" width="22%">
  <img src="docs/screenshots/mobile-insights.png" alt="Temperature chart on a phone" width="22%">
</p>
<p align="center">
  <img src="docs/screenshots/desktop-calendar.png" alt="Calendar on a desktop browser" width="90%">
</p>

*The screenshots use made-up data.*

## Highlights

### Private by design
- **Your data stays on your server.** Red Mist talks to nobody else: no tracking, no analytics, no outside services, no AI.
- **Encrypted on disk.** Your records and backups are encrypted with keys that live apart from the data, so a copied disk or backup is unreadable.
- **No account needed.** Open it and start. If you want a lock, turn on **sign-in with a passkey** (fingerprint, face or PIN) in Settings, and off again whenever you like.
- **Yours to take or erase.** Export everything as a file, or delete everything for good, in one tap.

### What it does
- **Today:** your cycle day, your estimated next period, and a one-tap "my period started".
- **Calendar:** logged periods, estimated next period (with the *most likely* days highlighted), and the estimated fertile window and ovulation, each clearly marked as an estimate. A written list backs up the colours.
- **Daily log:** flow, symptoms and pain, mood, cervical fluid, basal body temperature, ovulation and pregnancy tests, medication, intimacy, weight and notes. All optional.
- **Insights:** cycle and period length history, a temperature chart that leaves missed days blank, symptom history and test history.
- **Learn:** plain-language explanations of the cycle, the phases and hormones, and exactly how every estimate is worked out, with its sources.
- **One-tap updates:** **Settings → Updates** checks for a new version and installs it. It only contacts GitHub when you press Check.
- **Works everywhere:** phones, tablets and desktop browsers. Add it to your phone's home screen to use it like an app.

### Make it yours
- Choose **what you track**. Optional things such as cervical fluid, temperature or intimacy only appear if you turn them on.
- Show or hide the **fertile-window estimate** and the **most likely days**.
- Pick your **week start** and your **units** (°C or °F, kg or lb).
- Turn an in-app **heads-up** before your period on or off.
- Tell the app if you are postpartum or breastfeeding, on hormonal contraception, or in perimenopause. It then makes no estimates, because its method has not been reviewed for those situations.

### Honest about uncertainty
- Estimates need at least three complete cycles and are always labelled as estimates, with the method one tap away. Ranges are wide when your cycles vary, and the app says so instead of faking precision.
- It never assumes a 28-day cycle or a day-14 ovulation.
- It is **not contraception** and never calls a day "safe". It cannot diagnose anything.
- The calculations and wording are **not yet reviewed by a clinician**. See the [evidence register](docs/medical/evidence-register.md).

## Install on your NAS

Built for the UGREEN DH2300 (ARM) and any other Docker host. It's three commands:

```sh
git clone https://github.com/dannyspace21/Growing-Rose.git
cd Growing-Rose
sudo docker compose up -d
```

Then open `http://<your NAS's address>:8081`. The step-by-step guide, including backups, restoring, updating and private access from anywhere with Tailscale, is in [`docs/deploy/nas.md`](docs/deploy/nas.md).

## Status

| Part | State |
| --- | --- |
| Web app and Docker deployment | Ready to use |
| iOS app | Not started (next phase) |
| Push notifications | Not yet. Heads-ups appear inside the app only. |
| Clinical review | **Pending.** Do not treat the estimates as medical advice. |

## For developers

Requires Node.js 22 or later.

```sh
npm ci
npm test            # cycle engine and server tests
npm run typecheck
npm run build       # web/dist and server/dist
```

Run locally in two terminals (the app needs no sign-in, and keys are generated into `./keys`):

```sh
export DATA_DIR=./data BACKUP_DIR=./backups KEY_DIR=./keys
npm run dev:server  # API on :8080
npm run dev:web     # web app on :5173
```

`e2e/smoke.cjs` drives a running instance in Chromium with a virtual passkey, and `e2e/screenshots.cjs` regenerates the screenshots above from an empty instance. Both need Playwright.

```
packages/cycle-engine   Cycle calculations (pure TypeScript, shared by every client)
spec/cycle-vectors      Test vectors every implementation must pass (all made up)
server                  API, database, encryption, passkeys, backups, admin commands
web                     The web app (served by the server in production)
docs                    Proposal and decisions, medical evidence register, deployment guide
```

Contributor rules: never use real people's health data in tests, fixtures, screenshots or issues. Logs record only method, route, status and timing. Medical wording and calculation parameters change only with a source and review (see the evidence register).

The product brief is issue #1 and the design and decisions are in [`docs/proposal/PROPOSAL.md`](docs/proposal/PROPOSAL.md).
