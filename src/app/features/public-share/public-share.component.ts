import {
  Component, OnInit, signal, ElementRef,
  inject, DestroyRef, computed, effect, untracked
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { SocketService, ShareEndReason } from '../../core/services/socket.service';
import { isShareToken, shareApiUrl } from '../../core/services/share.service';
import { formatClock } from '../../shared/utils/format-duration';
import { Shield3dComponent } from '../../shared/components/shield-3d/shield-3d.component';
import { CountdownRingComponent } from '../../shared/components/countdown-ring/countdown-ring.component';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { loadPdfJs, SAFE_PDF_OPTIONS } from '../../shared/utils/pdfjs-loader';
import { PrintNote, printNoteText, readPrintNote } from '../../shared/utils/print-note';
import { FooterCanvas, printFooterText, printIdFor, stampPrintFooter } from '../../shared/utils/print-footer';
import { openPrintWindow } from '../../shared/utils/print-window';

// pdf.js is loaded on demand by the shared loader (shared/utils/pdfjs-loader.ts)

/**
 * What: reads `attemptsLeft` from the server's 401 body ({ attemptsLeft: 3 }).
 * Why so careful: the body is optional (older server, lockout not set up), so
 * anything that is not a small whole number means "unknown" (null).
 */
async function readAttemptsLeft(response: Response): Promise<number | null> {
  try {
    const body = await response.json();
    const n = body?.attemptsLeft;
    return Number.isInteger(n) && n >= 0 && n <= 100 ? n : null;
  } catch {
    return null;
  }
}

/**
 * What: reads a small whole number from a response header (X-Print-Limit /
 * X-Print-Count), or null when it is missing (older server) or not sensible.
 */
function readCountHeader(response: Response, name: string): number | null {
  const raw = response.headers.get(name);
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 100 ? n : null;
}

/** What: "1 copy" / "3 copies". */
function copiesLabel(n: number): string {
  return n === 1 ? '1 copy' : `${n} copies`;
}

type ViewState =
  | 'PASSWORD_ENTRY'
  | 'LOADING'
  | 'VIEWER'
  | 'WRONG_PASSWORD'
  | 'TOO_MANY_TRIES'   // 429: in-memory limit hit, wait and try again
  | 'LOCKED'           // 423: too many wrong passwords, link locked for good
  | 'EXPIRED'
  | 'NOT_FOUND';

/*
 * PRINT-SHOP PAGE (/share/:token) — no app header, no login.
 * Ravi (print shop) opens the link, types the password, sees the pages as
 * white "paper" sheets, prints, and the file deletes itself when the ring
 * reaches zero. Security rules kept: no download button, right-click blocked
 * on the pages, trimmed password used for both server check and pdf.js.
 */
/** One page prepared for printing (object URL of a print-resolution image). */
/** One page ready for paper: always portrait (landscape pages are drawn turned). */
interface PrintImage { url: string; widthMm: number }

/** Print resolution: 300 dpi, lowered for huge pages to stay within ~25 MP. */
const PRINT_DPI = 300;
const PRINT_MAX_PIXELS = 25_000_000;

/**
 * A phone's print screen that may still be open (print() came back at once)
 * gets this long before the print images are freed, unless the page sees the
 * screen close first. (The document itself stays on screen while the share lasts.)
 */
const PRINT_OPEN_MAX_MS = 120_000;
/**
 * Once the share has ended, a copy still waiting for its print window keeps
 * the decrypted pages at most this long; then the page is wiped.
 */
const PRINT_END_GRACE_MS = 60_000;

/** A counted copy still waiting for its print window (see printWait). */
type PrintWait = 'none' | 'open' | 'not-opened';

@Component({
  selector: 'app-public-share',
  standalone: true,
  imports: [FormsModule, Shield3dComponent, CountdownRingComponent, ButtonComponent],
  template: `
    <!-- ── PASSWORD ENTRY (also shown again after a wrong password) ── -->
    @if (viewState() === 'PASSWORD_ENTRY' || viewState() === 'WRONG_PASSWORD' || viewState() === 'TOO_MANY_TRIES') {
      <section class="screen">
        <div class="hero rise">
          <app-shield-3d [size]="120" state="idle" />
        </div>

        <section class="card gate rise" style="--i: 1"
                 [class.gate--shake]="viewState() === 'WRONG_PASSWORD'"
                 aria-labelledby="gate-title">
          <h1 id="gate-title" class="gate__title">Secure document</h1>
          <p class="gate__text">Enter the password the sender gave you</p>

          @if (viewState() === 'WRONG_PASSWORD') {
            <div class="form-error-banner" role="alert">
              Wrong password. Check it with the sender and try again.
              @if (attemptsLeft() !== null) {
                <strong class="tries-left">
                  {{ attemptsLeft() }} {{ attemptsLeft() === 1 ? 'try' : 'tries' }} left before this link locks.
                </strong>
              }
            </div>
          }
          @if (viewState() === 'TOO_MANY_TRIES') {
            <div class="form-error-banner" role="alert">
              Too many tries. Please wait 15 minutes, then try again.
            </div>
          }

          <form (ngSubmit)="verifyAndLoad()" class="gate__form">
            <div class="form-group">
              <label class="form-label" for="share-password">Password</label>
              <div class="pw">
                <input
                  id="share-password"
                  name="password"
                  class="form-input pw__input"
                  [class.form-input--error]="viewState() === 'WRONG_PASSWORD'"
                  [type]="showPassword() ? 'text' : 'password'"
                  [(ngModel)]="enteredPassword"
                  placeholder="e.g. Kp7#mQ2x"
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck="false"
                  [attr.aria-invalid]="viewState() === 'WRONG_PASSWORD'"
                />
                <button type="button" class="pw__toggle"
                        (click)="togglePassword()"
                        [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
                        [class.is-on]="showPassword()">
                  @if (showPassword()) {
                    <!-- eye with slash = hide -->
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.6 6.6C4.4 8 2.8 10.2 2 12c1 2.5 5 7 10 7 1.7 0 3.2-.5 4.6-1.3"/></svg>
                  } @else {
                    <!-- open eye = show -->
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
                  }
                </button>
              </div>
            </div>

            <app-button type="submit" variant="primary"
                        [loading]="isLoading()"
                        [disabled]="isLoading()">
              View document
            </app-button>
          </form>
        </section>

        <!-- Trust row: what this page promises, in three words -->
        <ul class="trust rise" style="--i: 2" aria-label="How this file is protected">
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>
            Encrypted
          </li>
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
            View-only
          </li>
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/></svg>
            Auto-deletes
          </li>
        </ul>
      </section>
    }

    <!-- ── LOADING: shield closes its lock while we fetch + decrypt ── -->
    @if (viewState() === 'LOADING') {
      <section class="screen">
        <app-shield-3d [size]="120" state="locking" />
        <p class="status-text" role="status" aria-live="polite">Decrypting securely…</p>
      </section>
    }

    <!-- ── PDF VIEWER ── -->
    @if (viewState() === 'VIEWER') {
      <div class="viewer">
        <!-- Sticky glass bar: file name, time left, Print -->
        <header class="topbar" [class.topbar--urgent]="showUrgent()">
          <div class="topbar__info">
            <span class="topbar__name" [title]="filename()">{{ filename() }}</span>
            <span class="topbar__sub" aria-live="polite">
              @if (showUrgent()) {
                Less than a minute left. Print now.
              } @else {
                View only · deletes automatically
              }
            </span>
          </div>

          @if (totalSeen() > 0) {
            <app-countdown-ring [seconds]="socketService.timeRemaining()"
                                [total]="totalSeen()" [size]="52" caption="" />
          } @else {
            <span class="ring-wait skeleton" aria-hidden="true"></span>
          }

          <!-- Each press = one copy, counted by the server BEFORE the print
               window opens; disabled when no copies are left. While a counted
               copy's window did not open it re-opens that window (no count). -->
          <button type="button" class="print-btn" (click)="onPrintButton()"
                  [disabled]="preparingPrint() || pdfPages().length === 0 || (copiesLeft() === 0 && printWait() !== 'not-opened')"
                  [attr.aria-label]="printButtonAria()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/></svg>
            <span>{{ printButtonText() }}</span>
          </button>
        </header>

        <!-- Note and "did not open" box stick under the bar together, so the
             Open print window button is in view wherever the shop has scrolled -->
        <div class="print-sticky">
          <!-- The owner's print note ("Print 2 copies · Colour", read from
               inside the encrypted file; never printed on the paper) and the
               copy rules of the print limit (copies counted by the server) -->
          @if (printNote() || printLimit() !== null) {
            <div class="print-note" role="note">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/></svg>
              <div>
                <strong>{{ noteHeadline() }}</strong>
                @if (printLimit() !== null) {
                  <span>Press Print once for each copy. Keep <b>Copies at 1</b>, paper A4, scale 100%{{ printNote()?.colour === false ? ', black & white' : printNote()?.colour ? ', colour' : '' }}.</span>
                  <span>{{ printCount() }} of {{ printLimit() }} printed. A press counts even if you cancel the print window.</span>
                } @else if (printNote(); as n) {
                  <span>Set {{ n.copies === 1 ? '1 copy' : n.copies + ' copies' }} and {{ n.colour ? 'colour' : 'black & white' }} in the print window.</span>
                }
                @if (printId()) {
                  <span>Each paper gets a small line at the bottom with Print ID <b>{{ printId() }}</b> and its copy number.</span>
                }
              </div>
            </div>
          }
          <!-- The browser ignored print() (some phones, in-app browsers, or a
               second print too soon): the copy is counted, so it can only be
               opened again here, never counted again -->
          @if (printWait() === 'not-opened') {
            <div class="print-retry" role="alert">
              <p>{{ printWaitText() }}</p>
              <button type="button" class="print-btn" (click)="retryPrintWindow()">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/></svg>
                <span>Open print window</span>
              </button>
            </div>
          }
        </div>
        @if (printMsg()) {
          <p class="print-msg" role="alert">{{ printMsg() }}</p>
        }
        <!-- What the paper shows if someone prints with the browser menu
             instead of the Print button (Ctrl+P itself is blocked) -->
        <p class="print-blocked">Please use the Print button on the EliteFiles page.</p>

        <!-- PDF pages rendered here (right-click blocked, no download) -->
        @defer (on immediate) {
          <div class="pdf-scroll-area" (contextmenu)="$event.preventDefault()">
            @if (pdfPages().length === 0) {
              <div class="paper paper--wait skeleton" aria-hidden="true"></div>
            }
            @for (page of pdfPages(); track page) {
              <figure class="paper rise" [style.--i]="page < 4 ? page - 1 : 3"
                      [style.--page-w]="pageWidthMm(page)"
                      [class.paper--landscape]="isLandscape(page)">
                <canvas
                  [id]="'pdf-page-' + page"
                  class="pdf-page-canvas"
                  [attr.aria-label]="'Page ' + page + ' of ' + pdfPages().length">
                </canvas>
              </figure>
              @if (pdfPages().length > 1) {
                <p class="page-no">Page {{ page }} of {{ pdfPages().length }}</p>
              }
            }
          </div>
        }

        <!-- Print-only copies of the pages at print resolution (made when the
             Print button is pressed, freed when the print dialog closes) -->
        @if (printImages().length) {
          <div class="print-pages" aria-hidden="true">
            @for (img of printImages(); track img.url) {
              <img [src]="img.url" alt="" [style.width.mm]="img.widthMm" />
            }
          </div>
        }
      </div>
    }

    <!-- ── EXPIRED / REVOKED ── -->
    @if (viewState() === 'EXPIRED') {
      <section class="screen end">
        <div class="pop"><app-shield-3d [size]="120" state="ended" /></div>
        <div class="end__text rise" style="--i: 1" role="status">
          @if (endReason() === 'REVOKED') {
            <h1>The sender has deleted this file</h1>
            <p>The owner removed this document before the timer ended. It can no longer be accessed.</p>
          } @else if (endReason() === 'PRINTED' && copyNotPrinted()) {
            <h1>All copies counted</h1>
            <p>Every copy the sender allowed has been counted, so the document was deleted. The sender has been told.</p>
          } @else if (endReason() === 'PRINTED') {
            <h1>All copies printed</h1>
            <p>Every copy the sender allowed has been printed, so the document was deleted. The sender has been told.</p>
          } @else {
            <h1>File Permanently Deleted</h1>
            <p>This document has been securely deleted and can no longer be accessed.</p>
          }
          @if (copyNotPrinted()) {
            <p class="end__lost">Copy {{ copyNotPrinted() }} was counted, but the print window did not open on this computer.
               If that paper did not come out, ask the sender for a new link.</p>
          }
        </div>
      </section>
    }

    <!-- ── LOCKED: too many wrong passwords (file still exists, nobody can open it) ── -->
    @if (viewState() === 'LOCKED') {
      <section class="screen end">
        <div class="pop"><app-shield-3d [size]="120" state="ended" /></div>
        <div class="end__text rise" style="--i: 1" role="alert">
          <h1>This link is locked</h1>
          <p>Too many wrong passwords were typed, so we locked this link to protect the document.
             The sender has been told. Ask them to send you a new link.</p>
        </div>
      </section>
    }

    <!-- ── NOT FOUND ── -->
    @if (viewState() === 'NOT_FOUND') {
      <section class="screen end">
        <div class="pop"><app-shield-3d [size]="120" state="ended" /></div>
        <div class="end__text rise" style="--i: 1" role="status">
          <h1>Link Not Valid</h1>
          <p>This link has expired, been revoked, or does not exist.</p>
        </div>
      </section>
    }

    <footer class="site-footer">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5l8-3z"/></svg>
      Protected by EliteFiles
    </footer>
  `,
  host: { '(window:keydown)': 'blockPrintKey($event)' },
  styles: [`
    /* Page shell: full height column, footer pinned at the bottom */
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
      min-height: 100dvh;
      color: var(--color-text-primary);
    }
    svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

    /* Centred column used by password, loading and end states */
    .screen {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 20px;
      padding: 32px 16px 16px;
      text-align: center;
    }
    .hero { margin-bottom: -4px; }

    /* Password card */
    .gate { width: 100%; max-width: 400px; text-align: left; }
    .gate--shake { animation: shake 0.45s var(--ease-out); }
    .gate__title { font-size: 1.35rem; font-weight: 800; letter-spacing: -0.02em; text-align: center; }
    .gate__text { margin: 4px 0 18px; color: var(--color-text-secondary); font-size: 0.95rem; text-align: center; }
    .gate .form-error-banner { margin-bottom: 16px; }
    .tries-left { display: block; margin-top: 4px; }
    .gate__form .form-group { margin-bottom: 18px; }

    /* Password input with the eye button inside it */
    .pw { position: relative; }
    .pw__input { padding-right: 52px; letter-spacing: 0.02em; }
    .pw__toggle {
      position: absolute;
      top: 50%;
      right: 2px;
      transform: translateY(-50%);
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border-radius: var(--radius-md);
      color: var(--color-text-secondary);
      transition: color var(--transition-fast), background var(--transition-fast);
    }
    .pw__toggle:hover { color: var(--color-text-primary); background: rgb(var(--fg-rgb) / 0.07); }
    .pw__toggle svg { width: 20px; height: 20px; }

    /* Trust row */
    .trust {
      list-style: none;
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px 16px;
      font-size: 0.8rem;
      color: var(--color-text-secondary);
    }
    .trust li { display: inline-flex; align-items: center; gap: 6px; }
    .trust svg { width: 15px; height: 15px; color: var(--color-success-bright); }

    .status-text { color: var(--color-text-secondary); font-weight: 600; animation: pulse 1.6s ease-in-out infinite; }

    /* Expired / not found */
    .end__text { max-width: 420px; }
    .end__text h1 { font-size: 1.35rem; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 8px; }
    .end__text p { color: var(--color-text-secondary); font-size: 0.95rem; }
    .end__text .end__lost { margin-top: 12px; color: var(--color-warning); font-size: 0.9rem; }

    /* ── Viewer ── */
    .viewer { flex: 1; display: flex; flex-direction: column; }

    .topbar {
      position: sticky;
      top: 0;
      z-index: 50;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 16px;
      background: rgb(var(--deep-rgb) / 0.86);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--color-border);
      transition: border-color var(--transition-base), background var(--transition-base);
    }
    .topbar--urgent { border-bottom-color: var(--color-danger-bright); background: rgb(var(--danger-deep-rgb) / 0.9); }
    .topbar__info { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.3; }
    .topbar__name {
      font-weight: 700;
      font-size: 0.95rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .topbar__sub { font-size: 0.75rem; color: var(--color-text-muted); }
    .topbar--urgent .topbar__sub { color: var(--color-danger-soft); font-weight: 600; }
    .ring-wait { width: 52px; height: 52px; border-radius: 50%; flex-shrink: 0; }

    .print-btn {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      padding: 0 16px;
      border-radius: var(--radius-md);
      background: var(--grad-success);
      color: var(--color-on-success);
      font-weight: 700;
      font-size: 0.95rem;
      box-shadow: var(--shadow-glow-success), var(--inner-highlight);
      transition: transform var(--transition-fast), filter var(--transition-fast);
    }
    .print-btn:hover { filter: brightness(1.08); }
    .print-btn:active { transform: scale(0.96); }
    .print-btn svg { width: 18px; height: 18px; }

    .pdf-scroll-area {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 20px 12px 8px;
      user-select: none;
      -webkit-user-select: none;
    }

    /* Each page sits on a white sheet of "paper" */
    .paper {
      width: 100%;
      max-width: 900px;
      background: var(--color-paper);
      border-radius: 4px;
      box-shadow: 0 6px 22px rgb(var(--shadow-rgb) / 0.35);
      overflow: hidden;
    }
    .paper--wait { aspect-ratio: 1 / 1.414; max-width: 600px; background: rgb(var(--fg-rgb) / 0.06); }
    .pdf-page-canvas {
      display: block;
      width: 100%;
      height: auto;
      user-select: none;
      -webkit-user-select: none;
    }
    .page-no { font-size: 0.75rem; color: var(--color-text-muted); margin-bottom: 12px; }

    .site-footer {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 20px 16px calc(20px + var(--safe-bottom));
      font-size: 0.8rem;
      color: var(--color-text-muted);
    }
    .site-footer svg { width: 14px; height: 14px; }

    @media (min-width: 768px) {
      .screen { gap: 24px; }
      .topbar { padding: 12px 24px; gap: 16px; }
      .pdf-scroll-area { padding: 32px 24px 8px; gap: 10px; }
    }

    .print-pages { display: none; }

    /* Printing: only the pages, on plain white paper, at their REAL size.
       margin: 0 stops the browser shrinking the page into its own margins
       (an Aadhaar card must print at exactly 85.6 x 54 mm). Our PDFs carry
       their own white margins (10 mm for photos), so nothing is cut off. */
    /* A4 paper (India's standard): without this, a printer set to US Letter
       would cut off the bottom 18 mm of every A4 page */
    /* Every sheet is portrait: landscape pages arrive already turned (see
       printDoc). A second, landscape @page made Chrome add an empty sheet
       before a landscape page and shrink the other pages (fixed 8 Dec). */
    @page { size: A4 portrait; margin: 0; }
    .print-sticky { position: sticky; top: 72px; z-index: 40; }
    .print-note {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 12px auto 0;
      width: min(100% - 24px, 760px);
      padding: 12px 16px;
      border-radius: var(--radius-md);
      border: 1px solid rgb(var(--success-rgb) / 0.45);
      /* tint on a solid surface: the box is sticky and slides over the white page */
      background: linear-gradient(rgb(var(--success-rgb) / 0.14), rgb(var(--success-rgb) / 0.14)), var(--color-surface);
      color: var(--color-text-primary);
    }
    .print-note svg { width: 28px; height: 28px; flex: none; fill: none; stroke: var(--color-success-bright); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .print-note div { display: flex; flex-direction: column; gap: 2px; }
    .print-note strong { font-size: 1.15rem; font-weight: 800; }
    .print-note span { font-size: 0.8rem; color: var(--color-text-secondary); }
    .print-note b { color: var(--color-text-primary); }
    .print-msg {
      margin: 8px auto 0;
      width: min(100% - 24px, 760px);
      padding: 10px 14px;
      border-radius: var(--radius-md);
      border: 1px solid rgb(var(--danger-rgb) / 0.45);
      background: rgb(var(--danger-rgb) / 0.14);
      font-size: 0.85rem;
    }
    /* "The print window did not open" box with its Open print window button */
    .print-retry {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px 16px;
      margin: 8px auto 0;
      width: min(100% - 24px, 760px);
      padding: 12px 14px;
      border-radius: var(--radius-md);
      border: 1px solid rgb(var(--pro-rgb) / 0.5);
      background: linear-gradient(rgb(var(--pro-rgb) / 0.14), rgb(var(--pro-rgb) / 0.14)), var(--color-surface);
      color: var(--color-text-primary);
      font-size: 0.85rem;
    }
    .print-retry p { flex: 1 1 260px; }
    .print-blocked { display: none; }

    @media print {
      .topbar,
      .print-sticky,
      .print-note,
      .print-retry,
      .print-msg,
      .site-footer,
      .page-no { display: none !important; }
      :host { min-height: 0; background: var(--color-paper); }
      .pdf-scroll-area { background: var(--color-paper); padding: 0; gap: 0; }
      /* Only the Print button prints the document (it counts the copy).
         The browser menu's Print gets a page with a short note instead. */
      .pdf-scroll-area { display: none !important; }
      :host(:not(.has-print-pages)) .print-blocked {
        display: block; padding: 20mm; font-size: 14pt; color: rgb(var(--paper-ink-rgb));
      }
      .print-pages { display: block; }
      .print-pages img { display: block; max-width: 100%; height: auto; margin: 0; }
      /* New sheet BEFORE every page except the first. (break-after on every
         page also broke after the LAST one: one empty sheet per print.) */
      .print-pages img + img { break-before: page; }
    }
  `]
})
export class PublicShareComponent implements OnInit {
  private route = inject(ActivatedRoute);
  socketService = inject(SocketService);
  private destroyRef = inject(DestroyRef);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  token = '';
  enteredPassword = '';
  // The exact (trimmed) password the server accepted; pdf.js decrypts with it
  private openedWith = '';
  filename = signal<string>('Document');
  viewState = signal<ViewState>('PASSWORD_ENTRY');
  isLoading = signal(false);
  // Wrong passwords left before the link locks (from the server's 401), or
  // null when the server did not say (older server, or lockout not set up)
  attemptsLeft = signal<number | null>(null);
  pdfPages = signal<number[]>([]);
  // The owner's "Print 2 copies · Colour" note (null for older files)
  printNote = signal<PrintNote | null>(null);
  readonly noteText = printNoteText;
  // Each page's physical size in mm (from the PDF, 1 pt = 1/72 inch)
  private pageSizesMm = signal<Record<number, { w: number; h: number }>>({});
  // Print button: true while pages are rendered at print resolution
  preparingPrint = signal(false);
  // Print-resolution page images, alive only while the print dialog is open
  printImages = signal<PrintImage[]>([]);
  // Print limit from the open answer (X-Print-Limit / X-Print-Count headers):
  // copies the sender allowed and copies already printed. null = older server
  printLimit = signal<number | null>(null);
  printCount = signal(0);
  // Short Print ID of this share ("EF-7K2QXM"), printed small at the bottom
  // of every page with the copy number; the owner sees the same ID
  printId = signal('');
  copiesLeft = computed(() => {
    const limit = this.printLimit();
    return limit === null ? null : Math.max(0, limit - this.printCount());
  });
  // Short message under the bar: Ctrl+P blocked, no copies left, network…
  printMsg = signal('');
  // Why the share ended: the socket's reason, or PRINTED when this page
  // printed the last copy (also works when the socket is blocked)
  private localEnd = signal<ShareEndReason | null>(null);
  endReason = computed(() => this.localEnd() ?? this.socketService.endReason());
  // true from the moment a copy is being counted until the print window
  // closes: an end of the share in that time waits (teardownWaiting), so a
  // counted copy — usually the last one, which ends the share — still prints
  private holdWipe = false;
  private teardownWaiting = false;
  // The counted copy after print(): 'none' = nothing waiting; 'open' = a
  // phone's print screen may still be open (print() came back at once);
  // 'not-opened' = the browser ignored print(), the copy waits for the
  // "Open print window" button (which never counts another copy)
  printWait = signal<PrintWait>('none');
  // Copy number of the waiting paper ("Copy 2 of 3 is already counted")
  printWaitCopy = signal(0);
  // true after "Open print window" was pressed and the window still did not open
  retryFailed = signal(false);
  // true once the share has ended while a counted copy was still waiting
  endedMeanwhile = signal(false);
  // Copy number that was counted but never got a print window (end screen note)
  copyNotPrinted = signal(0);
  // When the share has ended: time by which a waiting copy is given up
  private wipeDeadline: number | null = null;
  private printWatchdog: ReturnType<typeof setTimeout> | null = null;
  private printWaitOff: (() => void) | null = null;
  isUrgent = computed(() => this.socketService.timeRemaining() < 60);

  // UI only: show the typed password as plain text (eye button)
  showPassword = signal(false);

  // UI only: the largest "seconds left" the server has sent us. We use it as
  // the full length of the ring, so the ring empties as time runs out.
  totalSeen = signal(0);

  // UI only: red top bar only once real countdown ticks have arrived
  // (before the first tick timeRemaining is 0, which is not "urgent").
  showUrgent = computed(() => this.totalSeen() > 0 && this.isUrgent());

  private pdfArrayBuffer: ArrayBuffer | null = null;

  // pdf.js handles, kept so teardown() can destroy the decrypted document
  // (and its worker) instead of leaving it in memory after the share ends.
  private loadingTask: PDFDocumentLoadingTask | null = null;
  private pdfDoc: PDFDocumentProxy | null = null;

  // Local "share is over" timer from the X-Expires-In header of /open.
  // Works even when the socket is blocked (no COUNTDOWN_EXPIRED arrives).
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;

  // true once teardown() ran: stops a render or load that is still running
  private torndown = false;

  constructor() {
    // Each countdown tick: remember the biggest value seen for the ring's total.
    effect(() => {
      const left = this.socketService.timeRemaining();
      if (left > untracked(this.totalSeen)) this.totalSeen.set(left);
    });
  }

  /**
   * What: reads the token from /share/:token, preloads pdf.js and listens for
   * the server's "file deleted" event.
   * Why the UUID check: a crafted link (e.g. /share/..%2F..%2Fx) must not turn
   * into a request to some other API path, so anything that is not a real
   * share token shows "Link not valid" and the API is never called.
   */
  ngOnInit() {
    // Leaving the page (closing the tab, navigating away) wipes the document too
    this.destroyRef.onDestroy(() => this.teardown(false));

    const raw = this.route.snapshot.paramMap.get('token');
    if (!isShareToken(raw)) {
      this.viewState.set('NOT_FOUND');
      return;
    }
    this.token = raw;
    printIdFor(raw).then(id => this.printId.set(id)).catch(() => {});

    // Start downloading the PDF reader now, while Ravi types the password,
    // so the document appears faster after he presses View.
    loadPdfJs().catch(() => {});

    // Server says the share ended (timer, or the owner revoked it)
    const cleanup = this.socketService.onCountdownExpired(() => this.teardown());

    // The tab is being left (closed, reloaded, another site): a copy still
    // waiting for its print window is given up, so a wipe it held runs now
    const onPageHide = () => {
      if (this.printWait() !== 'none') this.giveUpPrintWait();
    };
    window.addEventListener('pagehide', onPageHide);

    this.destroyRef.onDestroy(() => {
      cleanup();
      window.removeEventListener('pagehide', onPageHide);
      this.socketService.disconnectViewer();
    });
  }

  // Eye button: switch the password field between dots and plain text
  togglePassword() {
    this.showPassword.update(v => !v);
  }

  /**
   * What: sends the typed password to POST /share/:token/open. On success it
   * keeps the PDF bytes, starts the local expiry timer, joins the countdown
   * socket and shows the viewer; otherwise it shows the matching error screen.
   */
  async verifyAndLoad() {
    // Same trimmed password for the server check AND for pdf.js decryption.
    // (WhatsApp copy-paste often adds a space; the server trims too.)
    const password = this.enteredPassword.trim();
    if (!password || !isShareToken(this.token) || this.torndown) return;

    this.isLoading.set(true);
    this.viewState.set('LOADING');

    try {
      const response = await fetch(
        shareApiUrl(this.token, 'open'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password })
        }
      );

      if (response.status === 401) {
        this.attemptsLeft.set(await readAttemptsLeft(response));
        this.viewState.set('WRONG_PASSWORD');
        this.isLoading.set(false);
        return;
      }
      // Locked after too many wrong passwords: final, no form any more
      if (response.status === 423) {
        this.enteredPassword = '';
        this.viewState.set('LOCKED');
        this.isLoading.set(false);
        return;
      }
      // Rate limit (too many tries in 15 minutes): keep the form, say why.
      // Before this, a 429 showed "Link not valid", which was wrong.
      if (response.status === 429) {
        this.viewState.set('TOO_MANY_TRIES');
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

      // Server accepted it: pdf.js decrypts with exactly this password
      this.openedWith = password;

      // Display name, if the server sends one; otherwise stays "Document"
      const name = response.headers.get('X-Filename');
      if (name) this.filename.set(name);

      // Seconds until the share ends, if the server sends it. Start our own
      // timer so the page wipes itself even if the socket never connects.
      this.startExpiryTimer(response.headers.get('X-Expires-In'));

      // Copies allowed / already printed (print limit); missing = older server
      this.printLimit.set(readCountHeader(response, 'X-Print-Limit'));
      this.printCount.set(readCountHeader(response, 'X-Print-Count') ?? 0);

      // Convert to ArrayBuffer
      const buf = await response.arrayBuffer();
      if (this.torndown) return; // share ended while the file was downloading
      this.pdfArrayBuffer = buf;

      // Connect WebSocket for countdown
      this.socketService.connectViewer(this.token);

      // Show viewer
      this.viewState.set('VIEWER');
      this.isLoading.set(false);

      // Render PDF after state change
      setTimeout(() => this.renderPDF(), 150);

    } catch (err) {
      if (this.torndown) return; // already showing the "deleted" screen
      console.error('Error loading share:', err);
      this.viewState.set('NOT_FOUND');
      this.isLoading.set(false);
    }
  }

  /**
   * What: decrypts the PDF with pdf.js and draws each page on a canvas.
   * Why the options: isEvalSupported=false stops pdf.js from building fonts
   * with eval (safer, and works under a strict CSP); enableXfa=false skips
   * XFA forms, which we never need. The handles are kept for teardown().
   */
  async renderPDF() {
    if (!this.pdfArrayBuffer || this.torndown) return;

    try {
      const pdfjsLib = await loadPdfJs();
      if (this.torndown) return;

      const loadingTask = pdfjsLib.getDocument({
        data: this.pdfArrayBuffer,
        password: this.openedWith,
        ...SAFE_PDF_OPTIONS,
      });
      this.loadingTask = loadingTask;
      // pdf.js now holds the bytes; drop our own copy
      this.pdfArrayBuffer = null;

      const pdf = await loadingTask.promise;
      if (this.torndown) return; // teardown() already destroyed the task
      this.pdfDoc = pdf;
      const numPages = pdf.numPages;
      // The print note lives in the file's (encrypted) document information
      pdf.getMetadata()
        .then(m => { if (!this.torndown) this.printNote.set(readPrintNote(m.info)); })
        .catch(() => {});

      this.pdfPages.set(Array.from({ length: numPages }, (_, i) => i + 1));

      // Render each page after canvases are in DOM
      setTimeout(async () => {
        try {
          for (let i = 1; i <= numPages; i++) {
            if (this.torndown) return; // share ended mid-render
            const page = await pdf.getPage(i);
            if (this.torndown) return;
            const base = page.getViewport({ scale: 1 });
            this.pageSizesMm.update(m => ({ ...m, [i]: { w: (base.width * 25.4) / 72, h: (base.height * 25.4) / 72 } }));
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
        } catch (err) {
          // teardown() destroys the document mid-render; that error is expected
          if (!this.torndown) console.error('PDF.js render error:', err);
        }
      }, 200);

    } catch (err) {
      // After teardown() pdf.js rejects pending work; that is expected
      if (!this.torndown) console.error('PDF.js render error:', err);
    }
  }

  /**
   * What: starts the local "share is over" timer from the X-Expires-In header
   * (seconds left, sent by POST /open). When it fires, teardown() runs.
   * Why: the countdown normally ends through the socket (COUNTDOWN_EXPIRED),
   * but a shop network or DevTools can block the socket. Without this timer
   * the document would stay on screen after the owner was told it was deleted.
   * No header (older server) = no local timer; the socket still works.
   */
  private startExpiryTimer(header: string | null) {
    if (header === null || header.trim() === '') return;
    const seconds = Number(header);
    if (!Number.isFinite(seconds)) return;
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    // setTimeout cannot wait longer than ~24.8 days; shares are at most 7 days
    const ms = Math.min(Math.max(0, seconds) * 1000, 2_147_483_647);
    this.expiryTimer = setTimeout(() => this.teardown(), ms);
  }

  /**
   * What: wipes the document from this browser when the share ends.
   * - destroys the pdf.js document and its worker (frees the decrypted pages)
   * - shrinks every canvas to 0x0, which throws away its pixels
   * - forgets the PDF bytes and the password
   * - shows the "File permanently deleted" screen (not when leaving the page)
   * Runs on: local expiry timer, COUNTDOWN_EXPIRED from the socket, and page
   * destroy. Safe to call more than once.
   */
  private teardown(showEnded = true) {
    // The share ended while a copy is being counted or printed (usually: the
    // last copy was just counted). Wipe after the print window closes, so the
    // copy prints. Leaving the page (showEnded false) never waits.
    // The wait is short: a copy still waiting for its print window keeps the
    // pages at most PRINT_END_GRACE_MS after the end (armPrintWatchdog).
    if (showEnded && this.holdWipe && !this.torndown) {
      this.teardownWaiting = true;
      this.endedMeanwhile.set(true);
      this.wipeDeadline ??= Date.now() + PRINT_END_GRACE_MS;
      this.armPrintWatchdog();
      return;
    }
    if (!this.torndown) {
      this.torndown = true;
      this.stopPrintWait();
      if (this.expiryTimer) clearTimeout(this.expiryTimer);
      this.expiryTimer = null;

      // pdfDoc.destroy() also destroys its loading task; if the document is
      // still loading, destroy the task directly.
      const doc = this.pdfDoc;
      const task = this.loadingTask;
      this.pdfDoc = null;
      this.loadingTask = null;
      (doc ? doc.destroy() : task?.destroy())?.catch(() => {});

      this.host.nativeElement.querySelectorAll('canvas').forEach(c => {
        c.width = 0;
        c.height = 0;
      });
      this.pdfPages.set([]);

      this.pdfArrayBuffer = null;
      this.openedWith = '';
      this.enteredPassword = '';
      this.isLoading.set(false);
      this.clearPrintImages();
    }
    if (showEnded) this.viewState.set('EXPIRED');
  }

  /** CSS width of a page on paper, e.g. "210.00mm" (null until known). */
  pageWidthMm(page: number): string | null {
    const s = this.pageSizesMm()[page];
    return s ? `${s.w.toFixed(2)}mm` : null;
  }

  isLandscape(page: number): boolean {
    const s = this.pageSizesMm()[page];
    return !!s && s.w > s.h;
  }

  /** Text on the Print button: "Print", "Print (2 left)", "Printed". */
  printButtonText(): string {
    if (this.preparingPrint()) return 'Preparing…';
    if (this.printWait() === 'not-opened') return 'Open print window';
    const left = this.copiesLeft();
    if (left === 0) return 'Printed';
    if (left === null || this.printLimit() === 1) return 'Print';
    return `Print (${left} left)`;
  }

  printButtonAria(): string {
    if (this.preparingPrint()) return 'Preparing pages for printing';
    if (this.printWait() === 'not-opened') return 'Open the print window for the copy already counted';
    const left = this.copiesLeft();
    if (left === 0) return 'All allowed copies are printed';
    return left === null ? 'Print document' : `Print one copy, ${copiesLabel(left)} left`;
  }

  /** Big line of the note: the owner's note, or "Print 2 copies". */
  noteHeadline(): string {
    const n = this.printNote();
    if (n) return this.noteText(n);
    return `Print ${copiesLabel(this.printLimit() ?? 1)}`;
  }

  /**
   * What: the explanation under the bar when the print window did not open:
   * "Copy 2 of 3 is already counted…", plus what to do if it keeps failing
   * and, once the share has ended, that the page closes soon.
   */
  printWaitText(): string {
    const limit = this.printLimit();
    const copy = this.printWaitCopy();
    const which = limit !== null && copy > 0 ? `Copy ${copy} of ${limit}` : 'This copy';
    const ended = this.endedMeanwhile();
    if (!this.retryFailed()) {
      const text = `The print window did not open. ${which} is already counted, so press Open print window to print it.`;
      return ended ? `${text} The link has ended, so this page closes in about a minute.` : text;
    }
    const base = `The print window still did not open. ${which} is counted. ` +
      'This browser may not be allowed to print (for example the browser inside another app).';
    if (ended) {
      // The link is over: it cannot be opened anywhere else
      return `${base} The link has ended, so this page closes in about a minute. ` +
        'If the paper does not come out, ask the sender for a new link.';
    }
    const left = this.copiesLeft();
    const leftText = left === null ? '' : ` (${copiesLabel(left)} left)`;
    return `${base} You can open the link in Chrome or Edge on a computer, but printing there uses one more copy${leftText}.`;
  }

  /**
   * What: Ctrl+P / Cmd+P on this page. Blocked: only the Print button prints,
   * because only the button counts the copy. (The browser menu's Print still
   * opens, but its paper only says "use the Print button", see @media print.)
   * Exception: a counted copy whose print window did not open — then the
   * keys open it (same as the "Open print window" button, nothing counted).
   */
  blockPrintKey(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'p') {
      event.preventDefault();
      if (this.printWait() === 'not-opened') {
        this.retryPrintWindow();
        return;
      }
      if (this.viewState() === 'VIEWER') {
        this.printMsg.set('Please use the Print button at the top. It counts the copies the sender allowed.');
      }
    }
  }

  /**
   * What: the Print button at the top. Normally it prints one more copy
   * (printDoc). While a counted copy's print window did not open, it opens
   * that window again instead — synchronously, inside the click, so the
   * browser treats it as the user's own action — and counts nothing.
   */
  onPrintButton() {
    if (this.printWait() === 'not-opened') {
      this.retryPrintWindow();
      return;
    }
    void this.printDoc();
  }

  /**
   * What: the Print button.
   *   1. renders every page again at print resolution (300 dpi; the screen
   *      copy is only ~108 dpi) — nothing is counted if this fails
   *   2. asks the server for one copy (POST /share/:token/printed, with the
   *      password): 200 = counted, 409 = no copies left, 410 = ended
   *   3. only then opens the print window (showPrintWindow)
   * Each page prints at its real size (A4 = 210 mm, a card = 85.6 mm).
   * The print images live only while the window is open ("afterprint").
   * After the last copy the server ends the share; this page shows "All
   * copies printed" once the print window closes.
   */
  async printDoc() {
    // Never count again while a counted copy still waits for its window
    if (this.printWait() === 'not-opened') return;
    // A phone's print screen that may have stayed open: pressing Print again
    // means it is done with, so its pages are freed first
    if (this.printWait() === 'open') this.afterPrintWindow();
    const doc = this.pdfDoc;
    if (!doc || this.torndown || this.preparingPrint() || this.copiesLeft() === 0) return;
    this.preparingPrint.set(true);
    this.printMsg.set('');
    this.clearPrintImages();
    let images: PrintImage[] = [];
    let handedOver = false;
    let printCalled = false;
    try {
      // ── 1. Pages at print resolution, footer included ─────────────────────
      // The footer needs the copy number before the server has counted it:
      // use the next number. Step 2 corrects it if another PC printed meanwhile.
      const expected = this.printCount() + 1;
      try {
        const made = await this.renderPrintImages(doc, expected);
        if (!made) return;
        images = made;
      } catch (err) {
        if (!this.torndown) {
          console.error('Print preparation failed:', err);
          this.printMsg.set('Could not prepare the pages for printing. Please press Print again.');
        }
        return;
      }

      // ── 2. Count the copy on the server ───────────────────────────────────
      // From here this paper must come out once counted. If the share ends
      // meanwhile (the last copy ends it at once, and the socket can say so
      // before the answer arrives), the wipe waits for the print window. The
      // finally below lets it run if the window never opens.
      this.holdWipe = true;
      // ...but not for ever while the answer is slow: after 30 s a share that
      // ended meanwhile is wiped. The request itself is never cut off: the
      // server would still count it, and a late answer must still print.
      const holdTimer = setTimeout(() => this.releaseHold(), 30_000);
      const claim = await this.claimCopy().finally(() => clearTimeout(holdTimer));
      if (!claim || this.torndown) return;
      this.holdWipe = true; // counted: this paper comes out, even after the 30 s
      // This claim used the last copy: the server has already ended the share
      // (reason PRINTED), even if the socket never tells this page (blocked).
      // Start the same 60 s limit as any other end, so a print window that
      // does not open cannot keep the pages after the end (?= : retries
      // and a later end event never push it back).
      if (this.copiesLeft() === 0) {
        this.endedMeanwhile.set(true);
        this.wipeDeadline ??= Date.now() + PRINT_END_GRACE_MS;
      }
      if (claim.count !== null && claim.count !== expected) {
        // Another PC (or a lost answer) moved the count: this paper is a
        // different copy number. Re-draw with the server's number, once more
        // if that fails; then print what we have rather than nothing.
        let again: PrintImage[] | null = null;
        for (let attempt = 0; attempt < 2 && !again && !this.torndown; attempt++) {
          if (attempt) await new Promise(r => setTimeout(r, 0)); // let the browser free memory
          again = await this.renderPrintImages(doc, claim.count).catch(() => null);
        }
        if (this.torndown) {
          again?.forEach(i => URL.revokeObjectURL(i.url));
          return;
        }
        if (again) {
          images.forEach(i => URL.revokeObjectURL(i.url));
          images = again;
        } else {
          console.warn(`Print: could not re-draw copy ${claim.count}; the paper says copy ${expected}`);
        }
      }

      // ── 3. Open the print window ──────────────────────────────────────────
      this.printImages.set(images);
      handedOver = true;
      this.host.nativeElement.classList.add('has-print-pages');
      // Let Angular put the <img>s on the page and decode them, then print
      await new Promise(r => setTimeout(r, 0));
      await Promise.all(Array.from(this.host.nativeElement.querySelectorAll<HTMLImageElement>('.print-pages img'))
        .map(img => img.decode().catch(() => {})));
      if (this.torndown) return; // the page is being left: nothing to print any more
      printCalled = true;
      this.showPrintWindow(claim.count ?? expected, false);
    } finally {
      // Images that never reached printImages (share ended, not counted) are freed here
      if (!handedOver) images.forEach(i => URL.revokeObjectURL(i.url));
      // The print window never opened: an end of the share that waited runs now
      if (!printCalled && this.holdWipe) this.releaseHold();
      this.preparingPrint.set(false);
    }
  }

  /**
   * What: renders every page for paper and burns in the footer line
   * ("EliteFiles · EF-7K2QXM · Copy 2 of 3 · 08 Dec 2026, 10:42 IST").
   * - 300 dpi (the screen copy is only ~108 dpi), capped at PRINT_MAX_PIXELS
   * - landscape pages turned a quarter round so every image is portrait
   * - real size, never bigger than one A4 sheet
   * - the line goes under a page shorter than A4, else in its bottom margin
   *   (the page is drawn ~4 % smaller if that margin has content), see
   *   stampPrintFooter
   * @returns the images, or null if the share ended meanwhile. Throws if a
   *          page cannot be rendered (nothing is counted then).
   */
  private async renderPrintImages(doc: PDFDocumentProxy, copy: number): Promise<PrintImage[] | null> {
    const images: PrintImage[] = [];
    const css = getComputedStyle(document.documentElement);
    const colours = {
      paper: css.getPropertyValue('--color-paper').trim() || 'white',
      inkRgb: css.getPropertyValue('--paper-ink-rgb').trim() || '115 115 115',
    };
    const footer = printFooterText({ printId: this.printId(), copy, of: this.printLimit() });
    // The canvas only uses a web font that has finished loading
    await document.fonts?.load('500 30px "Inter Variable"').catch(() => undefined);
    const newCanvas = (w: number, h: number): FooterCanvas => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c as FooterCanvas;
    };
    try {
      for (let i = 1; i <= doc.numPages; i++) {
        if (this.torndown) {
          images.forEach(img => URL.revokeObjectURL(img.url));
          return null;
        }
        const page = await doc.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const dpi = Math.min(PRINT_DPI, Math.sqrt(PRINT_MAX_PIXELS / (base.width * base.height)) * 72);
        // A landscape page is drawn a quarter turn round (top to the left,
        // like a printer's own landscape), so EVERY print image is portrait
        // and fits the one portrait @page. Paper goes through portrait anyway.
        const landscape = base.width > base.height;
        const rotation = landscape ? (page.rotate + 270) % 360 : page.rotate;
        const viewport = page.getViewport({ scale: dpi / 72, rotation });
        const rendered = document.createElement('canvas');
        rendered.width = Math.floor(viewport.width);
        rendered.height = Math.floor(viewport.height);
        await page.render({ canvasContext: rendered.getContext('2d')!, viewport }).promise;
        // Real size, but never bigger than one A4 sheet (210 x 297 mm): a long
        // page (16:9 slide, Legal) is shrunk to fit instead of running onto
        // a second sheet. A4 and smaller pages (ID card) keep their real size.
        const shortMm = (Math.min(base.width, base.height) * 25.4) / 72;
        const longMm = (Math.max(base.width, base.height) * 25.4) / 72;
        const widthMm = Math.min(shortMm, 210, (297 * shortMm) / longMm);
        // Footer line (sizes in mm ON PAPER, so pixels per mm come from the
        // printed width, not from the dpi)
        const pxPerMm = rendered.width / widthMm;
        // If the page must be drawn smaller, pdf.js draws it again at that
        // size: sharp, and on a canvas exactly the page's size (pdf.js does
        // not clip to the page box, so nothing cropped away reaches paper)
        const rerender = async (scale: number): Promise<FooterCanvas> => {
          const vp = page.getViewport({ scale: (dpi / 72) * scale, rotation });
          const small = document.createElement('canvas');
          small.width = Math.floor(vp.width);
          small.height = Math.floor(vp.height);
          await page.render({ canvasContext: small.getContext('2d')!, viewport: vp }).promise;
          return small as FooterCanvas;
        };
        const stamped = await stampPrintFooter(rendered, footer, pxPerMm, colours, newCanvas, rerender);
        const canvas = stamped.canvas as HTMLCanvasElement;
        // A line under a narrow page (a card) can make the image wider than the page
        const printedWidthMm = canvas.width / pxPerMm;
        const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.92));
        // free the pixels at once (both canvases when the line made a new one)
        canvas.width = 0; canvas.height = 0;
        rendered.width = 0; rendered.height = 0;
        if (this.torndown) {
          images.forEach(img => URL.revokeObjectURL(img.url));
          return null;
        }
        if (!blob) throw new Error('A print page could not be encoded');
        images.push({ url: URL.createObjectURL(blob), widthMm: printedWidthMm });
      }
    } catch (err) {
      images.forEach(img => URL.revokeObjectURL(img.url));
      throw err;
    }
    return images;
  }

  /**
   * What: asks the server for one copy (POST /share/:token/printed).
   * @returns the copy was counted: `count` is the server's new count (null
   *          if the answer did not say). null: not counted; every such answer
   *          explains itself on the page, and nothing is printed.
   * No time limit on the request: the server counts it even if the browser
   * gives up, so giving up could lose a counted copy (printDoc limits how
   * long a slow answer can hold back the wipe instead).
   */
  private async claimCopy(): Promise<{ count: number | null } | null> {
    let response: Response;
    try {
      response = await fetch(shareApiUrl(this.token, 'printed'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: this.openedWith }),
      });
    } catch {
      this.printMsg.set('No connection to EliteFiles. Check the internet and press Print again.');
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body: any = await response.json().catch(() => null);

    if (response.ok) {
      const d = body?.data;
      if (Number.isInteger(d?.printLimit)) this.printLimit.set(d.printLimit);
      const count = Number.isInteger(d?.printCount) ? (d.printCount as number) : null;
      if (count !== null) this.printCount.set(count);
      return { count };
    }
    if (response.status === 409) {
      // Every copy is already printed (e.g. on another PC)
      if (Number.isInteger(body?.printLimit)) this.printLimit.set(body.printLimit);
      this.printCount.set(this.printLimit() ?? this.printCount());
      this.printMsg.set('All copies the sender allowed are already printed.');
      return null;
    }
    if (response.status === 410 || response.status === 404) {
      this.teardown();
      return null;
    }
    if (response.status === 423) {
      this.teardown(false);
      this.viewState.set('LOCKED');
      return null;
    }
    if (response.status === 429) {
      this.printMsg.set('Too many tries. Please wait a few minutes and press Print again.');
      return null;
    }
    this.printMsg.set('Could not print right now. Please press Print again.');
    return null;
  }

  /**
   * What: the print window closed (printed OR cancelled — a page cannot tell).
   * Frees the print images; after the last copy, or if the share ended while
   * the window was open, wipes the document and shows the end screen.
   */
  private afterPrintWindow() {
    this.stopPrintWait();
    this.clearPrintImages();
    if (this.copiesLeft() === 0) {
      this.localEnd.set('PRINTED');
      this.teardownWaiting = true;
    }
    this.releaseHold();
  }

  /**
   * What: opens the print window for the counted copy `copy` (its pages are
   * already on the page) and acts on what happened:
   * - closed     -> the paper is done: free the pages (afterPrintWindow)
   * - open       -> a phone may still show its print screen: keep the pages
   *                 until it is closed (waitForPrintWindow)
   * - not-opened -> the browser ignored print(): keep the pages and show
   *                 "Open print window"; the copy is never counted again
   * Synchronous on purpose: from a click, nothing may run before print().
   */
  private showPrintWindow(copy: number, retry: boolean) {
    // The old wait's listeners must not see this call's own events
    this.stopPrintWait();
    if (!retry) this.retryFailed.set(false);
    const outcome = openPrintWindow();
    if (outcome === 'closed') {
      this.afterPrintWindow();
      return;
    }
    if (outcome === 'not-opened' && retry) this.retryFailed.set(true);
    this.waitForPrintWindow(outcome, copy);
  }

  /**
   * What: the "Open print window" button (and the top button / Ctrl+P while
   * a copy waits). Opens the window again for the copy already counted;
   * calls print() straight away so Chrome does not brake it. Counts nothing.
   */
  retryPrintWindow() {
    if (this.printWait() !== 'not-opened' || this.torndown || this.printImages().length === 0) return;
    this.printMsg.set('');
    this.showPrintWindow(this.printWaitCopy(), true);
  }

  /**
   * What: keeps a counted copy's pages while its print window may still come
   * or still be open, and listens for the end of it:
   * - 'afterprint' (also from the browser menu's Print, which prints these
   *   same counted pages) -> printed
   * - 'open' only: the page coming back after it was left (the phone's print
   *   screen covered it: blur or hidden, then focus or visible) -> printed
   * - the watchdog (armPrintWatchdog) and leaving the tab (pagehide) -> given up
   */
  private waitForPrintWindow(state: 'open' | 'not-opened', copy: number) {
    this.printWait.set(state);
    this.printWaitCopy.set(copy);
    let away = false;
    const done = () => this.afterPrintWindow();
    const onBlur = () => { away = true; };
    const onFocus = () => { if (away) done(); };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') away = true;
      else if (away) done();
    };
    window.addEventListener('afterprint', done);
    if (state === 'open') {
      window.addEventListener('blur', onBlur);
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onVisibility);
    }
    this.printWaitOff = () => {
      window.removeEventListener('afterprint', done);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    this.armPrintWatchdog();
  }

  /**
   * What: the time limit of a waiting copy.
   * - 'open': PRINT_OPEN_MAX_MS, then the print screen is taken as closed.
   * - 'not-opened' while the share lasts: no limit; the button stays (the
   *   document is on screen anyway, and the copy is already paid for).
   * - once the share has ended: never later than wipeDeadline (the end +
   *   PRINT_END_GRACE_MS), however often the button is pressed.
   */
  private armPrintWatchdog() {
    if (this.printWatchdog) clearTimeout(this.printWatchdog);
    this.printWatchdog = null;
    const state = this.printWait();
    if (state === 'none') return;
    let ms = state === 'open' ? PRINT_OPEN_MAX_MS : Infinity;
    if (this.wipeDeadline !== null) ms = Math.min(ms, Math.max(0, this.wipeDeadline - Date.now()));
    if (ms === Infinity) return;
    this.printWatchdog = setTimeout(() => {
      this.printWatchdog = null;
      this.giveUpPrintWait();
    }, ms);
  }

  /**
   * What: stops waiting for a print window (time limit reached, or the tab
   * is being left). A copy whose window never opened is remembered for the
   * end screen ("Copy 2 was counted but the print window did not open").
   */
  private giveUpPrintWait() {
    if (this.printWait() === 'not-opened') this.copyNotPrinted.set(this.printWaitCopy());
    this.afterPrintWindow();
  }

  /** Removes the waiting copy's listeners and time limit (pages stay; callers free them). */
  private stopPrintWait() {
    if (this.printWatchdog) clearTimeout(this.printWatchdog);
    this.printWatchdog = null;
    this.printWaitOff?.();
    this.printWaitOff = null;
    this.printWait.set('none');
  }

  /**
   * What: ends the hold on the wipe (holdWipe) and runs a wipe that was
   * waiting for it. Used when the print window closes, when it never opened,
   * and when a slow copy count has held the wipe back for 30 s.
   */
  private releaseHold() {
    this.holdWipe = false;
    if (this.teardownWaiting) {
      this.teardownWaiting = false;
      this.teardown();
    }
  }

  /** Frees the print-resolution images (object URLs) and shows the screen pages again. */
  private clearPrintImages() {
    this.printImages().forEach(i => URL.revokeObjectURL(i.url));
    this.printImages.set([]);
    this.host.nativeElement.classList.remove('has-print-pages');
  }

  formatTime(seconds: number): string {
    // Handles long PRO shares too: "1d 02:03:04"
    return formatClock(seconds);
  }
}
