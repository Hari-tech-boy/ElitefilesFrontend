import { Injectable, signal } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class SocketService {
  timeRemaining = signal<number>(0);
  fileExpired = signal<boolean>(false);

  private viewerSocket: Socket | null = null;
  private ownerSocket: Socket | null = null;
  private expiredCallbacks: (() => void)[] = [];

  connectViewer(token: string) {
    if (this.viewerSocket?.connected) return;

    this.viewerSocket = io(`${environment.socketUrl}/viewer`, {
      transports: ['websocket']
    });

    this.viewerSocket.on('connect', () => {
      this.viewerSocket!.emit('JOIN_VIEWER_ROOM', token);
    });

    this.viewerSocket.on('COUNTDOWN_TICK', (data: { secondsRemaining: number }) => {
      this.timeRemaining.set(data.secondsRemaining);
    });

    this.viewerSocket.on('COUNTDOWN_EXPIRED', () => {
      this.fileExpired.set(true);
      this.expiredCallbacks.forEach(cb => cb());
    });
  }

  connectOwner(userId: string | number, token: string) {
    if (this.ownerSocket?.connected) return;

    this.ownerSocket = io(`${environment.socketUrl}/shares`, {
      auth: { token },
      transports: ['websocket']
    });

    this.ownerSocket.on('connect', () => {
      this.ownerSocket!.emit('JOIN_OWNER_ROOM', userId.toString());
    });
  }

  onFileOpened(callback: (data: any) => void) {
    this.ownerSocket?.on('FILE_OPENED', callback);
    return () => this.ownerSocket?.off('FILE_OPENED', callback);
  }

  onFileDeleted(callback: (data: any) => void) {
    this.ownerSocket?.on('FILE_DELETED', callback);
    return () => this.ownerSocket?.off('FILE_DELETED', callback);
  }

  onCountdownExpired(callback: () => void) {
    this.expiredCallbacks.push(callback);
    return () => {
      this.expiredCallbacks = this.expiredCallbacks.filter(cb => cb !== callback);
    };
  }

  disconnectViewer() {
    this.viewerSocket?.disconnect();
    this.viewerSocket = null;
  }

  disconnectOwner() {
    this.ownerSocket?.disconnect();
    this.ownerSocket = null;
  }
}
