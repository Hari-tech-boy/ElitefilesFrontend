// ============================================================================
// EliteFiles | Socket Service — live events from the server
// ============================================================================
// Two connections:
//   /viewer  — print shop page (no login): countdown ticks + "file deleted"
//   /shares  — owner pages (login required): opened / deleted / revoked /
//              locked events
// ============================================================================
import { Injectable, Injector, inject, signal } from '@angular/core';
import type { Socket } from 'socket.io-client';
import { environment } from '../../../environments/environment';
import { accessToken } from '../../state/auth/auth.state';

// PRINTED = the print shop used every copy the owner allowed (print limit)
export type ShareEndReason = 'EXPIRED' | 'REVOKED' | 'PRINTED';

/** What: turns any reason the server sent into one we know (unknown = EXPIRED). */
export function toEndReason(reason: unknown): ShareEndReason {
  return reason === 'REVOKED' || reason === 'PRINTED' ? reason : 'EXPIRED';
}

export interface FileOpenedEvent { token: string; viewCount: number; openedAt: string; }
export interface ShareEndedEvent { token: string; reason: ShareEndReason; }
// A link was locked after too many wrong passwords (someone kept guessing)
/** One copy printed by the shop: "Printed 1 of 2" (copiesLeft 0 = the last one). */
export interface FilePrintedEvent { token: string; printCount: number; printLimit: number; copiesLeft: number; printedAt: string; }
export interface ShareLockedEvent { token: string; failedAttempts: number; lockedAt: string | null; }

/**
 * What: reads the userId out of the access token (the middle part of a JWT is
 * plain base64 JSON). Only used to know WHICH user the socket belongs to; the
 * server still verifies the token itself.
 * Why the token and not authUser(): the server puts the socket in the room of
 * the token's userId, so this is exactly the id that matters. (authUser() from
 * the login response has `id`, while the frontend User type says `userId`.)
 */
function userIdFromToken(token: string | null): number | null {
  if (!token) return null;
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '=')));
    return typeof payload.userId === 'number' ? payload.userId : null;
  } catch {
    return null;
  }
}

type OwnerEvent = 'FILE_OPENED' | 'FILE_PRINTED' | 'FILE_DELETED' | 'SHARE_REVOKED' | 'SHARE_LOCKED' | 'RECONNECTED';
const OWNER_SERVER_EVENTS: OwnerEvent[] = ['FILE_OPENED', 'FILE_PRINTED', 'FILE_DELETED', 'SHARE_REVOKED', 'SHARE_LOCKED'];
const MAX_AUTH_RETRIES = 3;

/**
 * What: loads the socket.io client only when a live page first needs it.
 * Why: it is ~45 kB and was part of every visitor's first download, even on
 * pages with no live updates (login, register, pricing). Loaded once, cached.
 */
let ioPromise: Promise<typeof import('socket.io-client').io> | null = null;
const loadIo = () => (ioPromise ??= import('socket.io-client').then(m => m.io));

@Injectable({ providedIn: 'root' })
export class SocketService {
  // Used lazily to reach AuthService (AuthService also uses this service, so
  // injecting it directly would be a circular dependency)
  private injector = inject(Injector);

  // ── Print shop (viewer) state ──────────────────────────────────────────────
  timeRemaining = signal<number>(0);
  fileExpired = signal<boolean>(false);
  // Why the file is gone: 'REVOKED' = the sender deleted it, 'EXPIRED' = timer
  endReason = signal<ShareEndReason | null>(null);

  private viewerSocket: Socket | null = null;
  private ownerSocket: Socket | null = null;
  private ownerUserId: number | string | null = null;
  private authRetries = 0;
  // Because the library loads asynchronously, a connect/disconnect can happen
  // while it is still downloading. Each connect gets a number; a later
  // disconnect (or a newer connect) bumps it, and the stale one gives up.
  private ownerGen = 0;
  private ownerPendingUid: number | null = null;
  private viewerGen = 0;
  private viewerPending = false;
  private expiredCallbacks: (() => void)[] = [];

