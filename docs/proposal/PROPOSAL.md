# Red Mist — implementation proposal (for product-owner review)

> **Naming (D10):** the product owner renamed the app from "Growing Rose" to **Red Mist** and keeps the rose icon. Issue #1 and the repository still say Growing Rose. Internal identifiers (repository, Docker service/volume names, database and backup file names, cookie, export format) keep `growing-rose` so existing installs keep their data.

Status: **Approved by the product owner on 6 Dec 2026**, with changes on 7 Dec 2026 (D7–D9, recorded in §1). The Docker deployment (backend and web app) is built; the iOS app follows.

Companion files:
- `mockups/screens-lowfi.svg` (and `.png`): low-fidelity wireframes for Today, Calendar, Day log, Insights, and the screen inventory. Sample values are illustrative and not real data.
- `icon/growing-rose-icon.svg` (and `.png`): the **working app icon**, chosen by the product owner. It is a placeholder to be refined later; dark, tinted, and small-size variants follow when the final icon is settled. Other files in `icon/` are rejected explorations.

Phase numbering follows the brief: 1 Discovery and approval (this document), 2 MVP, 3 Evidence-based tracking, 4 Polish and hardening.

## 1. Decisions needed from the product owner

These choices change the architecture, so they were not assumed. **Product-owner decisions (6–7 Dec 2026):** D1 = (a) now, designed so (b) can be added later; D2–D4 as recommended; D5 as recommended, reviewer still to be named; D6 decided.

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | Encryption model | (a) Server-side encryption at rest with server-held keys. (b) End-to-end encryption: the server stores only ciphertext. | **(b) for the long term.** It gives the strongest privacy guarantee. It costs real complexity (key recovery, web passphrase, sharing). Ship (a) in the MVP with the encryption boundary designed so (b) can replace it. Owner must confirm. |
| D2 | Account model | Self-hosted single-household accounts, or multi-user hosted service | Self-hosted, multi-account, with one admin. Each account is isolated. |
| D3 | Cycle-model scope in MVP | Calendar-only, or include BBT, cervical fluid, and tests from the start | Calendar-only estimates in the MVP (phase 2). Phase 3 adds the other signals, as the brief specifies. |
| D4 | Supported populations at launch | Adult cycles only, or also postpartum/breastfeeding, hormonal contraception, perimenopause | Launch with adult cycles only. The others need their own evidence and review. Until then, if a user says one of these applies (an optional onboarding and settings question), the app still records their logs but shows no predictions, and explains why. |
| D5 | Clinical reviewer | Who reviews content and algorithms | Name a qualified reproductive-health clinician (for example, an OB-GYN). Their review is required before any release (see §6). |
| D6 | Brand name and icon | Name is fixed by the brief. | **Decided:** `icon/growing-rose-icon.svg` is the working icon; a final icon is a later design task. |
| D7 | Ovulation and fertile-window estimate before clinical review | Wait for review, or show a clearly labelled estimate sooner | **Decided (7 Dec 2026): show it sooner.** Always labelled as an estimate, as a wide "possible" range plus a narrower "most likely" range, with the method one tap away, never as confirmation, never as a "safe day", and not contraception. Parameters and sources: `docs/medical/evidence-register.md`. The clinical reviewer checks these first. Users can hide it in Settings. |
| D8 | Sign-in | Required for everyone, or optional | **Decided (7 Dec 2026): optional.** The app works straight away with no account. Passkey sign-in can be turned on in Settings (it needs an HTTPS address) and off again. While it is off, anyone who can reach the address can open the app, so the guide recommends a private network (Tailscale). |
| D9 | Scope of the Docker release | MVP only, or phase 3 tracking too | **Decided (7 Dec 2026): everything in the brief that fits a self-hosted web app.** Symptoms, mood, cervical fluid, BBT, ovulation and pregnancy tests, medication, intimacy, weight and notes, with charts and customisable tracking. Not yet: push notifications, the iOS app, and clinical review. |

## 2. Recommended architecture and stack

Principle: one domain model, one cycle-estimation library, two clients, one backend, and a single self-hosted deployment target.

```
 iOS app (SwiftUI, native)          Web app (React + Vite, PWA)
        |  offline-first store            |  IndexedDB store
        +-------------+-------------------+
                      | HTTPS (TLS), JSON/OpenAPI
              Backend API (TypeScript, Fastify)
                      |
        SQLite (WAL) in Docker volume  ->  encrypted nightly backups
```

### 2.1 Client choices

