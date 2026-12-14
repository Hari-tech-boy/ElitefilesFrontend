// ============================================================================
// EliteFiles | Owner dashboard (/admin) — only for the app owner
// ============================================================================
// What: Hari's business view: how many Free and Pro users, how much was
//       earned, and how people use the app (shares, opens, prints) with a
//       30-day chart and a 6-month earnings chart.
// Who: users whose email is in the backend's ADMIN_EMAILS (adminGuard + the
//      server's own 404 for everyone else).
// Privacy: the server sends counts only — no names, emails or files.
// How: one GET /api/admin/stats, refreshed every minute while the tab is
//      visible. Charts are plain HTML bars (no chart library = nothing added
//      to the app's download size). "Days" are India days (IST).
// ============================================================================
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { AdminService } from './admin.service';
import { AdminStats } from './admin.model';
import { formatDurationText } from '../../shared/utils/format-duration';

/** Which number the 30-day chart shows (one at a time: never two scales on one chart). */
type DailyMetric = 'shares' | 'activeUsers' | 'signups';

const METRIC_LABEL: Record<DailyMetric, { one: string; many: string; button: string }> = {
  shares: { one: 'share', many: 'shares', button: 'Shares' },
  activeUsers: { one: 'active user', many: 'active users', button: 'Active users' },
  signups: { one: 'sign-up', many: 'sign-ups', button: 'Sign-ups' },
};

const REFRESH_MS = 60_000;

/** Rupees: ₹1,49,000 (Indian grouping); paise shown only when there are any. */
const inr = (v: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: Number.isInteger(v) ? 0 : 2,
  }).format(v);

/** '2026-12-14' → '14 Dec' (the date is already an India day). */
const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** '2026-12' → 'Dec' (or 'Dec 2026' when long). */
const monthLabel = (ym: string, long = false) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-IN', {
    month: 'short', ...(long ? { year: 'numeric' } : {}), timeZone: 'UTC',
  });

/**
 * What: a round top for a chart's scale, so the top line reads "10", "20",
 *       "50" instead of "37". Example: 37 → 50, 8 → 10, 0 → 1.
 */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const steps = [1, 2, 5, 10];
  return (steps.find(s => s * p >= v) ?? 10) * p;
}

/** Percent of a part, for bar widths; 0 when the whole is 0. */
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-dashboard.component.scss',
})
export class AdminDashboardComponent implements OnInit {
  private admin = inject(AdminService);
  private destroyRef = inject(DestroyRef);

