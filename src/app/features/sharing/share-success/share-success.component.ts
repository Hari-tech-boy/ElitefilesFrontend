import { Component, inject, signal, computed, effect, untracked, OnInit, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ShareService, isShareToken } from '../../../core/services/share.service';
import { SocketService, ShareEndReason } from '../../../core/services/socket.service';
import { authUser, accessToken } from '../../../state/auth/auth.state';
import { takeLastShare } from '../../../state/upload/upload.state';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { CountdownRingComponent } from '../../../shared/components/countdown-ring/countdown-ring.component';
import { Shield3dComponent, ShieldState } from '../../../shared/components/shield-3d/shield-3d.component';
import { showToast } from '../../../shared/components/toast/toast.component';
import { ShareStatus, ShareResult } from '../../../core/models/share.model';
import { formatDurationText } from '../../../shared/utils/format-duration';
import { PrintNote, printNoteSentence, printNoteText } from '../../../shared/utils/print-note';
import { printIdFor } from '../../../shared/utils/print-footer';

@Component({
  selector: 'app-share-success',
  standalone: true,
  imports: [RouterLink, ButtonComponent, CountdownRingComponent, Shield3dComponent],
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

  isPro = computed(() => this.user()?.userplan?.toUpperCase() === 'PRO');

  // How the share ended: live event from /shares ('EXPIRED' | 'REVOKED'),
  // or 'GONE' when it had already ended before this page loaded (404).
  ended = signal<ShareEndReason | 'GONE' | null>(null);

  // Link locked after too many wrong passwords: the live SHARE_LOCKED event
  // sets lockedLive at once; after a reload GET /status says isLocked.
  private lockedLive = signal(false);
  locked = computed(() => !this.ended() && (this.lockedLive() || !!this.status()?.isLocked));

  // ── Owner countdown, worked out in the browser ─────────────────────────────
  // The server only sends per-second ticks to the print shop's page AFTER the
  // file is opened, so the owner page counts down on its own from the expiry
  // time. `now` ticks every second; everything below follows it.
  private now = signal(Date.now());
  // Expiry as a timestamp: from the upload response, else from GET /status
  private expiresAtMs = signal<number | null>(null);
  timeRemaining = computed(() => {
    const at = this.expiresAtMs();
    return at === null ? 0 : Math.max(0, Math.floor((at - this.now()) / 1000));
  });

  // ── UI-only helpers for the redesigned page ────────────────────────────────
  // Largest "seconds left" we have seen. The countdown ring uses it as its full
  // length so it starts full and drains, even though the page never got the
  // original duration from the upload response.
  private maxSeenSeconds = signal(0);
  // Ring length: the share's full duration if the server told us
  // (expiryMinutes), else the largest value seen so far.
  // Once the server tells us the share's real length (expiryMinutes), use it:
  // the largest value seen can be too big if the phone's clock is off. Until
  // then, the largest value seen is the best guess.
  ringTotal = computed(() => {
    const minutes = this.status()?.expiryMinutes;
    return minutes ? minutes * 60 : this.maxSeenSeconds();
  });

  // Hero shield: closed lock while the share lives, cracked/dimmed once ended
  // (a link locked after wrong passwords also shows the dimmed shield: it is a warning, not success)
  shieldState = computed<ShieldState>(() => (this.ended() || this.locked() ? 'ended' : 'locked'));

  // Views so far (0 until the print shop opens it)
  viewCount = computed(() => this.status()?.viewCount ?? 0);
  viewLabel = computed(() => {
    const n = this.viewCount();
    return n === 1 ? '1 view' : `${n} views`;
  });

  // ── Print limit: "Printed 1 of 2" ──────────────────────────────────────────
  // The live FILE_PRINTED event wins; else GET /status; right after the upload
  // the limit is the copies Priya picked. null limit = not known (older server).
  private printsLive = signal<{ count: number; limit: number } | null>(null);
  printLimit = computed<number | null>(() =>
    this.printsLive()?.limit ?? this.status()?.printLimit ?? this.result()?.printNote?.copies ?? null);
  printCount = computed(() => this.printsLive()?.count ?? this.status()?.printCount ?? 0);
  printLabel = computed(() => {
    const limit = this.printLimit();
    const count = this.printCount();
    if (limit === null) return count > 0 ? 'Printed' : 'Not printed yet';
    if (count === 0) return this.ended() ? 'Not printed' : `Not printed yet · ${limit === 1 ? '1 copy' : limit + ' copies'} allowed`;
    return `${count} of ${limit} printed`;
  });

  constructor() {
    // Remember the biggest timeRemaining() value (see maxSeenSeconds above)
    effect(() => {
      const t = this.timeRemaining();
      if (t > untracked(this.maxSeenSeconds)) this.maxSeenSeconds.set(t);
    });
  }

  // Empty when the URL token is not a real share token (nothing to share)
  shareUrl = computed(() => {
    const r = this.result();
    const tk = this.token();
    if (!tk) return '';
    return r?.shareUrl || `${location.origin}/share/${encodeURIComponent(tk)}`;
  });

  /**
   * What: the pre-filled WhatsApp message with the LINK only.
   * Example: "Here is my secure document: http://…/share/<token>
   *           Valid for 7 days
   *           I will send the password separately."
   * Why no password: link and password in one message means anyone who sees
   * that message (forwarded, WhatsApp Web left open on the shop PC, a chat
   * backup) has both, so the password protects nothing. The wa.me text is
   * also a URL, so it would sit in browser history and WhatsApp's logs.
   * "Valid for" is left out until we know the expiry (no wrong "10 min").
   */
  whatsappUrl = computed(() => {
    const lines = [`Here is my secure document: ${this.shareUrl()}`];
    const note = this.printNote();
    if (note) lines.push(printNoteSentence(note));
    const secs = this.timeRemaining();
    if (secs > 0) lines.push(`Valid for ${formatDurationText(secs)}`);
    lines.push('I will send the password separately.');
    return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  });

  /**
   * What: a second WhatsApp message that carries ONLY the password, for when
   * Priya cannot phone the shop. Sent on its own, so the link and the
   * password never travel in the same message. Empty when we no longer know
   * the password (after a reload); the button is hidden then.
   */
  /** The print note chosen on the upload page (only right after the upload). */
  printNote = computed<PrintNote | null>(() => this.result()?.printNote ?? null);
  // Short Print ID ("EF-7K2QXM") the shop's papers carry at the bottom, with
  // the copy number: lets Priya match a paper to this share
  printId = signal('');
  readonly noteText = printNoteText;

  whatsappPasswordUrl = computed(() => {
    const pw = this.password();
    if (!pw) return '';
    return `https://wa.me/?text=${encodeURIComponent(`Password: ${pw}`)}`;
  });

  ngOnInit(): void {
    const raw = this.route.snapshot.paramMap.get('token');
    // Not a real share token (typo or a crafted link): show the "ended" state
    // and never put it into an API URL.
    if (!isShareToken(raw)) {
      this.ended.set('GONE');
      return;
    }
    const tk = raw;
    this.token.set(tk);
    printIdFor(tk).then(id => this.printId.set(id)).catch(() => {});

    // Take the just-created share (with its one-time password). Only works
    // right after an upload of THIS token; afterwards it is cleared everywhere.
    this.result.set(takeLastShare(tk));
    const r = this.result();
    if (r?.expiresAt) this.expiresAtMs.set(new Date(r.expiresAt).getTime());

    // Local 1-second clock for the countdown box. When it reaches 0 and no
    // "deleted" event has arrived (missed while offline, or not sent), ask the
    // server once, a few seconds later; a 404 then shows the ended state.
    let finalCheck: ReturnType<typeof setTimeout> | null = null;
    const clock = setInterval(() => {
      this.now.set(Date.now());
      if (!finalCheck && !this.ended() && this.expiresAtMs() !== null && this.timeRemaining() === 0) {
        finalCheck = setTimeout(() => this.loadStatus(tk), 3000);
      }
    }, 1000);

    // Live owner events (server checks our JWT on connect)
    if (accessToken()) this.socketService.connectOwner();
    const offOpened = this.socketService.onFileOpened(e => {
      if (e.token !== tk) return;
      // "Opened · 1 view" appears the moment the print shop opens it
      this.status.update(s => (s ? { ...s, viewCount: e.viewCount, status: 'OPENED' } : s));
      if (!this.status()) this.loadStatus(tk);
    });
    const offEnded = this.socketService.onShareEnded(e => {
      if (e.token === tk) this.ended.set(e.reason);
    });
    // "Printed 1 of 2" the moment the shop presses Print
    const offPrinted = this.socketService.onFilePrinted(e => {
      if (e.token !== tk) return;
      this.printsLive.set({ count: e.printCount, limit: e.printLimit });
    });
    const offLocked = this.socketService.onShareLocked(e => {
      if (e.token !== tk) return;
      this.lockedLive.set(true);
      showToast('This link was locked after too many wrong passwords', 'error');
    });
    // Back online after a drop: events sent meanwhile are lost, so re-check
    const offReconnect = this.socketService.onOwnerReconnect(() => this.loadStatus(tk));

    // Fetch status (also gives the expiry after a reload)
    this.loadStatus(tk);

    this.destroyRef.onDestroy(() => {
      clearInterval(clock);
      if (finalCheck) clearTimeout(finalCheck);
      offOpened();
      offPrinted();
      offEnded();
      offLocked();
      offReconnect();
    });
  }

  /**
   * What: loads the share's status (views, expiry) from GET /share/:token/status.
   * After a reload this is also where the countdown gets its expiry time.
   * A 404 means the share already ended (expired or revoked) before we got here.
   */
  async loadStatus(token: string): Promise<void> {
    try {
      const s = await this.shareService.getShareStatus(token);
      this.status.set(s);
      // Always prefer the server's "seconds left": the upload response gives an
      // absolute time, which is wrong if the phone's clock is off.
      if (typeof s.remainingSeconds === 'number') {
        this.expiresAtMs.set(Date.now() + s.remainingSeconds * 1000);
      }
    } catch (err) {
      if ((err as { status?: number })?.status === 404 && !this.ended()) this.ended.set('GONE');
      // other errors: status is optional on this page
    }
  }

  /**
   * What: copies the password or link, flips that copy button to "Copied" for 2 s.
   */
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

  /**
   * What: "Delete now" — asks to confirm, then revokes the share on the server
   * (file deleted, link dead) and goes back to the dashboard.
   */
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
