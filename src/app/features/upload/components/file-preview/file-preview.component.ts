// ============================================================================
// EliteFiles | File preview — "this is what the print shop will print"
// ============================================================================
// What: after Priya picks a file, shows it on a sheet of A4 paper exactly as
//       the server will place it, BEFORE anything is uploaded or locked:
//   - image: paper orientation, 10 mm margin, printed size in cm, sharpness
//     (dpi), and a warning when the photo is too small to fill the page
//   - PDF: the first page and the page count
//   - the purpose stamp ("Only for SIM card · 28 Nov 2026"), drawn live as
//     the user types, with the same size, angle and rows as the server's
//     stamp (backend/src/modules/pdf/stamp/purpose-stamp.ts)
// It also catches problems early, so she does not wait for an upload that
// will fail anyway: a PDF that already has its own password, more than 50
// pages, a damaged file, an image too large to process.
//
// Privacy: everything happens in this browser. The image is shown from a
// local object URL; a PDF is read by pdf.js on this device. Nothing is sent.
//
// How it connects: upload.component.html shows <app-file-preview> instead of
// the plain file row. `problem` tells the page to disable "Protect & Share";
// `removed` clears the chosen file. `scan` (photos only) opens the scan
// editor: crop to the page, flatten, Enhanced / Black & white.
// The layout numbers come from shared/utils/print-layout.ts (a copy of the
// server's rules in backend/src/modules/pdf/convert/print-layout.ts).
// ============================================================================
import {
  Component, ElementRef, computed, effect, input, output, signal, viewChild,
} from '@angular/core';
import { previewLayout, PrintPreviewLayout } from '../../../../shared/utils/print-layout';
import { loadPdfJs, SAFE_PDF_OPTIONS } from '../../../../shared/utils/pdfjs-loader';
import { stampGeometry, textWidthAt1pt } from '../../../../shared/utils/purpose-stamp';

/** Same limits as the server (backend/src/modules/pdf/pdf-limits.ts). */
const MAX_PDF_PAGES = 50;
const MAX_IMAGE_PIXELS = 100_000_000;

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

type PreviewState = 'loading' | 'ready' | 'error';

