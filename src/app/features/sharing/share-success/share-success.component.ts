import { Component, inject, signal, computed, OnInit, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ShareService } from '../../../core/services/share.service';
import { SocketService } from '../../../core/services/socket.service';
import { authUser, accessToken } from '../../../state/auth/auth.state';
import { takeLastShare } from '../../../state/upload/upload.state';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { CountdownTimerComponent } from '../../../shared/components/countdown-timer/countdown-timer.component';
import { showToast } from '../../../shared/components/toast/toast.component';
import { ShareStatus, ShareResult } from '../../../core/models/share.model';
import { formatDurationText } from '../../../shared/utils/format-duration';

@Component({
  selector: 'app-share-success',
  standalone: true,
  imports: [RouterLink, ButtonComponent, CountdownTimerComponent],
  templateUrl: './share-success.component.html',
  styleUrl: './share-success.component.scss',
})
export class ShareSuccessComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private shareService = inject(ShareService);
  private socketService = inject(SocketService);
  private destroyRef = inject(DestroyRef);

  user = authUser;
  // The share we just created, taken once from upload state in ngOnInit.
  // null after a page reload or when opening an old /share-success link.
  result = signal<ShareResult | null>(null);
  // Full password: lives only in this page. Gone when Priya navigates away.
  password = computed(() => this.result()?.password ?? '');
  token = signal('');
  status = signal<ShareStatus | null>(null);
  revoking = signal(false);
  copied = signal<'password' | 'link' | null>(null);

  isPro = computed(() => this.user()?.Userplan?.toUpperCase() === 'PRO');
  timeRemaining = this.socketService.timeRemaining;

  shareUrl = computed(() => {
    const r = this.result();
    return r?.shareUrl || `${location.origin}/share/${this.token()}`;
  });

  // Seconds left: from the upload response, else from GET /status (reload case)
  private secondsLeft = computed(() => {
    const r = this.result();
    if (r?.expiresAt) return (new Date(r.expiresAt).getTime() - Date.now()) / 1000;
    return this.status()?.remainingSeconds ?? null;
  });

  /**
   * What: the pre-filled WhatsApp message for the print shop.
   * Example: "Here is my secure document: http://…/share/<token>
   *           Password: Marks2026
   *           Valid for 7 days"
   * Lines we do not know (no password after a reload, no expiry yet) are left out
   * instead of showing "Password: " empty or a wrong "10 min".
   */
  whatsappUrl = computed(() => {
    const lines = [`Here is my secure document: ${this.shareUrl()}`];
    const pw = this.password();
    if (pw) lines.push(`Password: ${pw}`);
    const secs = this.secondsLeft();
    if (secs !== null && secs > 0) lines.push(`Valid for ${formatDurationText(secs)}`);
    return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  });

  ngOnInit(): void {
    const tk = this.route.snapshot.paramMap.get('token') || '';
    this.token.set(tk);

    // Take the just-created share (with its one-time password). Only works
    // right after an upload of THIS token; afterwards it is cleared everywhere.
    this.result.set(takeLastShare(tk));

    // Connect owner socket for live updates
    const u = this.user();
    const at = accessToken();
    if (u && at) {
      this.socketService.connectOwner(u.userId, at);
    }

    // Connect viewer socket for countdown
    if (tk) {
      this.socketService.connectViewer(tk);
    }

    // Fetch status
    this.loadStatus(tk);

    this.destroyRef.onDestroy(() => {
      this.socketService.disconnectViewer();
    });
  }

  async loadStatus(token: string): Promise<void> {
    try {
      const s = await this.shareService.getShareStatus(token);
      this.status.set(s);
    } catch {
      // Status fetch failed — not critical
    }
  }

  async copyToClipboard(text: string, type: 'password' | 'link'): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(type);
      showToast(`${type === 'password' ? 'Password' : 'Link'} copied!`, 'success');
      setTimeout(() => this.copied.set(null), 2000);
    } catch {
      showToast('Failed to copy', 'error');
    }
  }

  async onRevoke(): Promise<void> {
    if (!confirm('Delete this file now? This cannot be undone.')) return;
    this.revoking.set(true);
    try {
      await this.shareService.revokeShare(this.token());
      showToast('Share revoked and file deleted', 'success');
      this.router.navigate(['/dashboard']);
    } catch {
      showToast('Failed to revoke share', 'error');
    } finally {
      this.revoking.set(false);
    }
  }
}