- **iOS: SwiftUI, native.** Required for a native-feeling experience, Face ID app lock, local notifications, and Keychain. Trade-off: a second UI codebase and a second language. Accepted because the brief asks for a native-feeling iPhone app.
- **Web: React + TypeScript, Vite, installable PWA.** Responsive layout covers phones, tablets, and desktop browsers without a desktop binary. Trade-off: browser storage is less protected than the iOS Keychain. Mitigated by encrypting local data when D1(b) is adopted.
- **Rejected alternatives:**
  - Flutter for both clients: one codebase, but weaker native iOS integration and more work to match the rest of the stack.
  - React Native: similar trade-offs.
  - Hybrid web wrapper for iOS: poor fit for a polished native calendar and for notification and lock behavior.

### 2.2 Backend choices

- **TypeScript + Fastify** for the API. Shares types with the web client. Mature, small container footprint, good for a home NAS.
- **Rejected:** Vapor (Swift). It would unify languages, but the ecosystem for self-hosted Docker deployment is thinner, and it adds risk to the web path.
- **Database: SQLite (WAL mode) in MVP, behind a repository layer.** One file, simple backups, no extra container. Trade-off: limited write concurrency, which is acceptable for a household-scale self-hosted service. PostgreSQL is the documented upgrade path if the service ever serves many accounts. The migration plan is in §3.
- **Migrations:** plain, numbered SQL migrations in the server, with no ORM (fewer dependencies to audit). Migrations run at container start after an automatic encrypted backup, and each is tested against fixture databases at every past schema version. Real user data is never used in tests.

### 2.3 Cycle-estimation library

- **One specification, two implementations.** The method is written down once (in the evidence register, with its sources) and implemented as a pure, dependency-free module in TypeScript (backend and web) and in Swift (iOS).
- **Parity rule:** both implementations must pass the same golden JSON test vectors in CI. Any algorithm change updates the specification and the vectors first.
- Reason: users see the same account on both clients, so the two must never show different estimates for the same data. Shared vectors enforce this without a shared runtime. The alternative, computing estimates only on the server, would break offline use.

### 2.4 Authentication

- Passkeys (WebAuthn) as the primary method. No passwords in the MVP. Reason: fewer credentials to leak. Recovery uses one-time recovery codes, shown once, that the user stores themselves. An email one-time link is an optional fallback, available only if the admin configures an SMTP server.
- **Self-hosting constraints:** passkeys need HTTPS on a stable domain name. The App Store iOS build cannot list every self-hosted domain in its entitlements, so the iOS app signs in through the server's own web sign-in page (`ASWebAuthenticationSession`) and receives a session token. This works with any domain the user enters.
- Short-lived access tokens, rotating refresh tokens stored as hashes, and a device/session list the user can revoke.
- Optional app lock (Face ID / device passcode) on iOS, and a PIN or passkey gate on web.

### 2.5 Synchronization

- Offline-first. Each client keeps a full local copy and writes change events locally first.
- Every record has a client-generated UUID, an `updated_at` hybrid logical clock, and a `deleted_at` tombstone (no hard deletes until sync confirms them).
- Conflict rule: field-level last-write-wins per record, with the losing value kept in a conflict log that the user can review for period edits. Period dates are never silently overwritten.
- Sync protocol: push local change batches, pull changes since a server cursor. Idempotent by change ID.

### 2.6 Docker deployment

- **Simple install (default):** `docker-compose.yml` runs one container. `docker compose up -d` is the whole install. The app is then at `http://<NAS address>:8080`, with no account and no setup file. The SQLite file lives in a `data` volume, encrypted backups in a `backups` volume or folder, and the encryption keys, generated on first start, in a separate `keys` volume.
- **Private HTTPS (optional):** `docker-compose.tailscale.yml` adds a Tailscale sidecar so the app has a private HTTPS address on the owner's tailnet. This is needed for passkey sign-in. It uses the same volumes, so switching keeps the data.
- Images run as non-root with a read-only root filesystem, all Linux capabilities dropped, and `no-new-privileges`. Base images and dependencies are pinned. The image builds for amd64 and arm64. The target NAS (UGREEN DH2300) has an 8-core Rockchip ARM CPU, so it runs the arm64 image.
- Health check endpoint. Backups are encrypted with a separate key kept in its own volume.
- **TLS (decided: Tailscale, optional).** Tailscale issues a real HTTPS certificate for the `*.ts.net` name, so no port is opened on the router and no device needs a custom certificate authority. Passkeys need HTTPS (or localhost), so sign-in is only offered on such an address. Guide: `docs/deploy/nas.md`.
- **Not covered by Docker:** the iOS binary. Section 5 covers signing, TestFlight, and App Store distribution.