@Component({
  selector: 'app-file-preview',
  standalone: true,
  template: `
    <section class="preview card pop" aria-label="Print preview">
      <!-- The sheet of paper -->
      <div class="stage">
        <div class="sheet"
             [class.sheet--landscape]="isImage() && layout()?.landscape"
             [style.aspect-ratio]="sheetRatio()"
             role="img"
             [attr.aria-label]="sheetLabel()">
          @if (state() === 'loading') {
            <span class="sheet__wait skeleton" aria-hidden="true"></span>
          }
          @if (isImage() && imageUrl(); as src) {
            @if (layout(); as l) {
              <span class="sheet__margin" aria-hidden="true"></span>
              <img class="sheet__img" [src]="src" alt=""
                   [style.left.%]="l.leftPct" [style.top.%]="l.topPct"
                   [style.width.%]="l.widthPct" [style.height.%]="l.heightPct" />
            }
          }
          <canvas #pdfCanvas class="sheet__pdf" [hidden]="isImage() || state() !== 'ready'" aria-hidden="true"></canvas>
          <!-- Purpose stamp preview (the server draws the same into the PDF) -->
          @if (stamp(); as label) {
            @if (state() === 'ready') {
              @for (top of stampRows(); track top) {
                <span class="stamp" aria-hidden="true" [style.top.%]="top" [style.font-size]="stampFont()">{{ label }}</span>
              }
            }
          }
          @if (state() === 'error') {
            <span class="sheet__bad" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M12 3l10 18H2L12 3z" /><path d="M12 10v5M12 18v.01" /></svg>
            </span>
          }
        </div>
        @if (pageCount() > 1) {
          <span class="stage__pages">Page 1 of {{ pageCount() }}</span>
        } @else if (pageNo()) {
          <span class="stage__pages">Page {{ pageNo() }} of {{ pageTotal() }}</span>
        }
      </div>

      <!-- What will happen to it -->
      <div class="info">
        <div class="info__top">
          <div class="info__file">
            <p class="info__name" [title]="file().name">{{ pageNo() ? 'Page ' + pageNo() + ' · ' : '' }}{{ file().name }}</p>
            <p class="info__meta">{{ sizeText() }} · {{ isImage() ? 'Image, becomes a PDF' : 'PDF, kept as it is' }}</p>
          </div>
          <button type="button" class="icon-btn info__remove" (click)="removed.emit()" [attr.aria-label]="pageNo() ? 'Remove page ' + pageNo() : 'Remove this file'">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        @if (state() === 'ready') {
          <ul class="facts" aria-label="How it will print">
            @if (isImage() && layout(); as l) {
              <li class="fact">A4 {{ l.landscape ? 'landscape' : 'portrait' }}</li>
              <li class="fact">Prints {{ l.widthCm.toFixed(1) }} × {{ l.heightCm.toFixed(1) }} cm</li>
              <li class="fact" [class.fact--good]="l.dpi >= 250">
                {{ l.dpi >= 250 ? 'Sharp' : 'Good' }} · {{ l.dpi }} dpi
              </li>
            } @else {
              <li class="fact">{{ pageCount() }} {{ pageCount() === 1 ? 'page' : 'pages' }}</li>
              <li class="fact fact--good">Original quality</li>
            }
          </ul>
          @if (isImage()) {
            <button type="button" class="scan-btn" (click)="scan.emit()">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><path d="M8 9h8M8 12h8M8 15h5" /></svg>
              <span>{{ scanned() ? 'Adjust scan' : 'Crop & enhance' }}<small>{{ scanned() ? 'Corners, look, turn' : 'Scanner look: flat page, white paper, sharp text' }}</small></span>
            </button>
          }
          @if (isImage() && layout()?.shrunk) {
            <p class="note note--warn">
              Small image: it prints smaller so it stays sharp. For a full page, use a bigger photo or a scan.
            </p>
          }
        }

        @if (problemText(); as p) {
          <p class="note note--bad" role="alert">{{ p }}</p>
        }
        @if (stampTooBig()) {
          <p class="note note--warn">This page is too small for that purpose text. Shorten the purpose or turn the stamp off.</p>
        }
        @if (softNote(); as n) {
          <p class="note note--warn">{{ n }}</p>
        }

        <p class="privacy">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
          Preview made on this device. Nothing is uploaded until you press Protect &amp; Share.
        </p>
      </div>
    </section>
  `,
  styles: [`
    :host { display: block; }
    svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

    .preview { display: grid; grid-template-columns: 1fr; gap: 18px; padding: 18px; }

    /* ── Paper ── */
    .stage { display: flex; flex-direction: column; align-items: center; gap: 8px; }
    .sheet {
      position: relative;
      container-type: inline-size; /* stamp font is sized in cqw (page width) */
      width: min(100%, 230px);
      aspect-ratio: 210 / 297;
      background: var(--color-paper);
      border-radius: 4px;
      box-shadow: 0 18px 40px rgb(var(--shadow-rgb) / 0.42), 0 2px 6px rgb(var(--shadow-rgb) / 0.3), 0 0 0 1px rgb(var(--fg-rgb) / 0.06);
      overflow: hidden;
      transform: perspective(900px) rotateX(4deg);
      transform-origin: 50% 100%;
      transition: transform var(--dur-base, 0.3s) var(--ease-out);
    }
    .sheet--landscape { width: min(100%, 300px); }
    .sheet:hover { transform: none; }
    /* faint dashed line where the 10 mm margin is */
    .sheet__margin {
      position: absolute;
      inset: calc(10 / 210 * 100%) calc(10 / 210 * 100%);
      border: 1px dashed rgb(var(--accent-rgb) / 0.28);
      border-radius: 2px;
      pointer-events: none;
    }
    .sheet--landscape .sheet__margin { inset: calc(10 / 210 * 100%) calc(10 / 297 * 100%); }
    .sheet__img { position: absolute; object-fit: fill; image-rendering: auto; user-select: none; }
    .sheet__pdf { display: block; width: 100%; height: 100%; }
    .sheet__wait { position: absolute; inset: 0; border-radius: 0; }
    .sheet__bad {
      position: absolute; inset: 0; display: grid; place-items: center;
      color: var(--color-danger);
      background: rgb(var(--danger-rgb) / 0.06);
    }
    .sheet__bad svg { width: 40px; height: 40px; }
    .stage__pages { font-size: 0.75rem; color: var(--color-text-muted); }

    /* Purpose stamp: same look as the PDF stamp (red ink, 26% text, 22% border,
       30 degrees, Helvetica Bold), so the preview matches the print */
    .stamp {
      position: absolute;
      left: 50%;
      transform: translate(-50%, -50%) rotate(-30deg);
      white-space: nowrap;
      font-family: Helvetica, Arial, sans-serif;
      font-weight: 700;
      line-height: 1;
      padding: 0.45em 0.6em;
      color: rgb(var(--stamp-ink-rgb) / 0.26);
      border: max(1px, 0.07em) solid rgb(var(--stamp-ink-rgb) / 0.22);
      pointer-events: none;
      user-select: none;
    }

    /* ── Info ── */
    .info { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    .info__top { display: flex; align-items: flex-start; gap: 10px; }
    .info__file { flex: 1; min-width: 0; }
    .info__name { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .info__meta { font-size: 0.82rem; color: var(--color-text-secondary); margin-top: 2px; }
    .info__remove { flex-shrink: 0; margin: -6px -6px 0 0; }
    .info__remove svg { stroke-width: 2.4; }

    .facts { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; }
    .fact {
      font-size: 0.78rem;
      font-weight: 600;
      padding: 5px 10px;
      border-radius: 999px;
      color: var(--color-text-secondary);
      background: rgb(var(--accent-rgb) / 0.12);
      border: 1px solid var(--color-border);
    }
    .fact--good {
      color: var(--color-success-bright);
      background: rgb(var(--success-rgb) / 0.12);
      border-color: rgb(var(--success-rgb) / 0.3);
    }

    .note { font-size: 0.85rem; line-height: 1.45; padding: 10px 12px; border-radius: var(--radius-md); }
    .scan-btn {
      display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 8px 14px;
      border-radius: var(--radius-md); border: 1px solid var(--color-border-accent);
      background: rgb(var(--accent-rgb) / 0.12); color: var(--color-text-primary);
      font-size: 0.9rem; font-weight: 700; text-align: left;
    }
    .scan-btn svg { flex: none; color: var(--color-accent-bright); }
    .scan-btn span { display: grid; gap: 1px; }
    .scan-btn small { font-size: 0.74rem; font-weight: 500; color: var(--color-text-muted); }
    .scan-btn:focus-visible { outline: 2px solid var(--color-accent-bright); outline-offset: 2px; }
    .note--warn { color: var(--color-pro-light); background: rgb(var(--pro-rgb) / 0.1); border: 1px solid rgb(var(--pro-rgb) / 0.28); }
    .note--bad { color: var(--color-danger-soft); background: rgb(var(--danger-rgb) / 0.14); border: 1px solid rgb(var(--danger-rgb) / 0.35); }

    .privacy { display: flex; gap: 8px; align-items: flex-start; font-size: 0.78rem; color: var(--color-text-muted); line-height: 1.4; }
    .privacy svg { width: 15px; height: 15px; flex-shrink: 0; margin-top: 1px; color: var(--color-success-bright); }

    @media (min-width: 640px) {
      .preview { grid-template-columns: auto 1fr; align-items: center; gap: 24px; padding: 22px; }
      .sheet { width: 200px; }
      .sheet--landscape { width: 260px; }
    }
  `],
})
export class FilePreviewComponent {
  /** The file Priya picked (never uploaded by this component). */
  file = input.required<File>();
  /** Emits a blocking problem (upload would fail) or null when all is fine. */
  problem = output<string | null>();
  /** "Remove this file" pressed. */
  removed = output<void>();
  /** "Crop & enhance" pressed (photos only). */
  scan = output<void>();
  /** True when this file is already a scan (button says "Adjust scan"). */
  scanned = input(false);
  /** Multi-page scan: which page this is (1-based) and how many; 0 = not a scan page. */
  pageNo = input(0);
  pageTotal = input(0);
  /** Purpose stamp text to preview ("Only for SIM card · 28 Nov 2026"), or null. */
  stamp = input<string | null>(null);

