// ============================================================================
// EliteFiles | Duration formatting helpers
// ============================================================================
// PRO shares can now last up to 7 days, so "MM:SS" is no longer enough
// (7 days would show as "10080:00"). Every countdown uses these helpers.
// ============================================================================

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * What: seconds → a ticking clock for countdown bars.
 * Examples: 95 → "01:35", 3725 → "1:02:05", 90061 → "1d 01:01:01"
 */
export function formatClock(totalSeconds: number): string {
  const t = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(t / 86400);
  const h = Math.floor((t % 86400) / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  if (d > 0) return `${d}d ${pad(h)}:${pad(m)}:${pad(s)}`;
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

/**
 * What: seconds → short human text for cards and messages (no seconds).
 * Examples: 600 → "10 min", 3600 → "1 hour", 90000 → "1 day 1 hour", 604800 → "7 days"
 */
export function formatDurationText(totalSeconds: number): string {
  const t = Math.max(0, Math.round(totalSeconds / 60)) * 60; // round to whole minutes
  const d = Math.floor(t / 86400);
  const h = Math.floor((t % 86400) / 3600);
  const m = Math.floor((t % 3600) / 60);
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (d > 0) return h > 0 ? `${plural(d, 'day')} ${plural(h, 'hour')}` : plural(d, 'day');
  if (h > 0) return m > 0 ? `${plural(h, 'hour')} ${m} min` : plural(h, 'hour');
  return `${m} min`;
}
