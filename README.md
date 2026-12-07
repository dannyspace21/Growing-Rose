# Growing Rose

A private, self-hosted period tracker. It is careful about medical claims and honest about uncertainty.

- **Your data stays on your server.** It runs in Docker on your own NAS and is reachable only over your private Tailscale network. Health data is encrypted at rest, and backups are encrypted with a separate key.
- **Passkey sign-in.** No passwords. One-time recovery codes are the fallback.
- **Honest estimates.** The next-period estimate is a date range taken from your own recent cycles. It needs at least 3 complete cycles and never assumes a 28-day cycle. It shows no estimate in situations its method hasn't been reviewed for: after giving birth or while breastfeeding, on hormonal contraception, or in perimenopause.
- **No fertile-window or ovulation estimate yet.** That waits for an evidence-based method and clinical review. Growing Rose isn't contraception and doesn't diagnose anything.
- **Export and delete.** You can download all your data, or delete your account and everything in it.

Product brief: issue #1. Design and decisions: [`docs/proposal/PROPOSAL.md`](docs/proposal/PROPOSAL.md).

## Status

| Part | State |
| --- | --- |
| Cycle engine (`packages/cycle-engine`) | MVP method `calendar-range-v1`, tested against shared vectors |
| Server (`server`) | Accounts, passkeys, invites, recovery codes, encrypted records, sync, export, delete, encrypted backups |
| Web app (`web`) | Today, Calendar, day log, Insights, Learn, Settings; works on phones and desktops |
| Docker + Tailscale | Ready. Guide: [`docs/deploy/nas-tailscale.md`](docs/deploy/nas-tailscale.md) |
| iOS app | Not started (next phase) |
| Clinical review | **Pending.** The method and the app's text haven't been reviewed by a clinician. |

## Install on a NAS

Follow [`docs/deploy/nas-tailscale.md`](docs/deploy/nas-tailscale.md). In short:

```sh
sudo sh deploy/setup.sh                # creates encryption keys and .env
nano .env                              # Tailscale auth key and tailnet name
sudo docker compose up -d --build
```

## Development

Requires Node.js 22 or later.

```sh
npm ci
npm test            # cycle engine and server tests
npm run typecheck
npm run build       # web/dist and server/dist
```

Run locally (two terminals). `localhost` is the only origin allowed without HTTPS:

```sh
export PUBLIC_ORIGIN=http://localhost:5173 DATA_DIR=./data BACKUP_DIR=./backups
export DATA_KEY=$(openssl rand -base64 32) BACKUP_KEY=$(openssl rand -base64 32)
npm run dev:server  # API on :8080
npm run dev:web     # web app on :5173, proxies /api to :8080
```

Keys set this way change every time you open a new shell, which makes the existing `./data` unreadable. Delete `./data` or reuse the same keys.

### End-to-end test

`e2e/smoke.cjs` drives the built app in Chromium with a virtual passkey authenticator. It covers sign-up, logging, estimates, sign-out and sign-in, and account deletion. Run it against a fresh instance (it creates the first account):

```sh
docker build -t growing-rose:test .
docker run --rm -d --name gr-test -p 8080:8080 \
  -e PUBLIC_ORIGIN=http://localhost:8080 \
  -e DATA_KEY=$(openssl rand -base64 32) -e BACKUP_KEY=$(openssl rand -base64 32) \
  growing-rose:test
BASE_URL=http://localhost:8080 node e2e/smoke.cjs
```

Needs Playwright (`npm i -g playwright`). Set `CHROMIUM` to use a specific browser binary.

## Layout

```
packages/cycle-engine   Pure TypeScript cycle maths, shared by web (and later iOS, via the vectors)
spec/cycle-vectors      Synthetic test vectors every engine implementation must pass
server                  Fastify API, SQLite, encryption, passkeys, backups, admin CLI
web                     React web app (served by the server in production)
deploy                  Key setup script and Tailscale serve config
docs                    Proposal, mockups, deployment guide
```

## Privacy and safety notes for contributors

- Never use real people's health data in tests, fixtures, screenshots or issues. All vectors and test data are synthetic.
- Logs record only method, route pattern, status and timing. Never log request bodies, record contents or account names.
- Medical wording and calculation methods change only with a source and clinical review (see the proposal).