  private pdfCanvas = viewChild<ElementRef<HTMLCanvasElement>>('pdfCanvas');

  state = signal<PreviewState>('loading');
  problemText = signal<string | null>(null);
  // A note that does NOT block the upload (the preview failed, not the file)
  softNote = signal<string | null>(null);
  imageUrl = signal<string | null>(null);
  layout = signal<PrintPreviewLayout | null>(null);
  pageCount = signal(0);
  // Shape of the sheet: A4 for images; the PDF's own first-page shape for PDFs
  private pdfRatio = signal<string | null>(null);
  // Size of the PDF's first page in points (for the stamp size), as seen
  private pdfSize = signal<{ w: number; h: number } | null>(null);

  /** Page size in points as the reader sees it (A4 for images). */
  private pageSize = computed(() => {
    if (!this.isImage()) return this.pdfSize() ?? { w: 595.28, h: 841.89 };
    return this.layout()?.landscape ? { w: 841.89, h: 595.28 } : { w: 595.28, h: 841.89 };
  });

  /** The server's stamp layout for this page (stampGeometry), or null when
   *  the stamp does not fit (the server would refuse: shown as a note). */
  private stampGeo = computed(() => {
    const label = this.stamp();
    if (!label) return null;
    const { w, h } = this.pageSize();
    return stampGeometry(w, h, textWidthAt1pt(label));
  });

