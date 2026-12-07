/**
 * Today's date as YYYY-MM-DD in the person's own time zone. `toISOString()` gives the
 * UTC date, which in the Americas turns over in the evening, so a file downloaded at
 * 8 PM would be named for tomorrow.
 */
export function todayLocalDateString(now: Date = new Date()): string {
  const tzOffsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - tzOffsetMs).toISOString().slice(0, 10);
}
