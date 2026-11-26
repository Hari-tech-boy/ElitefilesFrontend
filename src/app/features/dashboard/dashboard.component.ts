import { Component, inject, signal, computed, OnInit, DestroyRef } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ShareService } from '../../core/services/share.service';
import { SocketService } from '../../core/services/socket.service';
import { AuthService } from '../../core/services/auth.service';
import { authUser, accessToken } from '../../state/auth/auth.state';
import { activeShares, shareHistory, dailyUsage } from '../../state/share/share.state';
import { unreadCount } from '../../state/notifications/notifications.state';
import { SlicePipe } from '@angular/common';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { showToast } from '../../shared/components/toast/toast.component';
import { formatDurationText } from '../../shared/utils/format-duration';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, ButtonComponent, SlicePipe],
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

  isPro = computed(() => this.user()?.Userplan?.toUpperCase() === 'PRO');
  revokingToken = signal<string | null>(null);

  ngOnInit(): void {
    this.loadData();

    // Live updates: when a print shop opens a file, or a share expires or is
    // revoked, reload the lists so view counts and badges stay current.
    if (accessToken()) this.socketService.connectOwner();
    const refresh = () => {
      this.shareService.getActiveShares().catch(() => {});
      if (this.isPro()) this.shareService.getShareHistory().catch(() => {});
    };
    const offOpened = this.socketService.onFileOpened(refresh);
    const offEnded = this.socketService.onShareEnded(refresh);

    this.destroyRef.onDestroy(() => {
      offOpened();
      offEnded();
      this.socketService.disconnectOwner();
    });
  }

  async loadData(): Promise<void> {
    await Promise.all([
      this.shareService.getActiveShares().catch(() => {}),
      this.shareService.getDailyUsage().catch(() => {}),
    ]);

    if (this.isPro()) {
      this.shareService.getShareHistory().catch(() => {});
    }
  }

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

  getStatusClass(status: string): string {
    switch (status) {
      case 'ACTIVE': return 'badge--active';
      case 'OPENED': return 'badge--opened'; // shop has opened it, still live
      case 'EXPIRED': return 'badge--expired';
      case 'REVOKED': return 'badge--danger';
      default: return 'badge--expired';
    }
  }

  getRemainingTime(expiresAt: string): string {
    const ms = new Date(expiresAt).getTime() - Date.now();
    if (ms <= 0) return 'Expired';
    // "8 min remaining", "6 days 23 hours remaining"
    return `${formatDurationText(ms / 1000)} remaining`;
  }

  async logout(): Promise<void> {
    await this.authService.logout();
  }
}
