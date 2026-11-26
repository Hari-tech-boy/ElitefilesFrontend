import { Component, inject, signal, computed, OnInit, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ShareService } from '../../../core/services/share.service';
import { SocketService } from '../../../core/services/socket.service';
import { authUser, accessToken } from '../../../state/auth/auth.state';
import { uploadResult, uploadPassword } from '../../../state/upload/upload.state';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { CountdownTimerComponent } from '../../../shared/components/countdown-timer/countdown-timer.component';
import { showToast } from '../../../shared/components/toast/toast.component';
import { ShareStatus } from '../../../core/models/share.model';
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
  result = uploadResult;
  password = uploadPassword;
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

  whatsappUrl = computed(() => {
    const url = this.shareUrl();
    const pw = this.password();
    const r = this.result();
    // "Valid for 10 min" / "Valid for 7 days" (PRO shares can be long)
    const seconds = r ? (new Date(r.expiresAt).getTime() - Date.now()) / 1000 : 600;
    const text = encodeURIComponent(
      `Here is my secure document: ${url}\nPassword: ${pw}\nValid for ${formatDurationText(seconds)}`
    );
    return `https://wa.me/?text=${text}`;
  });

  ngOnInit(): void {
    const tk = this.route.snapshot.paramMap.get('token') || '';
    this.token.set(tk);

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
