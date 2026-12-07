import type { TimeToLimitUnit } from '../config/plans';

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
  // Round first, so 23.96 hours reads "1d" rather than "24.0h".
  if (Math.round(hours * 10) / 10 >= 24) return `${oneDecimal(hours / 24)}d`;
  return `${oneDecimal(hours)}h`;
}
