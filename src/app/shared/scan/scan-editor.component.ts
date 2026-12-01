// ============================================================================
// EliteFiles | Scan editor — "make my phone photo look like a scanner copy"
// ============================================================================
// What: a full-screen step after Priya takes (or chooses) a photo:
//   Step 1 "Fit the corners": the page edges are found automatically; she can
//     drag the 4 circles (a magnifier shows the corner under her finger) or
//     press "Whole photo". Arrow keys move a focused corner too.
//   Step 2 "Choose the look": Original / Enhanced / Black & white, ↻ to turn,
//     and a warning when the photo is blurry (retake it: no filter can add
//     detail the camera never caught).
//   "Use scan" makes the full-size flat page and hands back a new file.
// Privacy: everything runs on this device (shared/scan/*). The photo is not
//   uploaded; only the finished file is used later by "Protect & Share".
// How it connects: upload.component (Document mode) and id-card-sheet (each
//   card side) show <app-scan-editor> when there is a photo to scan, and get
//   back `done` = { file, choice }. `choice` lets "Crop & enhance" reopen the
//   ORIGINAL photo with the same corners and look (never a scan of a scan).
// ============================================================================
import {
  Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, viewChild,
} from '@angular/core';
import { ButtonComponent } from '../components/button/button.component';
import {
  BLURRY_BELOW, Quad, QuarterTurn, ScanChoice, ScanFilter, ScanKind, ScanPhoto,
  loadScanPhoto, renderScan, scanBlurScore, scanToFile,
} from './scan-image';
import { CARD_RATIO, fullQuad, isConvex } from './scan-geometry';
import { rotate } from './scan-filters';

const LOOKS: { id: ScanFilter; label: string; hint: string }[] = [
  { id: 'enhanced', label: 'Enhanced', hint: 'White paper, sharp text' },
  { id: 'bw', label: 'Black & white', hint: 'Best for text pages' },
  { id: 'original', label: 'Original', hint: 'As photographed' },
];
const CORNER_NAMES = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
const LOUPE = 112;          // magnifier size, CSS px
const LOUPE_ZOOM = 3;       // how much bigger than on screen