  /** Row centres in % from the top of the sheet. */
  stampRows = computed(() => {
    const geo = this.stampGeo();
    const { h } = this.pageSize();
    return geo ? geo.rowOffsets.map(off => 50 - (off / h) * 100) : [];
  });

  /** Font size in cqw (% of the sheet width). */
  stampFont = computed(() => {
    const geo = this.stampGeo();
    return geo ? `${(geo.fontSize / this.pageSize().w) * 100}cqw` : '0';
  });

  /** true when a stamp is wanted but does not fit this page. */
  stampTooBig = computed(() => !!this.stamp() && this.state() === 'ready' && !this.stampGeo());

  isImage = computed(() => IMAGE_TYPES.includes(this.file().type));
  sheetRatio = computed(() => {
    if (!this.isImage()) return this.pdfRatio() ?? '210 / 297';
    return this.layout()?.landscape ? '297 / 210' : '210 / 297';
  });
  sizeText = computed(() => {
    const kb = this.file().size / 1024;
    return kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(kb))} KB`;
  });
  sheetLabel = computed(() => {
    const l = this.layout();
    if (this.isImage() && l) {
      return `Print preview: A4 ${l.landscape ? 'landscape' : 'portrait'}, image ${l.widthCm.toFixed(1)} by ${l.heightCm.toFixed(1)} centimetres`;
    }
    return this.pageCount() ? `Print preview: first page of ${this.pageCount()}` : 'Print preview';
  });

  // Each new file gets a number; a slow preview of an older file is ignored
  private run = 0;

  constructor() {
    // Rebuild the preview whenever the file changes; clean up the old one
    effect((onCleanup) => {
      const f = this.file();
      const run = ++this.run;
      this.reset();
      let url: string | null = null;
      let destroyPdf: (() => void) | null = null;

      if (IMAGE_TYPES.includes(f.type)) {
        url = URL.createObjectURL(f);
        this.previewImage(url, run);
      } else {
        this.previewPdf(f, run).then(d => { destroyPdf = d; });
      }

      onCleanup(() => {
        this.run++; // stop anything still running for this file
        if (url) URL.revokeObjectURL(url);
        destroyPdf?.();
      });
    });
  }

  /** Clears the previous file's preview state. */
  private reset(): void {
    this.state.set('loading');
    this.problemText.set(null);
    this.softNote.set(null);
    this.imageUrl.set(null);
    this.layout.set(null);
    this.pageCount.set(0);
    this.pdfRatio.set(null);
    this.pdfSize.set(null);
    this.problem.emit(null);
  }

  /** Marks the preview as failed and tells the page to block the upload. */
  private fail(run: number, text: string): void {
    if (run !== this.run) return;
    this.state.set('error');
    this.problemText.set(text);
    this.problem.emit(text);
  }

  /**
   * What: loads the image from the local object URL to learn its upright size
   * (browsers apply the photo's rotation flag, like the server does), then
   * computes the print layout.
   */
  private previewImage(url: string, run: number): void {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (run !== this.run) return;
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (!w || !h) { this.fail(run, 'This image could not be read. Try another photo.'); return; }
      if (w * h > MAX_IMAGE_PIXELS) {
        this.fail(run, 'This image is too large (over 100 megapixels). Use a smaller photo.');
        return;
      }
      this.layout.set(previewLayout(w, h));
      this.imageUrl.set(url);
      this.state.set('ready');
    };
    img.onerror = () => this.fail(run, 'This image could not be read. It may be damaged; try another photo.');
    img.src = url;
  }

  /**
   * What: reads the PDF with pdf.js on this device, renders page 1 into the
   * sheet and counts the pages. Returns a function that frees pdf.js memory.
   */
  private async previewPdf(f: File, run: number): Promise<(() => void) | null> {
    let doc: import('pdfjs-dist').PDFDocumentProxy | null = null;
    try {
      const [lib, data] = await Promise.all([loadPdfJs(), f.arrayBuffer()]);
      if (run !== this.run) return null;
      const task = lib.getDocument({ data, ...SAFE_PDF_OPTIONS });
      try {
        doc = await task.promise;
      } catch (err) {
        await task.destroy().catch(() => {});
        if (run !== this.run) return null;
        const name = (err as { name?: string })?.name;
        if (name === 'PasswordException') {
          this.fail(run, 'This PDF already has its own password. Remove it first, then upload it here.');
        } else if (name === 'InvalidPDFException') {
          this.fail(run, 'This PDF could not be read. It may be damaged.');
        } else {
          // pdf.js itself failed (worker did not start, out of memory…).
          // That says nothing about the file; the server still checks it.
          this.state.set('error');
          this.softNote.set('Preview not available right now. You can still share this file.');
        }
        return null;
      }
      if (run !== this.run) { doc.destroy(); return null; }

      // A PDF with only copy/print restrictions opens without a password but
      // is still encrypted inside, and the server refuses to lock it again
      // (PDF_ENCRYPTED). pdf.js reports that as EncryptFilterName.
      const meta = await doc.getMetadata().catch(() => null);
      if (run !== this.run) { doc.destroy(); return null; }
      if ((meta?.info as { EncryptFilterName?: string } | undefined)?.EncryptFilterName) {
        this.fail(run, 'This PDF has security restrictions. Save it again without them (for example Print > Save as PDF), then upload that copy.');
      }

      this.pageCount.set(doc.numPages);
      if (doc.numPages > MAX_PDF_PAGES) {
        this.fail(run, `This PDF has ${doc.numPages} pages. The limit is ${MAX_PDF_PAGES}.`);
      }

      // Render page 1 sharp enough for the sheet (about 260 CSS px wide)
      const page = await doc.getPage(1);
      if (run !== this.run) { doc.destroy(); return null; }
      const base = page.getViewport({ scale: 1 });
      this.pdfRatio.set(`${base.width} / ${base.height}`);
      this.pdfSize.set({ w: base.width, h: base.height }); // points, rotation applied
      const canvas = this.pdfCanvas()?.nativeElement;
      if (canvas) {
        const scale = (260 * Math.min(window.devicePixelRatio || 1, 2)) / base.width;
        const viewport = page.getViewport({ scale });
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
      }
      if (run !== this.run) { doc.destroy(); return null; }
      if (this.state() !== 'error') this.state.set('ready');

      const finished = doc;
      return () => {
        finished.destroy();
        const c = this.pdfCanvas()?.nativeElement;
        if (c) { c.width = 0; c.height = 0; }
      };
    } catch {
      // The preview itself failed (e.g. pdf.js did not download). That says
      // nothing about the file, so the upload stays allowed.
      doc?.destroy();
      if (run === this.run) {
        this.state.set('error');
        this.softNote.set('Preview not available right now. You can still share this file.');
      }
      return null;
    }
  }
}
