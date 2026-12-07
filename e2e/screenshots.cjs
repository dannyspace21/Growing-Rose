// Takes the README screenshots from a running, EMPTY Growing Rose server using made-up data.
// Usage: BASE_URL=http://localhost:8080 OUT=docs/screenshots node e2e/screenshots.cjs
const { chromium } = require("playwright");
const crypto = require("node:crypto");

const BASE = process.env.BASE_URL ?? "http://localhost:8080";
const OUT = process.env.OUT ?? "docs/screenshots";

const pad = (n) => String(n).padStart(2, "0");
const iso = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Entirely invented history: cycles of 29, 27, 31, 28, 30 and 28 days.
const lengths = [29, 27, 31, 28, 30, 28];
const lastStart = -9; // the current period began 9 days ago
const starts = [lastStart];
for (let i = lengths.length - 1; i >= 0; i--) starts.unshift(starts[0] - lengths[i]);
const durations = [5, 4, 5, 6, 5, 5, 5];

const logs = {};
const log = (offset, data) => (logs[iso(offset)] = { ...(logs[iso(offset)] ?? {}), date: iso(offset), ...data });
starts.forEach((s, i) => {
  if (s < -60) return;
  log(s, { flow: "medium", symptoms: ["cramps", "fatigue"], pain: 5, mood: ["sensitive"] });
  log(s + 1, { flow: "heavy", symptoms: ["cramps"], pain: 4 });
  log(s + 2, { flow: "medium", symptoms: ["backache"] });
  log(s + 3, { flow: "light" });
});
// Temperature readings across the previous cycle, with a few missed mornings left blank.
const prevStart = starts.at(-2);
for (let d = prevStart; d < 0; d++) {
  if ((d - prevStart) % 6 === 4) continue;
  const day = d - prevStart;
  const shifted = day >= 15;
  const value = 36.3 + (shifted ? 0.32 : 0) + 0.06 * Math.sin(day * 1.7);
  log(d, { bbt: { value: Number(value.toFixed(2)), unit: "C", time: "06:40" } });
}
log(prevStart + 13, { ovulationTest: "faint", cervicalFluid: "watery" });
log(prevStart + 14, { ovulationTest: "positive", cervicalFluid: "egg_white" });
log(prevStart + 15, { ovulationTest: "negative", cervicalFluid: "creamy" });
log(prevStart + 24, { symptoms: ["bloating", "breast_tenderness"], mood: ["irritable"] });
log(-3, { symptoms: ["headache"], mood: ["calm"] });

async function seed(page) {
  const put = (id, kind, data) =>
    page.request.put(`${BASE}/api/records/${id}`, {
      headers: { origin: BASE, "content-type": "application/json" },
      data: { kind, data },
    });
  await put("settings", "settings", {
    context: "none",
    tracking: { symptoms: true, mood: true, cervicalFluid: true, bbt: true, tests: true },
  });
  for (let i = 0; i < starts.length; i++) {
    const end = i === starts.length - 1 ? iso(starts[i] + durations[i] - 1) : iso(starts[i] + durations[i] - 1);
    await put(crypto.randomUUID(), "period", { start: iso(starts[i]), end });
  }
  for (const l of Object.values(logs)) {
    if (l.date > iso(0)) continue;
    await put(crypto.randomUUID(), "daylog", l);
  }
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const seeded = await browser.newContext();
  const sp = await seeded.newPage();
  await sp.goto(BASE);
  await sp.getByText("No periods logged yet").waitFor();
  await seed(sp);
  await seeded.close();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const desk = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 });

  const open = async (ctx, hash) => {
    const p = await ctx.newPage();
    await p.goto(`${BASE}/#${hash}`);
    await p.locator(".content h1").first().waitFor();
    await p.waitForTimeout(300);
    return p;
  };

  for (const [name, ctx] of [["mobile", phone], ["desktop", desk]]) {
    for (const tab of ["today", "calendar", "insights", "settings"]) {
      const p = await open(ctx, tab);
      // Insights: scroll to the temperature chart, which is the most informative part.
      if (tab === "insights") {
        await p.evaluate(() => document.querySelector("svg.chart")?.scrollIntoView({ block: "center" }));
        await p.waitForTimeout(200);
      }
      await p.screenshot({ path: `${OUT}/${name}-${tab}.png` });
      await p.close();
    }
  }
  // The day log sheet, with the optional observations turned on
  const p = await open(phone, "calendar");
  await p.getByRole("button", { name: /Log today|^\d+$/ }).first().waitFor().catch(() => {});
  await p.locator(".day.today").click();
  await p.locator("dialog").waitFor();
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/mobile-log.png` });
  await browser.close();
  console.log("screenshots written to", OUT);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
