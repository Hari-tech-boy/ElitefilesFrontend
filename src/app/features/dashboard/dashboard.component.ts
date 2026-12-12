// ============================================================================
// EliteFiles | Dashboard — the owner's home screen
// ============================================================================
// What: stats (shared today, active now, total views, plan), the list of live
//       share links with a countdown ring each, and share history (PRO) or an
//       upgrade banner (FREE).
// How: data comes from the share state signals (filled by ShareService). A
//      1-second "now" signal drives every countdown ring, and the /shares
//      socket reloads the lists when a shop opens a file or a share ends.
// The app header (layout/header) handles navigation and logout, so this page
// no longer draws its own header.
// ============================================================================
import { Component, inject, signal, computed, effect, OnInit, DestroyRef } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { ShareService } from '../../core/services/share.service';
import { SocketService } from '../../core/services/socket.service';
import { AuthService } from '../../core/services/auth.service';
import { authUser, accessToken } from '../../state/auth/auth.state';
import { activeShares, shareHistory, dailyUsage } from '../../state/share/share.state';
import { unreadCount } from '../../state/notifications/notifications.state';
import { Share } from '../../core/models/share.model';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { CountdownRingComponent } from '../../shared/components/countdown-ring/countdown-ring.component';
import { Shield3dComponent } from '../../shared/components/shield-3d/shield-3d.component';
import { printIdFor } from '../../shared/utils/print-footer';
import { showToast } from '../../shared/components/toast/toast.component';
import { SubscriptionService } from '../../core/services/subscription.service';
import { proExpiresAt, proStatus } from '../../state/subscription/subscription.state';
import { formatDurationText } from '../../shared/utils/format-duration';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, DatePipe, ButtonComponent, CountdownRingComponent, Shield3dComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private shareService = inject(ShareService);
  private socketService = inject(SocketService);
  private authService = inject(AuthService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  user = authUser;
  shares = activeShares;
  history = shareHistory;
  usage = dailyUsage;
  unread = unreadCount;

  // PRO from the server's fresh status when loaded (a pass that just ended
  // shows Free at once), else from the login token.
  isPro = computed(() => {
    const s = proStatus();
    return s ? s.userplan === 'PRO' : this.user()?.userplan?.toUpperCase() === 'PRO';
  });

  // Pro pass end ("Until 11 Jan 2027"); "Renew →" in the last 3 days.
  private subscription = inject(SubscriptionService);
  passEnd = proExpiresAt;
  passEndsSoon = computed(() => {
    const end = this.passEnd();
    return !!end && end.getTime() - this.now() < 3 * 24 * 60 * 60 * 1000;
  });
  revokingToken = signal<string | null>(null);

  // Print ID per share token ("EF-7K2QXM"): the shop's papers carry it at the
  // bottom with the copy number, so Priya can match a paper to a share.
  // Worked out in the browser from the token (a hash, see print-footer.ts).
  printIds = signal<Record<string, string>>({});
  private printIdsEffect = effect(() => {
    const known = this.printIds();
    const missing = [...this.shares(), ...(this.history() ?? [])]
      .map(s => s.token)
      .filter((t, i, all) => !!t && !known[t] && all.indexOf(t) === i);
    if (!missing.length) return;
    Promise.all(missing.map(t => printIdFor(t).then(id => [t, id] as const)))
      .then(pairs => this.printIds.update(m => ({ ...m, ...Object.fromEntries(pairs) })))
      .catch(() => {});
  });

  // ── UI-only state ─────────────────────────────────────────────────────────
  // True while loadData() runs, so the page shows grey shimmer placeholders.
  loading = signal(false);
  // true after the first load finished: skeletons only show on the very first
  // load, so revisits (or a user with no shares) never flash placeholders
  loaded = signal(false);

  // Current time, updated every second. Every countdown ring reads it, so
  // all rings tick together from one timer (cheaper than one timer each).
  now = signal(Date.now());

  // "Priya" from "Priya Sharma", for the friendly subtitle.
  firstName = computed(() => this.user()?.name?.trim().split(/\s+/)[0] ?? '');

  // Stat card: how many share links are live right now.
  activeCount = computed(() => this.shares().length);

  // Stat card: views added up across all live links.
  totalViews = computed(() =>
    this.shares().reduce((sum, s) => sum + (s.viewCount || 0), 0),
  );

  // Stat card: how full today's FREE quota is (0–100 %), for the tiny bar.
  usagePercent = computed(() => {
    const u = this.usage();
    if (!u || !u.daily_limit) return 0;
    return Math.min(100, Math.round((u.daily_used / u.daily_limit) * 100));
  });

  // Skeletons only when we have nothing to show yet (first visit). When
  // coming back to the page, the old numbers stay visible while refreshing.
  showStatsSkeleton = computed(() => this.loading() && !this.loaded() && !this.usage());
  showSharesSkeleton = computed(() => this.loading() && !this.loaded() && this.shares().length === 0);

  // Starts data loading, the 1-second clock and the live socket updates.
  ngOnInit(): void {
    this.loadData();
    // The DB plan may differ from the token (Pro just bought on another tab):
    // once the status is in, load the Pro-only history if it now says PRO.
    this.subscription.loadStatus()
      .then(() => { if (this.isPro()) this.shareService.getShareHistory().catch(() => {}); })
      .catch(() => {});

    // One shared ticker for the countdown rings; stopped when we leave the page.
    const tick = setInterval(() => this.now.set(Date.now()), 1000);

    // Live updates: when a print shop opens a file, or a share expires or is
    // revoked, reload the lists so view counts and badges stay current.
    if (accessToken()) this.socketService.connectOwner();
    const refresh = () => {
      this.shareService.getActiveShares().catch(() => {});
      if (this.isPro()) this.shareService.getShareHistory().catch(() => {});
    };
    const offOpened = this.socketService.onFileOpened(refresh);
    // "1 of 2 printed" changes the moment the shop presses Print
    const offPrinted = this.socketService.onFilePrinted(refresh);
    const offEnded = this.socketService.onShareEnded(refresh);
    // Someone typed too many wrong passwords on one of Priya's links: tell her
    // which file, so she can delete that link and send a new one.
    const offLocked = this.socketService.onShareLocked(e => {
      const name = this.shares().find(s => s.token === e.token)?.originalFilename;
      showToast(
        `${name ? `"${name}"` : 'A link'} was locked after too many wrong passwords. Delete it and share a new link.`,
        'error'
      );
      refresh();
    });

    this.destroyRef.onDestroy(() => {
      clearInterval(tick);
      offOpened();
      offPrinted();
      offEnded();
      offLocked();
      this.socketService.disconnectOwner();
    });
  }

  // Loads active shares + today's usage (and history for PRO users).
  async loadData(): Promise<void> {
    this.loading.set(true);
    try {
      await Promise.all([
        this.shareService.getActiveShares().catch(() => {}),
        this.shareService.getDailyUsage().catch(() => {}),
      ]);

      if (this.isPro()) {
        this.shareService.getShareHistory().catch(() => {});
      }
    } finally {
      this.loading.set(false);
      this.loaded.set(true);
    }
  }

  // Kills a link early (FREE and PRO). Asks first because it cannot be undone.
  async onRevoke(token: string): Promise<void> {
    if (!confirm('Delete this file now? This cannot be undone.')) return;
    this.revokingToken.set(token);
    try {
      await this.shareService.revokeShare(token);
      showToast('Share revoked', 'success');
    } catch {
      showToast('Failed to revoke', 'error');
    } finally {
      this.revokingToken.set(null);
    }
  }

  // Copies the public share link (no password in it) so the owner can paste
  // it into WhatsApp again. Falls back to a hidden textarea on old browsers.
  async copyLink(token: string): Promise<void> {
    const url = `${location.origin}/share/${token}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast('Link copied', 'success');
    } catch {
      showToast('Could not copy the link', 'error');
    }
  }

  // Seconds left on a share, using the ticking "now" signal (never below 0).
  secondsLeft(expiresAt: string): number {
    return Math.max(0, Math.floor((new Date(expiresAt).getTime() - this.now()) / 1000));
  }

  // Full length of a share in seconds, so the ring knows how full to be.
  // 0 means "unknown" and the ring simply stays full.
  totalSeconds(share: Share): number {
    return share.expiryMinutes > 0 ? share.expiryMinutes * 60 : 0;
  }

  // "1 view" / "3 views"
  viewsLabel(count: number): string {
    const n = count || 0;
    return `${n} ${n === 1 ? 'view' : 'views'}`;
  }

  /**
   * What: "1 of 2 printed" for a share (print limit), or '' when the server
   * did not send the numbers (older server, or an old share after a restart).
   */
  printsLabel(share: { printLimit?: number | null; printCount?: number | null }): string {
    if (share.printLimit == null) return '';
    return `${share.printCount ?? 0} of ${share.printLimit} printed`;
  }

  // Short file-type tag shown on the file icon: "PDF", "JPG", "PNG"…
  fileExt(name: string | undefined): string {
    const m = /\.([a-z0-9]{2,4})$/i.exec(name || '');
    return m ? m[1].toUpperCase() : 'PDF';
  }

  // Friendly words for the status badge (the colour comes from getStatusClass).
  statusLabel(status: string): string {
    switch (status) {
      case 'ACTIVE': return 'Live';
      case 'OPENED': return 'Opened';
      case 'EXPIRED': return 'Expired';
      case 'REVOKED': return 'Revoked';
      default: return status;
    }
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'ACTIVE': return 'badge--active';
      case 'OPENED': return 'badge--opened'; // shop has opened it, still live
      case 'EXPIRED': return 'badge--expired';
      case 'REVOKED': return 'badge--danger';
      default: return 'badge--expired';
    }
  }

  // "8 min remaining", "6 days 23 hours remaining" (reads "now" so it ticks).
  getRemainingTime(expiresAt: string): string {
    const ms = new Date(expiresAt).getTime() - this.now();
    if (ms <= 0) return 'Expired';
    return `${formatDurationText(ms / 1000)} remaining`;
  }

  // Kept for compatibility; logout now lives in the app header.
  async logout(): Promise<void> {
    await this.authService.logout();
  }
}
