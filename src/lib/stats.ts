/** Pure statistics helpers: median, quantiles, Tukey-fence outlier flags. */

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

/**
 * Linear-interpolation quantile (same convention as numpy's default / Excel's
 * PERCENTILE.INC). `q` is in [0, 1].
 */
export function quantile(values: number[], q: number): number | null {
  if (values.length === 0) return null;
  if (q < 0 || q > 1) throw new Error('quantile: q must be in [0, 1]');
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  const frac = pos - lo;
  return sorted[lo] + (sorted[hi] - sorted[lo]) * frac;
}

export interface Iqr {
  q1: number;
  q3: number;
  iqr: number;
}

export function iqr(values: number[]): Iqr | null {
  if (values.length === 0) return null;
  const q1 = quantile(values, 0.25)!;
  const q3 = quantile(values, 0.75)!;
  return { q1, q3, iqr: q3 - q1 };
}

const MIN_N_FOR_OUTLIERS = 4;
/** ln(1.22): the smallest spread the fences assume, about a 22% gap between quartiles. */
const MIN_LOG_IQR = 0.2;

/**
 * Tukey-fence outlier detection computed on log scale (ln(value)), since the
 * underlying work/limit/price distributions are right-skewed. A true log means the
 * result doesn't depend on the metric's units (0.01 to 0.3 and 10 to 300 are flagged
 * alike). Returns a boolean array parallel to `values`. Requires at least
 * `MIN_N_FOR_OUTLIERS` positive values to flag anything; zero, negative and non-finite
 * values are never flagged, since they're out of domain for a log. When most values
 * are nearly identical, a floor on the spread keeps ordinary sessions from being
 * flagged just for differing a little.
 */
export function tukeyOutliersLogScale(values: number[]): boolean[] {
  const n = values.length;
  if (n < MIN_N_FOR_OUTLIERS) return values.map(() => false);

  const logValues = values.map((v) => (Number.isFinite(v) && v > 0 ? Math.log(v) : null));
  const finiteLogs = logValues.filter((v): v is number => v !== null);
  if (finiteLogs.length < MIN_N_FOR_OUTLIERS) return values.map(() => false);

  const bounds = iqr(finiteLogs)!;
  // A floor on the spread: when most values are nearly the same, plain Tukey fences
  // shrink to almost nothing and flag ordinary sessions. With the floor, a value has
  // to be more than about 35% beyond the quartiles to count as an outlier.
  const spread = Math.max(bounds.iqr, MIN_LOG_IQR);
  const lowerFence = bounds.q1 - 1.5 * spread;
  const upperFence = bounds.q3 + 1.5 * spread;

  return logValues.map((lv) => (lv === null ? false : lv < lowerFence || lv > upperFence));
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}