  stats = signal<AdminStats | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);

  metric = signal<DailyMetric>('shares');
  metricLabels = METRIC_LABEL;
  metricKeys = Object.keys(METRIC_LABEL) as DailyMetric[];
  /** Bar under the pointer / keyboard focus (index), null = none. */
  hoverDay = signal<number | null>(null);
  hoverMonth = signal<number | null>(null);

  inr = inr;
  dayLabel = dayLabel;
  monthLabel = monthLabel;

  ngOnInit(): void {
    void this.load();
    // Fresh numbers every minute, but only while Hari is looking at the tab.
    const timer = setInterval(() => {
      if (!document.hidden) void this.load(true);
    }, REFRESH_MS);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  /**
   * What: loads the numbers. `quiet` = background refresh: keeps the old
   *       numbers on screen and does not flash the loading state.
   */
  async load(quiet = false): Promise<void> {
    if (!quiet) this.loading.set(true);
    try {
      this.stats.set(await this.admin.loadStats());
      this.error.set(null);
    } catch (err) {
      // A failed background refresh keeps the last good numbers.
      if (!quiet || !this.stats()) this.error.set(err instanceof Error ? err.message : 'Could not load the numbers.');
    } finally {
      this.loading.set(false);
    }
  }

  // ── Users: Free vs Pro split bar ──
  planSplit = computed(() => {
    const u = this.stats()?.users;
    if (!u) return null;
    const whole = u.free + u.pro;
    return { freePct: share(u.free, whole), proPct: share(u.pro, whole) };
  });

  // ── Usage funnel: created → opened → printed ──
  funnel = computed(() => {
    const s = this.stats()?.usage;
    if (!s) return [];
    return [
      { label: 'Shares created', value: s.sharesTotal, pct: 100 },
      { label: 'Opened by the shop', value: s.openedShares, pct: share(s.openedShares, s.sharesTotal) },
      { label: 'Printed at least once', value: s.printedShares, pct: share(s.printedShares, s.sharesTotal) },
    ];
  });

  // ── 30-day chart ──
  dailyMax = computed(() => niceMax(Math.max(0, ...(this.stats()?.daily ?? []).map(d => d[this.metric()]))));

  dailyBars = computed(() => {
    const m = this.metric();
    const max = this.dailyMax();
    const words = METRIC_LABEL[m];
    return (this.stats()?.daily ?? []).map(d => ({
      date: d.date,
      value: d[m],
      pct: share(d[m], max),
      aria: `${dayLabel(d.date)}: ${d[m]} ${d[m] === 1 ? words.one : words.many}`,
    }));
  });

  /** Text above the chart: the hovered day, or the 30-day total. */
  dailyReadout = computed(() => {
    const bars = this.dailyBars();
    const words = METRIC_LABEL[this.metric()];
    const i = this.hoverDay();
    if (i !== null && bars[i]) {
      const b = bars[i];
      return { value: b.value, text: `${b.value === 1 ? words.one : words.many} on ${dayLabel(b.date)}` };
    }
    if (this.metric() === 'activeUsers') {
      // Active users cannot be summed over days (the same person counts each day)
      const a = this.stats()?.users.active30d ?? 0;
      return { value: a, text: 'different users made a share in 30 days' };
    }
    const total = bars.reduce((sum, b) => sum + b.value, 0);
    return { value: total, text: `${total === 1 ? words.one : words.many} in the last 30 days` };
  });

  /** Dates under the chart: first, middle and last day. */
  dailyTicks = computed(() => {
    const d = this.stats()?.daily ?? [];
    if (!d.length) return [];
    return [d[0], d[Math.floor(d.length / 2)], d[d.length - 1]].map(x => dayLabel(x.date));
  });

  // ── 6-month earnings chart ──
  monthMax = computed(() => niceMax(Math.max(0, ...(this.stats()?.monthly ?? []).map(m => m.revenueInr))));

  monthBars = computed(() => {
    const max = this.monthMax();
    return (this.stats()?.monthly ?? []).map(m => ({
      ...m,
      label: monthLabel(m.month),
      pct: share(m.revenueInr, max),
      aria: `${monthLabel(m.month, true)}: ${inr(m.revenueInr)} from ${m.payments} payment${m.payments === 1 ? '' : 's'}`,
    }));
  });

  monthReadout = computed(() => {
    const i = this.hoverMonth();
    const bars = this.monthBars();
    if (i !== null && bars[i]) {
      const b = bars[i];
      return { value: inr(b.revenueInr), text: `${monthLabel(b.month, true)} · ${b.payments} payment${b.payments === 1 ? '' : 's'}` };
    }
    const total = bars.reduce((sum, b) => sum + b.revenueInr, 0);
    return { value: inr(total), text: 'in the last 6 months' };
  });

  // ── Expiry times people pick (last 30 days) ──
  expiryBars = computed(() => {
    const list = this.stats()?.expiryChoices ?? [];
    const max = Math.max(1, ...list.map(e => e.shares));
    const total = list.reduce((s, e) => s + e.shares, 0);
    return list.map(e => ({
      label: formatDurationText(e.minutes * 60),
      value: e.shares,
      pct: share(e.shares, max),
      ofTotal: Math.round(share(e.shares, total)),
    }));
  });

  /** Payments badge: live money, test money, or switched off. */
  modeLabel = computed(() => {
    const e = this.stats()?.earnings;
    if (!e) return '';
    if (!e.ready) return 'Payments SQL not run';
    return e.mode === 'live' ? 'Live payments' : e.mode === 'test' ? 'Test mode' : 'Payments off';
  });
}