### 2.7 Key management

- **Server data key:** supplied to the container as a Docker secret (a file outside the data volume). It encrypts the sensitive columns at rest. A copy of the volume without the secret is unreadable.
- **Backup key:** separate from the data key, so a leaked backup and a leaked data key are separate failures. Users are told plainly that losing the backup key means backups cannot be restored.
- **Rotation:** both keys can be rotated with a documented command that re-encrypts data in place.
- **iOS device:** local database protected with iOS Data Protection (complete protection), and tokens in the Keychain.
- **Web browser:** under D1(a), the browser's local copy is not encrypted by the app. Users can choose "do not keep data on this device" for shared computers, which keeps the local copy in memory only. Under D1(b), the local copy is encrypted with the user's key.

## 3. Data model and migration

Core entities (all carry `id`, `account_id`, `created_at`, `updated_at`, `deleted_at`, `schema_version`):

| Entity | Purpose | Notes |
|---|---|---|
| `Account` | Owner of all data | Isolation boundary for every query. |
| `PeriodRecord` | A user-entered bleeding span: start date, end date (nullable while open), flow per day | User-entered only. Never generated. |
| `DayLog` | One row per calendar date with optional fields: flow, symptoms (set), mood, cervical fluid (enum), BBT (value + unit + time + context), ovulation test (enum), pregnancy test (enum), medication (references), weight, note | All optional. Missing is stored as absent, never as zero or a guessed value. |
| `PrivateLog` | Intimacy, and any other category the user marks private | Separate table so it can be encrypted or excluded from exports on request. Off by default. |
| `Symptom`, `Medication` | User-defined catalog items | Customizable per account. |
| `Reminder` | Type, time, enabled flag, content mode (generic or detailed) | Notification text is generic by default. |
| `EstimateSnapshot` | Optional record of an estimate shown, with its method version | For audit and for explaining past screens. Not a source of truth. |
| `SchemaMeta` | Version and migration history | Used for export format compatibility. |

Key rules:
- Algorithm output is never stored as user data. It is recomputed from user records and labeled with its method version.
- Date handling: store local calendar dates (not timestamps) for cycle events, plus the time zone at the time of entry. This prevents days shifting when travelling.
- Export format: versioned JSON (and CSV for period days), documented in the repo.
- **Account deletion:** removes the account's data from the live database immediately and revokes all sessions. Encrypted backups that still contain it expire on the backup retention schedule (default proposed: 30 days, admin-configurable). The deletion screen states this. The admin can also purge backups early.

Migration strategy:
1. Every schema change is a numbered, forward-only migration with a matching down-plan.
2. Before any migration, the server takes an encrypted backup.
3. The export format has its own version. Importers accept all past versions in the test suite.
4. The SQLite-to-PostgreSQL path is documented and tested with a fixture dataset before it is needed.

## 4. Screen map and journeys

Visual low-fi: `mockups/screens-lowfi.svg`.

| # | Screen | Purpose | Key journey |
|---|---|---|---|
| 1 | Onboarding | Privacy promise, what the app is and is not, optional categories, no medical claim | Choose tracked categories, enter last period, see that estimates need history. |
| 2 | Today | Cycle day, last and estimated next period, estimated fertile window, quick log | Open app, see status with "Estimate" labels, log today in two taps. |
| 3 | Calendar | Month view: logged periods, predicted range, estimated fertile window, estimated ovulation | Tap a day, add or correct a period, toggle estimate layers. List view for accessibility. |
| 4 | Day log | Optional categories in a sheet; private section hidden by default | Log symptoms, save, see it reflected in history. |
| 5 | Insights | BBT chart (gaps shown as gaps), cycle-length history, symptom heatmap | Review patterns, see the data coverage behind each chart. |
| 6 | Learn | Educational articles with citations, version, and review date | Tap the "why" link on any estimate. |
| 7 | Settings | Reminders, app lock, backup and restore, export, delete account, sessions | Export or delete data in a few steps, with clear confirmation. |
| 8 | Account | Sign-in with passkey or email link, recovery codes | First sign-in and device addition. |

Navigation: tab bar on iOS (Today, Calendar, Insights, Learn, Settings). Left rail on desktop web; bottom bar on phone web.

Accessibility baseline: WCAG 2.2 AA contrast, Dynamic Type and browser text scaling, VoiceOver and screen-reader labels for calendar cells, and shapes plus text in addition to colour.

## 5. iOS distribution (separate from Docker)

