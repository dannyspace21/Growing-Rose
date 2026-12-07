// End-to-end smoke test against a running Growing Rose server.
// Uses Chromium's virtual WebAuthn authenticator, so passkey flows run for real.
// Usage: BASE_URL=http://localhost:8080 SHOTS=./shots node e2e/smoke.cjs
// Needs Playwright installed (npm i -g playwright && npx playwright install chromium).
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const BASE = process.env.BASE_URL ?? "http://localhost:8080";
const SHOTS = process.env.SHOTS;

function isoLocal(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

let failPage = null;
(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  failPage = page;
  const problems = [];
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  // 1. First run: no sign-in needed, the app opens straight to Today
  await page.goto(BASE);
  // 3. Empty state: no estimate without data
  await page.getByText("No periods logged yet").waitFor();
  await page.getByText("Log a period to get started").waitFor();
  await shot("01-empty");

  // 4. Add three past periods: two complete cycles, still too few for an estimate
  const starts = [-90, -62, -31];
  await page.getByRole("link", { name: "Calendar" }).click();
  for (const s of starts) {
    await page.getByRole("button", { name: "Add a past period" }).click();
    await page.getByLabel("First day").fill(isoLocal(s));
    await page.getByLabel(/Last day/).fill(isoLocal(s + 4));
    await page.getByRole("button", { name: "Save period" }).click();
    await page.getByRole("button", { name: "Add a past period" }).waitFor();
  }
  await page.getByRole("link", { name: "Today" }).click();
  await page.getByText(/Estimates start once you have logged 3 complete cycles; you have 2/).waitFor();

  // 5. Period started two days ago (from the calendar day sheet): now 3 complete cycles
  await page.getByRole("link", { name: "Calendar" }).click();
  const twoDaysAgo = isoLocal(-2);
  if (twoDaysAgo.slice(0, 7) !== isoLocal(0).slice(0, 7)) {
    await page.getByRole("button", { name: "Previous month" }).click();
  }
  await page.locator(`.day`).filter({ hasText: new RegExp(`^${Number(twoDaysAgo.slice(8))}$`) }).first().click();
  await page.getByRole("button", { name: "Period started this day" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("link", { name: "Today" }).click();
  await page.getByText("Cycle day 3").waitFor();
  await page.locator(".estimate-tag", { hasText: "Estimate" }).first().waitFor();
  await page.getByText(/Based only on your last 3 cycles \(28–31 days\)/).waitFor();
  await page.getByText(/Most likely:/).first().waitFor();
  // The ovulation / fertile-window estimate is shown, clearly labelled, with its limits
  await page.getByText(/Most likely fertile days/).waitFor();
  await page.getByText("It is not contraception.", { exact: false }).waitFor();
  await shot("02-today");

  // 6. Customise tracking, then log today: flow, symptom, temperature and a note
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("Symptoms and pain").check();
  await page.getByLabel("Basal body temperature").check();
  await page.getByLabel("Ovulation and pregnancy tests").check();
  await page.getByRole("link", { name: "Today" }).click();
  await page.getByRole("button", { name: "Log today" }).click();
  await page.locator("dialog").getByText("Light", { exact: true }).click();
  await page.locator("dialog").getByText("Cramps", { exact: true }).click();
  await page.locator("dialog").getByLabel("Temperature").fill("36.55");
  await page.locator("dialog").getByText("Positive", { exact: true }).first().click();
  await page.getByLabel("Note (optional)").fill("E2E-NOTE-MARKER");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Edit today's log" }).waitFor();

  await page.getByRole("link", { name: "Calendar" }).click();
  await shot("03-calendar");

  // 7. Insights shows history from the user's data only
  await page.getByRole("link", { name: "Insights" }).click();
  await page.locator("table.history tbody tr").first().waitFor();
  assert.equal(await page.locator("table.history tbody tr").count(), 3);
  await page.getByText("Shortest 28 days, longest 31 days.").waitFor();
  await page.locator("svg.chart").waitFor();
  await page.getByText("Cramps (1)").waitFor();
  await shot("04-insights");

  // 8. Unsupported context: no estimate, history kept
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("Using hormonal contraception").check();
  await page.getByRole("link", { name: "Today" }).click();
  await page.getByText(/You told us about using hormonal contraception/).waitFor();
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("None of these").check();
  await shot("05-settings");
  await page.getByRole("link", { name: "Settings" }).click();

  // 9. Export contains the data
  const exp = await page.request.get(`${BASE}/api/export`);
  assert.equal(exp.status(), 200);
  const body = await exp.json();
  assert.equal(body.format, "growing-rose-export");
  assert.equal(body.records.filter((r) => r.kind === "period").length, 4);
  assert.ok(JSON.stringify(body).includes("E2E-NOTE-MARKER"));
  assert.ok(JSON.stringify(body).includes("cramps"));

  // 10. Optional sign-in: lock the app with a passkey, check strangers are blocked, sign out and in again
  await page.getByRole("button", { name: "Turn on sign-in with a passkey" }).click();
  await page.getByRole("heading", { name: "Save your recovery codes" }).waitFor();
  assert.equal(await page.locator(".codes li").count(), 10);
  await page.getByLabel("I have saved these codes").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("Sign-in is on.").waitFor();
  const stranger = await browser.newContext();
  assert.equal((await stranger.request.get(`${BASE}/api/records`)).status(), 401);
  await stranger.close();
  await page.getByRole("button", { name: "Sign out of this device" }).click();
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await page.getByRole("link", { name: "Today" }).click();
  await page.getByText("Cycle day 3").waitFor();

  // 11. A request from another site is refused
  const forged = await page.request.put(`${BASE}/api/records/00000000-0000-4000-8000-000000000000`, {
    headers: { origin: "https://evil.example", "content-type": "application/json" },
    data: { kind: "period", data: { start: isoLocal(0), end: null } },
  });
  assert.equal(forged.status(), 403);

  // 12. Turn sign-in off again: back to no login, data intact
  await page.getByRole("link", { name: "Settings" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Turn sign-in off" }).click();
  await page.getByText("Sign-in is off.").waitFor();
  const open = await browser.newContext();
  assert.equal((await open.request.get(`${BASE}/api/records`)).status(), 200);
  await open.close();

  // 13. Delete everything
  await page.getByLabel(/Type delete to confirm/).fill("delete");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete my account and data" }).click();
  await page.getByText("No periods logged yet").waitFor();

  assert.deepEqual(problems, [], `Browser errors:\n${problems.join("\n")}`);
  await browser.close();
  console.log("e2e smoke: all steps passed");
})().catch(async (err) => {
  if (SHOTS && failPage) await failPage.screenshot({ path: `${SHOTS}/failure.png`, fullPage: true }).catch(() => {});
  console.error(err);
  process.exit(1);
});