  // Page handlers live HERE, not on the socket, so they survive when the
  // socket is rebuilt (new login, refused reconnect) and can be registered
  // before the socket exists.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private ownerHandlers = new Map<OwnerEvent, Set<(data: any) => void>>(
    // Built from OWNER_SERVER_EVENTS, so a new server event cannot be forgotten here
    ([...OWNER_SERVER_EVENTS, 'RECONNECTED'] as OwnerEvent[]).map(e => [e, new Set()])
  );

  /**
   * What: print shop page joins the countdown room for one share.
   * The server sends COUNTDOWN_TICK every second after the file is opened,
   * and COUNTDOWN_EXPIRED when the timer ends, the owner revokes it, or the
   * page (re)joins after the share already ended.
   */
  connectViewer(token: string) {
    if (this.viewerSocket || this.viewerPending) return;
    this.fileExpired.set(false);
    this.endReason.set(null);
    this.viewerPending = true;
    const gen = ++this.viewerGen;
    loadIo().then(io => {
      if (gen !== this.viewerGen) return; // page closed while loading
      this.viewerPending = false;
      this.openViewerSocket(io, token);
    });
  }

  private openViewerSocket(io: typeof import('socket.io-client').io, token: string) {
    // Some print-shop networks (cyber cafés, office proxies) block WebSockets.
    // So the viewer connects over HTTP long-polling first (works almost
    // everywhere) and then upgrades to WebSocket when the network allows it.
    // If the upgrade fails it simply stays on polling. Without this the shop
    // would never get the countdown or the "revoked/deleted" event, and a
    // revoked document would stay on the shop screen.
    // tryAllTransports: if the first transport cannot connect at all, try the
    // next one instead of retrying the same one forever (socket.io-client 4.8+).
    this.viewerSocket = io(`${environment.socketUrl}/viewer`, {
      transports: ['polling', 'websocket'],
      tryAllTransports: true
    });

    // Re-sent on every reconnect, so a shop that lost Wi-Fi learns the state
    this.viewerSocket.on('connect', () => {
      this.viewerSocket!.emit('JOIN_VIEWER_ROOM', token);
    });

    this.viewerSocket.on('COUNTDOWN_TICK', (data: { secondsRemaining: number }) => {
      this.timeRemaining.set(data.secondsRemaining);
    });

    this.viewerSocket.on('COUNTDOWN_EXPIRED', (data?: { reason?: ShareEndReason }) => {
      if (this.fileExpired()) return; // already handled (events can arrive twice)
      this.endReason.set(toEndReason(data?.reason));
      this.fileExpired.set(true);
      this.timeRemaining.set(0);
      this.expiredCallbacks.forEach(cb => cb());
    });
  }

  /**
   * What: owner pages (dashboard, share-success) connect to /shares.
   * - The server checks the JWT before accepting and puts the socket in the
   *   owner's own room. `auth` is a function, so every (re)connect sends the
   *   CURRENT access token.
   * - If a reconnect is refused because the 15-minute token expired (phone
   *   slept, Wi-Fi dropped, server restarted), we refresh the token once and
   *   try again (max 3 times). Socket.io does not retry this on its own.
   * - The socket belongs to one user. If someone else is logged in now, the
   *   old socket is closed and a new one is opened, so user B never sits in
   *   user A's room.
   * Arguments are ignored (kept so older callers still compile).
   */
  connectOwner(_userId?: string | number, _token?: string) {
    const uid = userIdFromToken(accessToken());
    if (uid === null) return; // not logged in
    if (this.ownerSocket && this.ownerUserId === uid && this.ownerSocket.active) return;
    if (this.ownerPendingUid === uid) return; // already loading for this user
    this.disconnectOwner(); // wrong user, or a dead socket
    const gen = ++this.ownerGen;
    this.ownerPendingUid = uid;
    loadIo().then(io => {
      if (gen !== this.ownerGen) return; // logged out / replaced while loading
      this.ownerPendingUid = null;
      this.openOwnerSocket(io, uid);
    });
  }

  private openOwnerSocket(io: typeof import('socket.io-client').io, uid: number) {
    const socket = io(`${environment.socketUrl}/shares`, {
      auth: (cb) => cb({ token: accessToken() ?? '' }),
      transports: ['websocket']
    });
    this.ownerSocket = socket;
    this.ownerUserId = uid;
    this.authRetries = 0;

    // Forward server events to whatever page handlers are registered now
    for (const ev of OWNER_SERVER_EVENTS) {
      socket.on(ev, (data: unknown) => this.ownerHandlers.get(ev)!.forEach(h => h(data)));
    }

    let connectedBefore = false;
    socket.on('connect', () => {
      this.authRetries = 0;
      // After a reconnect, pages re-check state they may have missed offline
      if (connectedBefore) this.ownerHandlers.get('RECONNECTED')!.forEach(h => h(undefined));
      connectedBefore = true;
    });

    socket.on('connect_error', (err: Error) => {
      if (err.message !== 'UNAUTHORIZED' || this.authRetries >= MAX_AUTH_RETRIES) return;
      this.authRetries++;
      import('./auth.service')
        .then(m => this.injector.get(m.AuthService).refreshToken())
        .then(() => { if (this.ownerSocket === socket) socket.connect(); })
        .catch(() => { /* refresh failed: the HTTP side will send the user to login */ });
    });
  }

  /** Register a handler; returns a function that removes it. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private addOwnerHandler(ev: OwnerEvent, handler: (data: any) => void): () => void {
    this.ownerHandlers.get(ev)!.add(handler);
    return () => { this.ownerHandlers.get(ev)!.delete(handler); };
  }

  onFileOpened(callback: (data: FileOpenedEvent) => void) {
    return this.addOwnerHandler('FILE_OPENED', callback);
  }

  /** What: runs each time the print shop prints one copy of an owner's share. */
  onFilePrinted(callback: (data: FilePrintedEvent) => void) {
    return this.addOwnerHandler('FILE_PRINTED', callback);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onFileDeleted(callback: (data: any) => void) {
    return this.addOwnerHandler('FILE_DELETED', callback);
  }

  /**
   * What: runs when one of the owner's links was just locked after too many
   * wrong passwords. Sent once per lock. The share stays alive (it still
   * expires on time); the owner can revoke it and share a fresh link.
   */
  onShareLocked(callback: (data: ShareLockedEvent) => void) {
    return this.addOwnerHandler('SHARE_LOCKED', callback);
  }

  /** Runs after the owner socket reconnects (not on the first connect). */
  onOwnerReconnect(callback: () => void) {
    return this.addOwnerHandler('RECONNECTED', callback);
  }

  /**
   * What: one callback for "this share is over", whether it expired, the
   * shop printed every copy, or the owner revoked it (FILE_DELETED carries the reason; SHARE_REVOKED is sent
   * by the revoke endpoint too). The callback may run twice for a revoke.
   */
  onShareEnded(callback: (data: ShareEndedEvent) => void) {
    const offDeleted = this.addOwnerHandler('FILE_DELETED', (d: { token: string; reason?: ShareEndReason }) =>
      callback({ token: d.token, reason: toEndReason(d.reason) }));
    const offRevoked = this.addOwnerHandler('SHARE_REVOKED', (d: { token: string }) =>
      callback({ token: d.token, reason: 'REVOKED' }));
    return () => { offDeleted(); offRevoked(); };
  }

  onCountdownExpired(callback: () => void) {
    this.expiredCallbacks.push(callback);
    return () => {
      this.expiredCallbacks = this.expiredCallbacks.filter(cb => cb !== callback);
    };
  }

  disconnectViewer() {
    this.viewerGen++;
    this.viewerPending = false;
    this.viewerSocket?.disconnect();
    this.viewerSocket = null;
  }

  /** Closes the owner connection (page handlers stay registered). */
  disconnectOwner() {
    this.ownerGen++;
    this.ownerPendingUid = null;
    this.ownerSocket?.disconnect();
    this.ownerSocket = null;
    this.ownerUserId = null;
  }
}