- **Apple Developer Program membership** is required for signing, TestFlight, and App Store distribution.
- Signing: development and distribution certificates and provisioning profiles, managed in Xcode or via `fastlane match`. Certificates and private keys must be stored in an encrypted secret store, not the repository.
- TestFlight: internal testers first, then external testers. Requires an App Store Connect app record.
- App Store review: the app's privacy nutrition label must match actual data handling. Health-related apps have additional review expectations, so expect questions about medical claims. The "not medical advice" wording in §6 matters here.
- Release builds are produced by CI on a macOS runner. Docker cannot build or sign the iOS app.

## 6. Medical evidence and clinical-content plan

### 6.1 Principles (from the brief)

- Every educational statement, symptom description, cycle rule, and estimate method maps to a source with a publication or version date and a review date.
- No consumer blogs, forums, SEO articles, or competitor apps are used as medical authority.
- Estimates show their method and limits in plain language and can abstain.

### 6.2 Evidence register (structure and candidate sources)

The register will live at `docs/evidence/register.md`. Each entry has: claim ID, claim text, source (organization, title, year, version), link (DOI or official URL), what the source supports, what it does not support, review status, reviewer, and review date.

**Status of this proposal:** the sources below are *candidates*, named from general knowledge. I have **not** opened or verified them in this session. Every entry must be checked against the current source text before it is used in the product, and the register's status column stays "unverified" until that happens.

| Topic | Candidate sources to verify |
|---|---|
| Menstrual cycle as a vital sign; normal cycle and period-length ranges | ACOG, *Menstruation in Girls and Adolescents: Using the Menstrual Cycle as a Vital Sign* (ACOG FAQ / Committee Opinion, check current status) |
| Variability in cycle length and ovulation timing | Peer-reviewed cohort studies, located via PubMed (to be selected by clinical reviewer) |
| Fertile window and timing of intercourse relative to ovulation | Peer-reviewed literature, e.g. Wilcox et al., NEJM (1995), to be verified and checked for newer evidence |
| Cervical fluid observations | Peer-reviewed literature and the methods used in the clinical literature (to be selected by clinical reviewer; the app will describe observations, not interpret them diagnostically) |
| BBT patterns and their limits | Peer-reviewed literature and ASRM/ACOG guidance (to be verified) |
| Ovulation predictor tests | Manufacturer labeling plus ACOG/ASRM or CDC guidance (to be verified) |
| Contraception claims | **Excluded.** The app makes no contraceptive claims (see §6.4). |
| When to seek care (irregular or missing periods, heavy bleeding, pregnancy symptoms) | ACOG patient guidance and CDC resources (to be verified) |

### 6.3 Estimation method plan (for approval, with clinical review)

Parameters below are **proposed starting points that need clinical review**. They are not established medical facts, and the app must not present them as such.

- **Period prediction:** requires at least 3 complete cycles. The predicted range runs from the shortest to the longest of the user's own last 6 cycle lengths (or all of them if fewer than 6). If the spread is wide, the app shows a wider range or abstains.
- **Ovulation and fertile window:** calendar methods typically count back from the predicted next period using an assumption about the length of the luteal phase (the time from ovulation to the next period). This proposal does **not** fix that assumption, or the length of the fertile window. Both must come from the evidence register with sources, and be approved by the clinical reviewer, before they are implemented. The app always shows the method, that it is a calendar-based estimate, and that cycle timing varies. It never states a fixed day 14.
- **Abstention:** the app shows "not enough history" below the threshold, and when cycle lengths vary beyond a clinically reviewed limit, or when cycles are irregular.
- **Confirmation:** calendar estimates are never labeled as confirmation of ovulation. Future phases explain that BBT, cervical-fluid, and test observations are different kinds of evidence, each with its own limits.
- **Excluded in MVP:** any prediction for users who say they are postpartum or breastfeeding, using hormonal contraception, or in perimenopause (D4). These users can still log; the app explains why no estimate is shown.

### 6.4 Prohibited content (enforced in content review and in tests)

- No statement that a day is "safe" or "unsafe" for unprotected sex, and no contraceptive guarantee.
- No pregnancy guarantee or prediction of pregnancy outcome.
- No diagnosis of infertility, PCOS, endometriosis, or any other condition, and no treatment instructions.
- No inference of pregnancy, fertility status, or sexual activity from unrelated logs.

### 6.5 Clinical review gate

- Content and algorithm parameters are listed as "Pending clinical review" until a qualified reviewer signs off with a date and scope.
- The product will not be described as clinically reviewed, medically validated, or endorsed by any organization until that review has happened and is documented.

