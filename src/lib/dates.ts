/**
 * A real YYYY-MM-DD calendar date. 2026-13-01 and 2026-02-30 are rejected (they
 * would otherwise reach queries as Invalid Date or roll over to another day).
 */
export function isCalendarDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}
