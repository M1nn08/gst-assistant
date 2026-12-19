/** "2026-11" → { start: 2026-11-01, end: 2026-12-01 } as UTC dates, for DATE columns (end exclusive). */
export function monthRange(month: string): { start: Date; end: Date } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  const year = Number(m[1]);
  const monthIndex = Number(m[2]) - 1;
  return { start: new Date(Date.UTC(year, monthIndex, 1)), end: new Date(Date.UTC(year, monthIndex + 1, 1)) };
}

export function monthLabel(month: string): string {
  const r = monthRange(month);
  if (!r) return month;
  return r.start.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function shiftMonth(month: string, delta: number): string {
  const r = monthRange(month)!;
  const d = new Date(Date.UTC(r.start.getUTCFullYear(), r.start.getUTCMonth() + delta, 1));
  return d.toISOString().slice(0, 7);
}

export function formatDate(d: Date | null | undefined): string {
  if (!d) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}