@Component({
  selector: 'app-scan-editor',
  standalone: true,
  imports: [ButtonComponent],
  template: `
    <div class="scan" role="dialog" aria-modal="true" aria-labelledby="scan-title" (keydown.escape)="cancel()">
      <header class="bar">
        <button type="button" class="icon-btn" (click)="cancel()" aria-label="Cancel scanning">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <h2 id="scan-title" class="bar__title" tabindex="-1" #title>
          {{ step() === 'crop' ? 'Fit the corners' : 'Choose the look' }}
        </h2>
        <span class="bar__step">{{ step() === 'crop' ? '1' : '2' }} / 2</span>
      </header>

      <div class="stage" #stage>
        @if (loadError(); as err) {
          <p class="note note--bad" role="alert">{{ err }}</p>
        } @else if (!photo()) {
          <p class="wait" role="status"><span class="spinner" aria-hidden="true"></span>Reading the photo…</p>
        } @else if (step() === 'crop') {
          <div class="frame" #frame [style.width.px]="fit().w" [style.height.px]="fit().h">
            <img class="frame__img" [src]="photo()!.screenUrl" alt="" draggable="false" />
            <svg class="frame__svg" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
              <path class="shade" fill-rule="evenodd" [attr.d]="shadePath()" />
              <polygon class="edge" [class.edge--bad]="!quadOk()" [attr.points]="polyPoints()" />
            </svg>
            @for (p of quad(); track $index) {
              <button type="button" class="handle" [class.handle--active]="dragging() === $index"
                      [style.left.%]="p.x * 100" [style.top.%]="p.y * 100"
                      [attr.aria-label]="'Move the ' + cornerNames[$index] + ' corner (arrow keys)'"
                      (pointerdown)="grab($index, $event)" (pointermove)="drag($index, $event)"
                      (pointerup)="release()" (pointercancel)="release()" (lostpointercapture)="release()"
                      (keydown)="nudge($index, $event)">
                <span class="handle__dot" aria-hidden="true"></span>
              </button>
            }
          </div>
          <canvas #loupe class="loupe" [class.loupe--on]="dragging() !== null" [class.loupe--right]="loupeRight()"
                  [width]="loupePx" [height]="loupePx" aria-hidden="true"></canvas>
        } @else {
          <canvas #look class="look" [class.look--busy]="previewBusy()" aria-label="Preview of the scan"></canvas>
          @if (previewBusy()) {
            <span class="spinner spinner--over" aria-hidden="true"></span>
          }
        }
      </div>

      <div class="panel">
        @if (photo() && step() === 'crop') {
          <p class="hint">
            @if (!quadOk()) { The corners cross. Move them so they make a box around the {{ thing() }}. }
            @else if (autoFailed()) { Could not find the {{ thing() }} edges by itself. Drag the circles to its corners. }
            @else { Drag the circles to the corners of the {{ thing() }}. }
          </p>
          <div class="tools">
            <button type="button" class="tool" (click)="useAuto()" [disabled]="!photo()?.autoQuad">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><path d="M9 12l2 2 4-4" /></svg>
              Find edges
            </button>
            <button type="button" class="tool" (click)="useWhole()">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="1.5" /></svg>
              Whole photo
            </button>
          </div>
          <div class="actions">
            <app-button variant="ghost" (click)="cancel()">Cancel</app-button>
            <app-button (click)="goLook()" [disabled]="!quadOk()">Next</app-button>
          </div>
        } @else if (photo() && step() === 'look') {
          <div class="looks" role="radiogroup" aria-label="Look of the scan">
            @for (l of looks; track l.id) {
              <button type="button" class="look-opt" role="radio"
                      [attr.aria-checked]="filter() === l.id" [class.look-opt--on]="filter() === l.id"
                      [disabled]="finalBusy()" (click)="setFilter(l.id)">
                <span class="look-opt__label">{{ l.label }}</span>
                <span class="look-opt__hint">{{ l.hint }}</span>
              </button>
            }
          </div>
          <div class="tools">
            <button type="button" class="tool" (click)="turnRight()" [disabled]="finalBusy()">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>
              Turn
            </button>
          </div>
          @if (blurry()) {
            <p class="note note--warn" role="status">
              The photo looks blurry, so small text may not print clearly. Hold the phone steady, tap the screen to focus, and take it again.
            </p>
          }
          @if (finalError(); as e) {
            <p class="note note--bad" role="alert">{{ e }}</p>
          }
          <div class="actions">
            <app-button variant="ghost" (click)="backToCrop()" [disabled]="finalBusy()">Back</app-button>
            <app-button (click)="useScan()" [loading]="finalBusy()" [disabled]="finalBusy() || previewBusy()">
              {{ finalBusy() ? 'Making the scan… ' + progressPct() + '%' : 'Use scan' }}
            </app-button>
          </div>
        }
        @if (loadError()) {
          <div class="actions"><app-button variant="ghost" (click)="cancel()">Close</app-button></div>
        }
        <p class="privacy">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
          Scanned on this device. Nothing is uploaded until you press Protect &amp; Share.
        </p>
      </div>
    </div>
  `,
  styles: [`
    :host { position: fixed; inset: 0; z-index: 1000; display: block; }
    svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .scan {
      position: absolute; inset: 0;
      display: grid; grid-template-rows: auto minmax(0, 1fr) auto;
      background: var(--color-primary-deep);
      color: var(--color-text-primary);
    }
    .bar {
      display: flex; align-items: center; gap: 8px;
      padding: max(8px, env(safe-area-inset-top)) 12px 8px;
      border-bottom: 1px solid var(--color-border);
    }
    .bar__title { flex: 1; font-size: 1.05rem; font-weight: 700; outline: none; }
    .bar__step { font-size: 0.8rem; font-weight: 700; color: var(--color-text-muted); padding-right: 6px; }

    /* ── Stage: the photo with its corners, or the preview ── */
    /* minmax(0, 1fr): the stage's own row has a fixed height, so the preview's
       max-height: 100% works (without it a tall page ran off a laptop screen) */
    .stage { position: relative; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; min-height: 0; padding: 18px; overflow: hidden; touch-action: none; }
    .frame { position: relative; user-select: none; -webkit-user-select: none; }
    .frame__img { position: absolute; inset: 0; width: 100%; height: 100%; display: block; border-radius: 2px; pointer-events: none; }
    .frame__svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
    .shade { fill: rgb(var(--shadow-rgb) / 0.55); stroke: none; }
    .edge { fill: none; stroke: var(--color-accent-bright); stroke-width: 2.5; vector-effect: non-scaling-stroke; }
    .edge--bad { stroke: var(--color-danger-bright); }
    .handle {
      position: absolute; width: 48px; height: 48px; margin: -24px 0 0 -24px;
      display: grid; place-items: center;
      border-radius: 50%; touch-action: none; cursor: grab;
    }
    .handle__dot {
      width: 22px; height: 22px; border-radius: 50%;
      background: rgb(var(--accent-rgb) / 0.35);
      border: 3px solid var(--color-accent-bright);
      box-shadow: 0 2px 8px rgb(var(--shadow-rgb) / 0.5);
      transition: transform var(--transition-fast);
    }
    .handle--active { cursor: grabbing; }
    .handle--active .handle__dot { transform: scale(1.3); }
    .handle:focus-visible { outline: none; }
    .handle:focus-visible .handle__dot { outline: 3px solid var(--color-text-primary); outline-offset: 2px; }
    .loupe {
      position: absolute; top: 12px; left: 12px; width: ${LOUPE}px; height: ${LOUPE}px;
      border-radius: 50%; border: 3px solid var(--color-accent-bright);
      box-shadow: 0 8px 24px rgb(var(--shadow-rgb) / 0.6);
      background: var(--color-primary-deep);
      opacity: 0; pointer-events: none;
    }
    .loupe--right { left: auto; right: 12px; }
    .loupe--on { opacity: 1; }
    .look { max-width: 100%; max-height: 100%; display: block; background: var(--color-paper); box-shadow: 0 18px 40px rgb(var(--shadow-rgb) / 0.5); transition: opacity var(--transition-fast); }
    .look--busy { opacity: 0.55; }
    .wait { display: flex; align-items: center; gap: 10px; color: var(--color-text-secondary); }
    .spinner {
      width: 22px; height: 22px; border-radius: 50%;
      border: 3px solid rgb(var(--fg-rgb) / 0.2); border-top-color: var(--color-accent-bright);
      animation: spin 0.8s linear infinite;
    }
    .spinner--over { position: absolute; left: 50%; top: 50%; margin: -11px 0 0 -11px; }
    @keyframes spin { to { transform: rotate(360deg); } }

    /* ── Panel: hints, tools, actions ── */
    .panel {
      display: grid; gap: 12px;
      padding: 14px 16px max(14px, env(safe-area-inset-bottom));
      border-top: 1px solid var(--color-border);
      background: var(--color-primary);
      max-width: 640px; width: 100%; justify-self: center;
    }
    .hint { font-size: 0.88rem; line-height: 1.45; color: var(--color-text-secondary); }
    .tools { display: flex; gap: 8px; flex-wrap: wrap; }
    .tool {
      display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 14px;
      border-radius: var(--radius-pill); border: 1px solid var(--color-border-strong);
      font-size: 0.85rem; font-weight: 700; color: var(--color-text-secondary);
    }
    .tool:disabled { opacity: 0.45; }
    .tool svg { color: var(--color-accent-bright); }
    .tool:focus-visible { outline: 2px solid var(--color-accent-bright); outline-offset: 2px; }
    .looks { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .look-opt {
      display: grid; gap: 2px; padding: 10px 8px; text-align: center;
      border-radius: var(--radius-md); border: 1px solid var(--color-border-strong);
      background: rgb(var(--fg-rgb) / 0.03); color: var(--color-text-secondary);
    }
    .look-opt__label { font-size: 0.88rem; font-weight: 700; }
    .look-opt__hint { font-size: 0.7rem; color: var(--color-text-muted); }
    .look-opt--on { border-color: var(--color-accent-bright); background: rgb(var(--accent-rgb) / 0.16); color: var(--color-text-primary); }
    .look-opt:focus-visible { outline: 2px solid var(--color-accent-bright); outline-offset: 2px; }
    .actions { display: grid; grid-template-columns: 1fr 2fr; gap: 10px; }
    .note { font-size: 0.85rem; line-height: 1.45; padding: 10px 12px; border-radius: var(--radius-md); }
    .note--warn { color: var(--color-pro-light); background: rgb(var(--pro-rgb) / 0.1); border: 1px solid rgb(var(--pro-rgb) / 0.28); }
    .note--bad { color: var(--color-danger-soft); background: rgb(var(--danger-rgb) / 0.14); border: 1px solid rgb(var(--danger-rgb) / 0.35); }
    .privacy { display: flex; gap: 8px; align-items: flex-start; font-size: 0.75rem; color: var(--color-text-muted); line-height: 1.4; }
    .privacy svg { width: 14px; height: 14px; flex-shrink: 0; margin-top: 1px; color: var(--color-success-bright); }
  `],
})
export class ScanEditorComponent {
  /** The photo to scan (the ORIGINAL photo, also when reopening). */
  file = input.required<File>();
  /** 'card' forces the ID-card shape and size; 'document' snaps to A4 when close. */
  kind = input<ScanKind>('document');
  /** The earlier choice when reopened with "Crop & enhance". */
  initial = input<ScanChoice | null>(null);

