/**
 * Today's date as YYYY-MM-DD in the person's own time zone. `toISOString()` gives the
 * UTC date, which in the Americas turns over in the evening, so a file downloaded at
 * 8 PM would be named for tomorrow.
 */
export function todayLocalDateString(now: Date = new Date()): string {
  const tzOffsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - tzOffsetMs).toISOString().slice(0, 10);
}

/**
 * A YYYY-MM-DD date as "Nov 30", or "Nov 30, 2025" when it isn't this year. The date
 * is read as a calendar day, so no time zone can move it to the day before.
 */
export function formatShortDate(ymd: string, now: Date = new Date()): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  const sameYear = d.getUTCFullYear() === now.getFullYear();
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' });
}
