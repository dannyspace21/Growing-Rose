import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  addDays,
  daysBetween,
  isValidDate,
  PARAMETERS,
  summarize,
  toDayNumber,
  type EngineInput,
} from "../src/index";

interface Vector {
  name: string;
  synthetic: boolean;
  description: string;
  input: EngineInput;
  expected: {
    cycleDay: number | null;
    inPeriodToday?: boolean;
    cycleLengths: number[];
    periodLengths?: (number | null)[];
    warnings?: string[];
    prediction: Record<string, unknown>;
  };
}

const vectorsPath = fileURLToPath(new URL("../../../spec/cycle-vectors/vectors.json", import.meta.url));
const doc = JSON.parse(readFileSync(vectorsPath, "utf8")) as { vectors: Vector[] };

describe("shared cycle vectors", () => {
  it("are all marked synthetic", () => {
    expect(doc.vectors.length).toBeGreaterThan(0);
    for (const v of doc.vectors) expect(v.synthetic).toBe(true);
  });

  for (const v of doc.vectors) {
    it(v.name, () => {
      const s = summarize(v.input);
      expect(s.cycleDay).toBe(v.expected.cycleDay);
      if (v.expected.inPeriodToday !== undefined) expect(s.inPeriodToday).toBe(v.expected.inPeriodToday);
      expect(s.completedCycles.map((c) => c.length)).toEqual(v.expected.cycleLengths);
      if (v.expected.periodLengths) {
        expect(s.completedCycles.map((c) => c.periodLength)).toEqual(v.expected.periodLengths);
      }
      expect(s.warnings).toEqual(v.expected.warnings ?? []);
      expect(s.prediction).toMatchObject(v.expected.prediction);
      // Fertility estimates stay off until the method is clinically reviewed.
      expect(s.fertility).toEqual({ status: "unavailable", reason: "pending_clinical_review" });
    });
  }
});

describe("estimate honesty", () => {
  it("never shows an estimate below the minimum history", () => {
    for (let n = 0; n < PARAMETERS.minCompletedCycles; n++) {
      const periods = Array.from({ length: n + 1 }, (_, i) => ({ start: addDays("2026-01-01", i * 30) }));
      const s = summarize({ periods, today: addDays("2026-01-01", n * 30 + 1) });
      expect(s.prediction.status).toBe("none");
    }
  });

  it("range always spans the user's own shortest and longest recent cycles", () => {
    const lengths = [24, 33, 27, 41, 29];
    let d = "2026-01-01";
    const periods = [{ start: d }];
    for (const l of lengths) {
      d = addDays(d, l);
      periods.push({ start: d });
    }
    const s = summarize({ periods, today: d });
    expect(s.prediction).toMatchObject({
      status: "estimate",
      earliestStart: addDays(d, 24),
      latestStart: addDays(d, 41),
    });
  });

  it("abstains for every unsupported context", () => {
    const periods = [0, 28, 56, 84].map((n) => ({ start: addDays("2026-01-01", n) }));
    for (const context of ["postpartum_or_breastfeeding", "hormonal_contraception", "perimenopause"] as const) {
      const s = summarize({ periods, today: "2026-03-30", context });
      expect(s.prediction).toMatchObject({ status: "none", reason: "unsupported_context" });
    }
  });

  it("does not depend on the order periods are given in", () => {
    const periods = [0, 31, 57, 87].map((n) => ({ start: addDays("2026-01-01", n) }));
    const a = summarize({ periods, today: "2026-04-01" });
    const b = summarize({ periods: [...periods].reverse(), today: "2026-04-01" });
    expect(b).toEqual(a);
  });
});

describe("dates", () => {
  it("rejects malformed and impossible dates", () => {
    for (const bad of ["2026-02-30", "2026-13-01", "26-01-01", "2026-1-1", "", "2027-02-29"]) {
      expect(isValidDate(bad)).toBe(false);
      expect(() => toDayNumber(bad)).toThrow(RangeError);
    }
    expect(isValidDate("2028-02-29")).toBe(true);
  });

  it("does arithmetic across month, year and leap boundaries", () => {
    expect(addDays("2027-12-31", 1)).toBe("2028-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
  });
});
