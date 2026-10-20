import type { LimitWindow } from '../config/plans';

/** Average days in a month, used for window normalisation. */
const AVG_DAYS_PER_MONTH = 30.44;

/**
 * How many windows of this cadence fit in an average month. Used to convert
 * "% of this window's limit used" into a monthly-equivalent %, i.e. the
 * fraction of a full month's worth of quota this single entry represents,
 * assuming you could fully use every window (a ceiling comparison, not a
 * guarantee that quotas actually stack that way).
 */
export function windowsPerMonth(window: LimitWindow): number {
  switch (window) {
    case 'monthly':
      return 1;
    case 'weekly':
      return AVG_DAYS_PER_MONTH / 7;
    case '5h':
      return (AVG_DAYS_PER_MONTH * 24) / 5;
  }
}

/** Converts a window-scoped limit_pct into a monthly-equivalent percentage. */
export function monthlyEquivalentPct(limitPct: number, window: LimitWindow): number {
  return limitPct / windowsPerMonth(window);
}

/**
 * work_per_dollar = work / (price * monthlyFraction), where monthlyFraction
 * is the monthly-equivalent % expressed as a 0..1 fraction. Returns null when
 * price is 0 (or negative) since the ratio is undefined/meaningless there —
 * callers should exclude such entries from per-dollar stats with a note.
 */
export function workPerDollar(work: number, priceUsd: number, limitPct: number, window: LimitWindow): number | null {
  if (priceUsd <= 0) return null;
  const monthlyFraction = monthlyEquivalentPct(limitPct, window) / 100;
  if (monthlyFraction <= 0) return null;
  return work / (priceUsd * monthlyFraction);
}

/** work per 1% of the (raw, window-scoped) limit used. */
export function workPerPctLimit(work: number, limitPct: number): number | null {
  if (limitPct <= 0) return null;
  return work / limitPct;
}
