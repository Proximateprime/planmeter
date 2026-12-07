import type { LimitWindow, TimeToLimitUnit } from '../config/plans';

/** The longest a limit can last in each window, in hours: 5 hours, a week, a 31-day month. */
export const WINDOW_MAX_HOURS: Record<LimitWindow, number> = { '5h': 5, weekly: 168, monthly: 744 };

/** Normalizes a "hit the limit after N <unit>" entry to hours. */
export function timeToLimitHours(value: number, unit: TimeToLimitUnit): number {
  return unit === 'days' ? value * 24 : value;
}

/** Formats stored hours back into a compact, human string ("3.5h" / "2d"). */
export function formatTimeToLimit(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return '—';
  const oneDecimal = (n: number) => {
    const r = Math.round(n * 10) / 10;
    return r % 1 === 0 ? String(r) : r.toFixed(1);
  };
  if (hours > 0 && hours < 0.1) return `${Math.max(1, Math.round(hours * 60))}m`;
  // Round first, so 23.96 hours reads "1d" rather than "24.0h".
  if (Math.round(hours * 10) / 10 >= 24) return `${oneDecimal(hours / 24)}d`;
  return `${oneDecimal(hours)}h`;
}

/** Agent hours as "5h 52m", "45m" or "3h", the way people say them. */
export function formatHoursMinutes(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return '—';
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** A share of the limit: two decimals under 1% (0.84%), one above (56.6%). */
export function formatLimitPct(pct: number | string | null): string {
  if (pct === null) return '—';
  const n = Number(pct);
  if (!Number.isFinite(n)) return '—';
  const digits = n < 1 ? 2 : 1;
  return `${Number(n.toFixed(digits))}%`;
}
