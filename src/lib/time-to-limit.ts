import type { TimeToLimitUnit } from '../config/plans';

/** Normalizes a "hit the limit after N <unit>" entry to hours. */
export function timeToLimitHours(value: number, unit: TimeToLimitUnit): number {
  return unit === 'days' ? value * 24 : value;
}

/** Formats stored hours back into a compact, human string ("3.5h" / "2d"). */
export function formatTimeToLimit(hours: number | null): string {
  if (hours === null) return '—';
  if (hours >= 24) {
    const days = hours / 24;
    return `${days % 1 === 0 ? days : days.toFixed(1)}d`;
  }
  return `${hours % 1 === 0 ? hours : hours.toFixed(1)}h`;
}
