import { addDays, daysBetween } from "@growing-rose/cycle-engine";

export { addDays, daysBetween };

const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const longFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });
const yearFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" });

const asUtc = (d: string) => new Date(`${d}T00:00:00Z`);

/** "6 Dec" */
export const short = (d: string) => dateFmt.format(asUtc(d));
/** "Sun, 6 December" */
export const long = (d: string) => longFmt.format(asUtc(d));
/** "6 Dec 2026" */
export const withYear = (d: string) => yearFmt.format(asUtc(d));
/** "December 2026" for a YYYY-MM-01 date */
export const monthTitle = (d: string) => monthFmt.format(asUtc(d));

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function dateRange(a: string, b: string): string {
  return a === b ? short(a) : `${short(a)} – ${short(b)}`;
}