  done = output<{ file: File; choice: ScanChoice }>();
  cancelled = output<void>();

  readonly looks = LOOKS;
  readonly cornerNames = CORNER_NAMES;
  readonly loupePx = LOUPE * 2;   // canvas pixels (sharp on phone screens)

  photo = signal<ScanPhoto | null>(null);
  loadError = signal<string | null>(null);
  step = signal<'crop' | 'look'>('crop');
  quad = signal<Quad>(fullQuad(1, 1));
  autoFailed = signal(false);
  dragging = signal<number | null>(null);
  filter = signal<ScanFilter>('enhanced');
  turn = signal<QuarterTurn>(0);
  previewBusy = signal(false);
  blurScore = signal<number | null>(null);
  finalBusy = signal(false);
  finalError = signal<string | null>(null);
  progressPct = signal(0);

  private stageEl = viewChild<ElementRef<HTMLElement>>('stage');
  private frameEl = viewChild<ElementRef<HTMLElement>>('frame');
  private loupeEl = viewChild<ElementRef<HTMLCanvasElement>>('loupe');
  private lookEl = viewChild<ElementRef<HTMLCanvasElement>>('look');
  private titleEl = viewChild<ElementRef<HTMLElement>>('title');
  private stageSize = signal({ w: 0, h: 0 });
  private previews = new Map<ScanFilter, ImageData>();
  private renderToken = 0;
  // bumped whenever the corners may have changed: a preview still being
  // made for the OLD corners must not be stored in the cache
  private previewGen = 0;
  private gone = false;