## 7. Privacy and security threat model

Assets: all reproductive-health records, account credentials, sessions, backups, exports, notification content, logs.

| Threat | Example | Mitigation |
|---|---|---|
| Data leak from server | Database copied from NAS | At-rest encryption; keys kept separate from the data volume; D1(b) planned. |
| Data leak through backups | Backup file exposed | Backups encrypted with a separate key (§2.7); retention schedule documented and shown at account deletion. |
| Account takeover | Stolen session, phished login | Passkeys, short sessions, device list, revoke. |
| Cross-account access | Bug in a query | Account ID enforced in every repository method; automated tests try cross-account reads. |
| Leak via notifications | Lock-screen shows "period starts" | Generic notification text by default; detailed text is opt-in. |
| Leak via logs, errors, URLs | Dates in URL or logs | No health data in URLs, logs, or error reports; log scrubbing tests. |
| Third-party tracking | Analytics SDK, crash reporter collects content | None in MVP. Crash reports are scrubbed or disabled. No ad SDKs. |
| External AI processing | Logs sent to an LLM service | Not used. No external AI processing of reproductive-health data by default. |
| Physical access to device | Shared phone | Optional app lock; private section hidden by default. |
| Coerced disclosure / household access | Another person in the home reads the app | Private section lock, discreet notifications, and a documented limitation: the app cannot fully protect data from someone with device access. |
| Supply chain | Malicious dependency | Lock files, dependency audit in CI, pinned Docker base images. |

Not claimed: HIPAA or other regulatory compliance. A legal and technical assessment is required before any such claim.

Security tests (MVP): cross-account access tests, auth and session-revocation tests, export and delete completeness tests, backup restore tests, log-scrubbing tests, and TLS-only configuration checks.

## 8. Delivery plan (phases from the brief)

| Phase | Scope | Exit criteria |
|---|---|---|
| 1. Discovery and approval (this document) | Architecture, data model, evidence register plan, threat model, mockups | Product owner approves D1–D5 and the phase plan (D6 decided). |
| 2. MVP | Accounts, local and server data model, Today, Calendar, period logging, cycle history, responsive web, iOS client, Docker deployment, backup, export, delete | Acceptance criteria for these items pass; calculation tests in CI; clinical review of MVP content started. |
| 3. Evidence-based tracking | Optional symptoms, cervical fluid, BBT, ovulation tests, qualified estimates, charts | Each new signal has register entries and review sign-off. |
| 4. Polish and hardening | Reminders, accessibility audit, localization readiness, security review, restore testing, clinical review of all content | Review documented; security tests pass; restore test passes from backup. |

## 9. Testing strategy

- **Calculation unit tests:** shared golden JSON vectors covering regular, short, long, irregular, and changing cycles; missing logs; abstention thresholds; unsupported contexts (postpartum or breastfeeding, hormonal contraception, perimenopause) producing no estimate; and date edge cases (month and year boundaries, daylight-saving shifts, time-zone travel).
- **Scenario tests:** whole-history scenarios with expected outputs reviewed by the clinical reviewer. Test data is synthetic and labeled as such. No fabricated "real" histories.
- **Data integrity:** migration tests from every past schema version; export and import round-trips.
- **Sync:** two-client simulation with offline edits, conflicts, duplicate delivery, and deletion.
- **Security:** see §7.
- **Content checks:** an automated scan of all user-facing text for prohibited wording from §6.4 (for example "safe day"), alongside the human clinical review.
- **UI:** snapshot and interaction tests for web; XCUITest for the iOS critical paths; accessibility checks.
- **Deployment:** Docker build, startup migration, health check, and backup-and-restore smoke test in CI.

## 10. Known limitations (to be stated in the product)

- Calendar-based estimates are less reliable for irregular cycles and cannot confirm ovulation.
- Not a contraceptive, and not a diagnosis tool.
- Cannot protect data from a person who has access to an unlocked device.
- Backups depend on the user's NAS and key handling.
- iOS distribution depends on Apple review and program membership. App Review will need access to a demo server.
- Self-hosting needs a Tailscale account with MagicDNS and HTTPS certificates turned on (§2.6).
- Clinical content is pending review until §6.5 is complete.

## 11. What happens next

1. Product owner reviews this proposal and the mockups.
2. Product owner answers D1–D5 (§1). D6 (icon) is decided.
3. Clinical reviewer is engaged for the evidence register and the estimation parameters.
4. On approval, phase 2 (MVP) begins with the shared test vectors and the evidence register before any UI work.

No build, deployment, or App Store action is taken until these steps are complete.
