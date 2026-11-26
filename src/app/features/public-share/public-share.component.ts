import {
  Component, OnInit, signal,
  inject, DestroyRef, computed
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { environment } from '../../../environments/environment';
import { SocketService } from '../../core/services/socket.service';
import { formatClock } from '../../shared/utils/format-duration';

/**
 * What: loads pdf.js only when the print-shop page needs it (it is ~300 kB,
 * so it is not part of the app's first download any more).
 * The worker file is served by this app itself (copied from pdfjs-dist by
 * angular.json), not from a CDN, so the version always matches and the shop's
 * browser never contacts a third-party site. Loaded once, then cached.
 */
let pdfJsPromise: Promise<typeof import('pdfjs-dist')> | null = null;
function loadPdfJs() {
  pdfJsPromise ??= import('pdfjs-dist').then(lib => {
    lib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    return lib;
  });
  return pdfJsPromise;
}

type ViewState =
  | 'PASSWORD_ENTRY'
  | 'LOADING'
  | 'VIEWER'
  | 'WRONG_PASSWORD'
  | 'EXPIRED'
  | 'NOT_FOUND';

@Component({
  selector: 'app-public-share',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <!-- Countdown bar — always visible when in VIEWER state -->
    @if (viewState() === 'VIEWER') {
      <div class="countdown-bar" [class.urgent]="isUrgent()">
        <span class="timer-icon">⏱</span>
        <span class="timer-text">
          This file auto-deletes in
          <strong>{{ formatTime(socketService.timeRemaining()) }}</strong>
        </span>
      </div>
    }

    <!-- PASSWORD ENTRY STATE -->
    @if (viewState() === 'PASSWORD_ENTRY' || viewState() === 'WRONG_PASSWORD') {
      <div class="password-screen">
        <div class="logo">🛡️ EliteFiles</div>
        <div class="card">
          <h2>Secure Document</h2>
          <p class="subtitle">Enter the password to view this document</p>

          @if (viewState() === 'WRONG_PASSWORD') {
            <div class="error-banner">
              ❌ Wrong password. Please try again.
            </div>
          }

          <input
            type="password"
            [(ngModel)]="enteredPassword"
            placeholder="Enter password"
            class="password-input"
            (keyup.enter)="verifyAndLoad()"
          />

          <button
            class="btn-primary"
            (click)="verifyAndLoad()"
            [disabled]="isLoading()">
            @if (isLoading()) {
              <span>Loading...</span>
            } @else {
              <span>🔓 View Document</span>
            }
          </button>

          <p class="hint">
            This document will be permanently deleted when the timer expires.
          </p>
        </div>
      </div>
    }

    <!-- LOADING STATE -->
    @if (viewState() === 'LOADING') {
      <div class="loading-screen">
        <div class="spinner"></div>
        <p>Loading secure document...</p>
      </div>
    }

    <!-- PDF VIEWER STATE -->
    @if (viewState() === 'VIEWER') {
      <div class="viewer-container">
        <!-- Toolbar -->
        <div class="viewer-toolbar">
          <span class="filename">{{ filename() }}</span>
          <button class="btn-print" (click)="printDoc()">
            🖨️ Print
          </button>
        </div>

        <!-- PDF Pages rendered here -->
        @defer (on immediate) {
          <div class="pdf-scroll-area" (contextmenu)="$event.preventDefault()">
            @for (page of pdfPages(); track page) {
              <canvas
                [id]="'pdf-page-' + page"
                class="pdf-page-canvas">
              </canvas>
            }
          </div>
        }
      </div>
    }

    <!-- EXPIRED STATE -->
    @if (viewState() === 'EXPIRED') {
      <div class="expired-screen">
        <div class="expired-icon">🗑️</div>
        @if (socketService.endReason() === 'REVOKED') {
          <h2>The sender has deleted this file</h2>
          <p>The owner removed this document before the timer ended. It can no longer be accessed.</p>
        } @else {
          <h2>File Permanently Deleted</h2>
          <p>This document has been securely deleted and can no longer be accessed.</p>
        }
        <p class="brand">Protected by EliteFiles 🛡️</p>
      </div>
    }

    <!-- NOT FOUND STATE -->
    @if (viewState() === 'NOT_FOUND') {
      <div class="expired-screen">
        <div class="expired-icon">❌</div>
        <h2>Link Not Valid</h2>
        <p>This link has expired, been revoked, or does not exist.</p>
      </div>
    }
  `,
  styles: [`
    :host {
      display: block;
      min-height: 100vh;
      background: #0F2942;
      color: white;
    }
    .countdown-bar {
      position: sticky;
      top: 0;
      z-index: 100;
      background: #1A3A5C;
      border-bottom: 2px solid #A32D2D;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 14px;
      color: #C5DFFE;
    }
    .countdown-bar.urgent {
      background: #3B0F0F;
      border-color: #FF4444;
      animation: pulse 1s infinite;
    }
    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.8; }
    }
    .countdown-bar strong { color: #FF6B6B; font-size: 16px; }
    .password-screen {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 20px;
    }
    .logo {
      font-size: 28px;
      font-weight: 600;
      margin-bottom: 24px;
    }
    .card {
      background: #1A3A5C;
      border-radius: 16px;
      padding: 32px;
      width: 100%;
      max-width: 400px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    h2 { margin: 0; font-size: 20px; }
    .subtitle { margin: 0; color: #7EB0E8; font-size: 14px; }
    .error-banner {
      background: #3B0F0F;
      border: 1px solid #A32D2D;
      border-radius: 8px;
      padding: 10px 14px;
      font-size: 13px;
      color: #FF6B6B;
    }
    .password-input {
      width: 100%;
      padding: 12px 16px;
      border-radius: 8px;
      border: 1px solid rgba(255,255,255,0.2);
      background: rgba(255,255,255,0.05);
      color: white;
      font-size: 15px;
      outline: none;
    }
    .password-input:focus {
      border-color: #378ADD;
    }
    .btn-primary {
      width: 100%;
      padding: 12px;
      background: #378ADD;
      color: white;
      border: none;
      border-radius: 8px;
      font-size: 15px;
      font-weight: 500;
      cursor: pointer;
    }
    .btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
    .hint { margin: 0; font-size: 12px; color: #7EB0E8; text-align: center; }
    .loading-screen {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      gap: 16px;
      color: #7EB0E8;
    }
    .spinner {
      width: 40px; height: 40px;
      border: 3px solid rgba(255,255,255,0.1);
      border-top-color: #378ADD;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .viewer-container { display: flex; flex-direction: column; min-height: 100vh; }
    .viewer-toolbar {
      position: sticky;
      top: 0;
      background: #1A3A5C;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      z-index: 50;
      margin-top: 48px;
    }
    .filename { font-size: 14px; color: #C5DFFE; }
    .btn-print {
      background: #1D9E75;
      color: white;
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      cursor: pointer;
      font-size: 13px;
    }
    .pdf-scroll-area {
      flex: 1;
      overflow-y: auto;
      background: #525659;
      padding: 20px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    .pdf-page-canvas {
      width: 100%;
      max-width: 800px;
      display: block;
      box-shadow: 0 4px 16px rgba(0,0,0,0.5);
      user-select: none;
      -webkit-user-select: none;
    }
    .expired-screen {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      text-align: center;
      padding: 40px 20px;
      gap: 12px;
    }
    .expired-icon { font-size: 64px; }
    .brand { color: #7EB0E8; font-size: 14px; }

    @media print {
      .countdown-bar,
      .viewer-toolbar { display: none !important; }
      .pdf-scroll-area { background: white; padding: 0; }
    }
  `]
})
export class PublicShareComponent implements OnInit {
  private route = inject(ActivatedRoute);
  socketService = inject(SocketService);
  private destroyRef = inject(DestroyRef);

  token = '';
  enteredPassword = '';
  // The exact (trimmed) password the server accepted; pdf.js decrypts with it
  private openedWith = '';
  filename = signal<string>('Document');
  viewState = signal<ViewState>('PASSWORD_ENTRY');
  isLoading = signal(false);
  pdfPages = signal<number[]>([]);
  isUrgent = computed(() => this.socketService.timeRemaining() < 60);

  private pdfArrayBuffer: ArrayBuffer | null = null;

  ngOnInit() {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';

    // Start downloading the PDF reader now, while Ravi types the password,
    // so the document appears faster after he presses View.
    loadPdfJs().catch(() => {});

    // Listen for countdown expired via WebSocket
    const cleanup = this.socketService.onCountdownExpired(() => {
      this.viewState.set('EXPIRED');
    });

    this.destroyRef.onDestroy(() => {
      cleanup();
      this.socketService.disconnectViewer();
    });
  }

  async verifyAndLoad() {
    // Same trimmed password for the server check AND for pdf.js decryption.
    // (WhatsApp copy-paste often adds a space; the server trims too.)
    const password = this.enteredPassword.trim();
    if (!password) return;
    this.openedWith = password;

    this.isLoading.set(true);
    this.viewState.set('LOADING');

    try {
      const response = await fetch(
        `${environment.apiUrl}/share/${this.token}/open`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password })
        }
      );

      if (response.status === 401) {
        this.viewState.set('WRONG_PASSWORD');
        this.isLoading.set(false);
        return;
      }
      if (response.status === 410) {
        this.viewState.set('EXPIRED');
        this.isLoading.set(false);
        return;
      }
      if (response.status === 404) {
        this.viewState.set('NOT_FOUND');
        this.isLoading.set(false);
        return;
      }
      if (!response.ok) {
        this.viewState.set('NOT_FOUND');
        this.isLoading.set(false);
        return;
      }

      // Get filename from response header if available
      const disposition = response.headers.get('X-Filename');
      if (disposition) this.filename.set(disposition);

      // Convert to ArrayBuffer
      this.pdfArrayBuffer = await response.arrayBuffer();

      // Connect WebSocket for countdown
      this.socketService.connectViewer(this.token);

      // Show viewer
      this.viewState.set('VIEWER');
      this.isLoading.set(false);

      // Render PDF after state change
      setTimeout(() => this.renderPDF(), 150);

    } catch (err) {
      console.error('Error loading share:', err);
      this.viewState.set('NOT_FOUND');
      this.isLoading.set(false);
    }
  }

  async renderPDF() {
    if (!this.pdfArrayBuffer) return;

    try {
      const pdfjsLib = await loadPdfJs();

      const loadingTask = pdfjsLib.getDocument({
        data: this.pdfArrayBuffer,
        password: this.openedWith
      });

      const pdf = await loadingTask.promise;
      const numPages = pdf.numPages;

      this.pdfPages.set(Array.from({ length: numPages }, (_, i) => i + 1));

      // Render each page after canvases are in DOM
      setTimeout(async () => {
        for (let i = 1; i <= numPages; i++) {
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: 1.5 });
          const canvas = document.getElementById(
            'pdf-page-' + i
          ) as HTMLCanvasElement;
          if (!canvas) continue;
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({
            canvasContext: canvas.getContext('2d')!,
            viewport
          }).promise;
        }
      }, 200);

    } catch (err) {
      console.error('PDF.js render error:', err);
    }
  }

  printDoc() {
    window.print();
  }

  formatTime(seconds: number): string {
    // Handles long PRO shares too: "1d 02:03:04"
    return formatClock(seconds);
  }
}