  thing = computed(() => (this.kind() === 'card' ? 'card' : 'page'));
  quadOk = computed(() => isConvex(this.quad()));
  blurry = computed(() => { const s = this.blurScore(); return s !== null && s < BLURRY_BELOW; });
  loupeRight = computed(() => {
    const i = this.dragging();
    if (i === null) return false;
    const p = this.quad()[i];
    return p.x < 0.45 && p.y < 0.35;
  });

  /** The photo fitted inside the stage, keeping its shape. */
  fit = computed(() => {
    const p = this.photo(), s = this.stageSize();
    if (!p || !s.w || !s.h) return { w: 0, h: 0 };
    const k = Math.min(s.w / p.width, s.h / p.height);   // contentRect already excludes the padding
    return { w: Math.max(1, Math.floor(p.width * k)), h: Math.max(1, Math.floor(p.height * k)) };
  });

  polyPoints = computed(() => this.quad().map(p => `${p.x},${p.y}`).join(' '));
  shadePath = computed(() => {
    const [a, b, c, d] = this.quad();
    return `M0 0H1V1H0Z M${a.x} ${a.y}L${b.x} ${b.y}L${c.x} ${c.y}L${d.x} ${d.y}Z`;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    // No page scrolling behind the editor
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    destroyRef.onDestroy(() => {
      this.gone = true;
      document.body.style.overflow = prevOverflow;
      this.photo()?.dispose();
    });

    // Open the photo (again whenever the file changes)
    effect((onCleanup) => {
      const file = this.file();
      const run = { live: true };
      this.photo.set(null);
      this.loadError.set(null);
      this.step.set('crop');
      loadScanPhoto(file).then(photo => {
        if (!run.live || this.gone) { photo.dispose(); return; }
        const init = this.initial();
        this.quad.set(init?.quad ?? photo.autoQuad ?? this.startGuess(photo));
        this.autoFailed.set(!init && !photo.autoQuad);
        this.filter.set(init?.filter ?? 'enhanced');   // tested best for pages AND cards (white card, true colours, photo kept)
        this.turn.set(init?.turn ?? 0);
        this.photo.set(photo);
      }).catch((e: Error) => { if (run.live) this.loadError.set(e.message); });
      onCleanup(() => {
        run.live = false;
        const p = this.photo();
        if (p) { this.photo.set(null); p.dispose(); }
      });
    });

    // Track the stage size (phone turned, window resized)
    effect((onCleanup) => {
      const el = this.stageEl()?.nativeElement;
      if (!el) return;
      const ro = new ResizeObserver(([entry]) => {
        this.stageSize.set({ w: entry.contentRect.width, h: entry.contentRect.height });
      });
      ro.observe(el);
      onCleanup(() => ro.disconnect());
    });

    // Draw the preview whenever the look or the turn changes
    effect(() => {
      const canvas = this.lookEl()?.nativeElement;
      const filter = this.filter();
      const turn = this.turn();
      if (canvas && this.step() === 'look') void this.drawPreview(canvas, filter, turn);
    });

    // Move keyboard focus into the dialog
    effect(() => { this.titleEl()?.nativeElement.focus(); });
  }

  // ── Step 1: corners ──────────────────────────────────────────────────────

  grab(i: number, ev: PointerEvent): void {
    ev.preventDefault();
    try { (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId); } catch { /* old browser: drag still works inside the handle */ }
    this.dragging.set(i);
    this.moveCorner(i, ev);
  }

  drag(i: number, ev: PointerEvent): void {
    if (this.dragging() === i) this.moveCorner(i, ev);
  }

  release(): void {
    this.dragging.set(null);
  }

  /** Arrow keys move a focused corner (Shift = bigger steps). */
  nudge(i: number, ev: KeyboardEvent): void {
    const step = ev.shiftKey ? 0.02 : 0.004;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key];
    if (!d) return;
    ev.preventDefault();
    const p = this.quad()[i];
    this.setCorner(i, p.x + d[0], p.y + d[1]);
  }

  private moveCorner(i: number, ev: PointerEvent): void {
    const el = this.frameEl()?.nativeElement;
    if (!el) return;
    const r = el.getBoundingClientRect();
    this.setCorner(i, (ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height);
    this.drawLoupe(i);
  }

  private setCorner(i: number, x: number, y: number): void {
    const q = [...this.quad()] as Quad;
    q[i] = { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
    this.quad.set(q);
  }

  /** The magnifier: the photo around the corner, 3× bigger, with a cross. */
  private drawLoupe(i: number): void {
    const canvas = this.loupeEl()?.nativeElement;
    const photo = this.photo();
    const frame = this.fit();
    if (!canvas || !photo || !frame.w) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const src = photo.screen;
    const p = this.quad()[i];
    // screen-copy pixels shown across the loupe
    const span = (LOUPE / LOUPE_ZOOM) * (src.width / frame.w);
    const cx = p.x * src.width, cy = p.y * src.height;
    const css = getComputedStyle(canvas);
    ctx.fillStyle = css.backgroundColor || 'black';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, cx - span / 2, cy - span / 2, span, span, 0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = css.borderTopColor || 'white';
    ctx.lineWidth = 2;
    const m = canvas.width / 2;
    ctx.beginPath();
    ctx.moveTo(m, m - 22); ctx.lineTo(m, m + 22);
    ctx.moveTo(m - 22, m); ctx.lineTo(m + 22, m);
    ctx.stroke();
  }

  useAuto(): void {
    const q = this.photo()?.autoQuad;
    if (q) { this.quad.set(q); this.autoFailed.set(false); }
  }

  useWhole(): void {
    this.quad.set(fullQuad(1, 1));
  }

  /**
   * Corners to start with when the edges were not found: the whole photo
   * for a page, but for a card a card-shaped box in the middle (the whole
   * photo would squash the table into card shape).
   */
  private startGuess(photo: ScanPhoto): Quad {
    if (this.kind() !== 'card') return fullQuad(1, 1);
    const ratio = CARD_RATIO;
    const boxW = Math.min(photo.width * 0.8, photo.height * 0.8 * ratio);
    const boxH = boxW / ratio;
    const x0 = (photo.width - boxW) / 2 / photo.width, x1 = 1 - x0;
    const y0 = (photo.height - boxH) / 2 / photo.height, y1 = 1 - y0;
    return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  }

  // ── Step 2: look ─────────────────────────────────────────────────────────

  goLook(): void {
    const photo = this.photo();
    if (!photo || !this.quadOk()) return;
    this.previews.clear();
    this.previewGen++;
    this.blurScore.set(null);
    this.finalError.set(null);
    this.step.set('look');
    const quad = this.quad();
    // blur check at full resolution, in the background
    scanBlurScore(photo, quad, this.kind())
      .then(s => { if (!this.gone && this.quad() === quad) this.blurScore.set(s); })
      .catch(() => {});
  }

  backToCrop(): void {
    this.step.set('crop');
  }

  setFilter(f: ScanFilter): void {
    this.filter.set(f);
  }

  turnRight(): void {
    this.turn.set(((this.turn() + 90) % 360) as QuarterTurn);
  }

  private async drawPreview(canvas: HTMLCanvasElement, filter: ScanFilter, turn: QuarterTurn): Promise<void> {
    const photo = this.photo();
    if (!photo) return;
    const token = ++this.renderToken;
    const gen = this.previewGen;
    let img = this.previews.get(filter);
    if (!img) {
      this.previewBusy.set(true);
      try {
        img = await renderScan(photo, { quad: this.quad(), filter, turn: 0 }, this.kind(), 'preview');
      } catch {
        if (token === this.renderToken) this.previewBusy.set(false);
        return;
      }
      if (gen !== this.previewGen) return;            // made for old corners
      this.previews.set(filter, img);
    }
    if (token !== this.renderToken || this.gone) return;
    const shown = rotate(img, turn);
    canvas.width = shown.width;
    canvas.height = shown.height;
    canvas.getContext('2d')?.putImageData(shown, 0, 0);
    this.previewBusy.set(false);
  }

  /** Makes the full-size scan and hands it back as a file. */
  async useScan(): Promise<void> {
    const photo = this.photo();
    if (!photo || this.finalBusy()) return;
    const choice: ScanChoice = { quad: this.quad(), filter: this.filter(), turn: this.turn() };
    this.finalBusy.set(true);
    this.finalError.set(null);
    this.progressPct.set(0);
    try {
      const img = await renderScan(photo, choice, this.kind(), 'full', f => this.progressPct.set(Math.round(f * 100)));
      if (this.gone) return;
      const file = await scanToFile(img, choice.filter, this.file().name);
      if (this.gone) return;
      this.done.emit({ file, choice });
    } catch (e) {
      if (!this.gone) this.finalError.set(e instanceof Error && e.message.startsWith('The scan') ? e.message : 'The scan could not be made on this device. Try "Whole photo" or a smaller photo.');
    } finally {
      if (!this.gone) this.finalBusy.set(false);
    }
  }

  cancel(): void {
    if (this.finalBusy()) return;
    this.cancelled.emit();
  }
}
