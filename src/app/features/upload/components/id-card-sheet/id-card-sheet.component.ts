// ============================================================================
// EliteFiles | ID card sheet — "Aadhaar on one page" picker + print preview
// ============================================================================
// What: two photo slots (FRONT and BACK of an ID card), each with a turn
//       button (↻) and a remove button (✕), and next to them the A4 sheet
//       exactly as the server will build it: both sides at the real card
//       size (85.6 × 54 mm), dashed cut lines, FRONT/BACK labels, and the
//       purpose stamp across each card.
// Checks (shown before anything is uploaded):
//   - a photo that is not a JPG/PNG/WEBP, too big (> 10 MB / 100 MP) or
//     unreadable → blocks "Protect & Share" (`problem` output)
//   - a photo too small to print sharp at card size (< 150 dpi) → warning
//   - a photo whose shape is far from a card (not cropped to the edges) →
//     tip: crop it with the phone's scanner so the card prints at real size
//   - a purpose too long for a card → warning (the server would refuse)
// Take photo: on phones and tablets each empty slot has "Take photo"
//   (opens the back camera at once) and "Choose" (gallery / files). A photo
//   over 10 MB is made smaller on the phone (shared/utils/camera-photo.ts).
// Scan: a camera photo opens the scan editor (shared/scan) in card mode: the
//   card's corners are found, the photo is flattened to the exact card shape
//   (so it prints at real size) and cleaned. "Crop" on a filled slot opens
//   it for any photo; it always starts again from the ORIGINAL photo.
// Privacy: everything happens in this browser; photos are only shown from
//   local object URLs. Nothing is uploaded until "Protect & Share".
// How it connects: upload.component.html shows it in ID-card mode. It reads
//   and writes the upload state signals (selectedFile = FRONT, backFile,
//   frontTurn, backTurn). Layout numbers: shared/utils/id-card-layout.ts
//   (copy of the server's id-card.service.ts).
// ============================================================================
import { Component, DestroyRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { selectedFile, backFile, frontTurn, backTurn, QuarterTurn } from '../../../../state/upload/upload.state';
import { cardBoxes, CARD_W, CARD_H, SHEET_W } from '../../../../shared/utils/id-card-layout';
import { stampGeometry, textWidthAt1pt } from '../../../../shared/utils/purpose-stamp';
import { fitPhotoToLimit, isHeic, isPhoneOrTablet, UPLOAD_MAX_BYTES } from '../../../../shared/utils/camera-photo';
import { ScanEditorComponent } from '../../../../shared/scan/scan-editor.component';
import { ScanChoice } from '../../../../shared/scan/scan-image';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = UPLOAD_MAX_BYTES;
const MAX_PIXELS = 100_000_000;
const CARD_RATIO = CARD_W / CARD_H;          // ≈ 1.586
const MIN_DPI = 150;
const PREVIEW_LONG_SIDE = 700;               // px of the on-screen preview image

type Side = 'front' | 'back';

/** What the page knows about one side after loading it in the browser. */
interface SideView {
  url: string;          // rotated preview image (object URL)
  width: number;        // upright + turned pixel size of the real photo
  height: number;
}

@Component({
  selector: 'app-id-card-sheet',
  standalone: true,
  imports: [ScanEditorComponent],
  template: `
    @if (scanning(); as sc) {
      <app-scan-editor [file]="sc.file" [initial]="sc.initial" kind="card"
                       (done)="onScanDone(sc.side, sc.file, $event)" (cancelled)="scanning.set(null)" />
    }
    <section class="idc card pop" aria-label="ID card on one page">
      <!-- ── The two photo slots ── -->
      <div class="slots">
        @for (side of sides; track side) {
          <div class="slot">
            <p class="slot__label">{{ side === 'front' ? 'Front' : 'Back' }}</p>
            @if (fileOf(side); as f) {
              <div class="slot__file">
                <span class="slot__thumb" [title]="f.name" aria-hidden="true">
                  @if (view(side); as v) { <img [src]="v.url" alt="" /> }
                </span>
                <div class="slot__acts">
                <button type="button" class="icon-btn" (click)="openScan(side)"
                        [attr.aria-label]="'Crop and enhance the ' + side + ' photo'">
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><rect x="8" y="9" width="8" height="6" rx="1" /></svg>
                </button>
                <button type="button" class="icon-btn" (click)="turn(side)"
                        [attr.aria-label]="'Turn the ' + side + ' photo a quarter turn'">
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>
                </button>
                <button type="button" class="icon-btn" (click)="remove(side)"
                        [attr.aria-label]="'Remove the ' + side + ' photo'">
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
                </div>
              </div>
            } @else if (busy[side]()) {
              <p class="slot__busy" role="status">Getting the photo ready…</p>
            } @else if (canTakePhoto) {
              <!-- Phone / tablet: camera first, gallery second -->
              <div class="slot__duo">
                <label class="slot__btn slot__btn--camera">
                  <input type="file" accept="image/*" capture="environment"
                         (change)="pick(side, $event, true)"
                         [attr.aria-label]="'Take a photo of the ' + side + ' of the card'" />
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13.5" r="3.5" /></svg>
                  <span>Take photo</span>
                </label>
                <label class="slot__btn">
                  <input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                         (change)="pick(side, $event)"
                         [attr.aria-label]="'Choose a photo of the ' + side + ' of the card'" />
                  <span>Choose</span>
                </label>
              </div>
            } @else {
              <label class="slot__pick">
                <input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                       (change)="pick(side, $event)"
                       [attr.aria-label]="'Choose a photo of the ' + side + ' of the card'" />
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M7 10h6M7 14h4" /><circle cx="17" cy="12" r="1.6" /></svg>
                <span>Add {{ side }} photo</span>
              </label>
            }
          </div>
        }
        @if (canTakePhoto && (!fileOf('front') || !fileOf('back'))) {
          <p class="photo-tip">
            Photo tip: lay the card on a dark table, hold the phone straight above it, fill the frame and avoid light reflections.
          </p>
        }
      </div>

      <!-- ── The A4 sheet, as it will print ── -->
      <div class="stage">
        <div class="sheet" role="img" [attr.aria-label]="sheetLabel()">
          @for (side of sides; track side) {
            @let box = boxes[side];
            <span class="card-label" aria-hidden="true"
                  [style.left.%]="box.leftPct" [style.top]="'calc(' + box.topPct + '% - 1.9cqw)'">{{ side === 'front' ? 'FRONT' : 'BACK' }}</span>
            <div class="card-box"
                 [style.left.%]="box.leftPct" [style.top.%]="box.topPct"
                 [style.width.%]="box.widthPct" [style.height.%]="box.heightPct">
              @if (view(side); as v) {
                <img class="card-img" [src]="v.url" alt="" />
              } @else {
                <span class="card-empty">{{ side === 'front' ? 'Front' : 'Back' }}</span>
              }
              @if (stamp() && stampFont()) {
                <span class="stamp" aria-hidden="true" [style.font-size]="stampFont()">{{ stamp() }}</span>
              }
            </div>
          }
          <span class="hint" aria-hidden="true" [style.top]="'calc(' + (boxes.back.topPct + boxes.back.heightPct) + '% + 1.2cqw)'">
            Cut along the dashed lines · actual card size 85.6 × 54 mm
          </span>
        </div>
      </div>

      <div class="info">
        <ul class="facts" aria-label="How it will print">
          <li class="fact">A4 · both sides on one page</li>
          <li class="fact fact--good">Real card size 85.6 × 54 mm</li>
          <li class="fact">Cut lines included</li>
        </ul>
        @for (w of warnings(); track w) {
          <p class="note note--warn">{{ w }}</p>
        }
        @if (problemText(); as p) {
          <p class="note note--bad" role="alert">{{ p }}</p>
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
    .idc { display: grid; gap: 18px; padding: 18px; }

    /* ── Slots ── */
    .slots { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .slot { min-width: 0; }
    .slot__label { font-size: 0.75rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--color-text-muted); margin-bottom: 6px; }
    .slot__pick {
      position: relative;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
      min-height: 88px; padding: 10px;
      border: 1.5px dashed var(--color-border-strong);
      border-radius: var(--radius-md);
      background: rgb(var(--fg-rgb) / 0.03);
      color: var(--color-text-secondary);
      font-size: 0.82rem; font-weight: 600; text-align: center;
      cursor: pointer;
      transition: border-color var(--transition-fast), background var(--transition-fast);
    }
    .slot__pick:hover { border-color: var(--color-border-accent); background: rgb(var(--accent-rgb) / 0.08); }
    .slot__pick:focus-within { outline: 2px solid var(--color-accent-bright); outline-offset: 2px; }
    .slot__pick input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
    .slot__pick svg { color: var(--color-accent-bright); }
    .slot__file {
      display: grid; gap: 4px;
      min-height: 88px; padding: 6px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      background: rgb(var(--fg-rgb) / 0.04);
    }
    .slot__thumb { position: relative; width: 100%; aspect-ratio: 85.6 / 53.98; max-height: 96px; border-radius: 4px; overflow: hidden; background: var(--color-paper); }
    .slot__thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
    .slot__acts { display: flex; justify-content: space-between; }
    .slot__file .icon-btn { flex: none; width: 40px; height: 40px; }
    /* Phone / tablet: "Take photo" + "Choose" stacked in the slot */
    .slot__duo { display: grid; gap: 6px; min-height: 88px; }
    .slot__btn {
      position: relative;
      display: flex; align-items: center; justify-content: center; gap: 6px;
      min-height: 41px; padding: 0 8px;
      border: 1px solid var(--color-border-strong);
      border-radius: var(--radius-md);
      background: rgb(var(--fg-rgb) / 0.03);
      color: var(--color-text-secondary);
      font-size: 0.82rem; font-weight: 700;
      cursor: pointer;
    }
    .slot__btn--camera { border-color: var(--color-border-accent); background: rgb(var(--accent-rgb) / 0.12); color: var(--color-text-primary); }
    .slot__btn--camera svg { color: var(--color-accent-bright); flex: none; }
    .slot__btn:active { transform: scale(0.98); }
    .slot__btn:focus-within { outline: 2px solid var(--color-accent-bright); outline-offset: 2px; }
    .slot__btn input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
    .slot__busy {
      display: grid; place-items: center; min-height: 88px; padding: 10px;
      border: 1px solid var(--color-border); border-radius: var(--radius-md);
      font-size: 0.8rem; color: var(--color-text-secondary); text-align: center;
    }
    .photo-tip { grid-column: 1 / -1; font-size: 0.78rem; line-height: 1.45; color: var(--color-text-muted); }

    /* ── Sheet ── */
    .stage { display: flex; justify-content: center; }
    .sheet {
      position: relative;
      container-type: inline-size;
      width: min(100%, 260px);
      aspect-ratio: 210 / 297;
      background: var(--color-paper);
      border-radius: 4px;
      box-shadow: 0 18px 40px rgb(var(--shadow-rgb) / 0.42), 0 2px 6px rgb(var(--shadow-rgb) / 0.3), 0 0 0 1px rgb(var(--fg-rgb) / 0.06);
      overflow: hidden;
    }
    /* Grey cut lines and labels are ink on PAPER: same in every theme
       (tokens --paper-line-rgb / --paper-ink-rgb match the server's PDF) */
    .card-box {
      position: absolute;
      display: grid; place-items: center;
      border: 1px dashed rgb(var(--paper-line-rgb));
      overflow: hidden;
    }
    /* contain = the server's drawImage fit: the whole photo, never cropped.
       Pinned to the box edges: inside a grid cell height:100% would grow
       with the photo and the overflow would crop it. */
    .card-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
    .card-empty { font-size: 3.2cqw; font-weight: 700; color: rgb(var(--paper-line-rgb) / 0.7); letter-spacing: 0.08em; text-transform: uppercase; }
    .card-label, .hint { position: absolute; font-family: Helvetica, Arial, sans-serif; color: rgb(var(--paper-ink-rgb)); white-space: nowrap; line-height: 1; }
    .card-label { font-size: 1.2cqw; }
    .hint { left: 50%; transform: translateX(-50%); font-size: 1.2cqw; }
    .stamp {
      position: absolute; left: 50%; top: 50%;
      transform: translate(-50%, -50%) rotate(-30deg);
      white-space: nowrap; line-height: 1;
      font-family: Helvetica, Arial, sans-serif; font-weight: 700;
      padding: 0.45em 0.6em;
      color: rgb(var(--stamp-ink-rgb) / 0.26);
      border: max(1px, 0.07em) solid rgb(var(--stamp-ink-rgb) / 0.22);
      pointer-events: none;
    }

    /* ── Info ── */
    .info { display: flex; flex-direction: column; gap: 10px; }
    .facts { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; }
    .fact { font-size: 0.78rem; font-weight: 600; padding: 5px 10px; border-radius: 999px; color: var(--color-text-secondary); background: rgb(var(--accent-rgb) / 0.12); border: 1px solid var(--color-border); }
    .fact--good { color: var(--color-success-bright); background: rgb(var(--success-rgb) / 0.12); border-color: rgb(var(--success-rgb) / 0.3); }
    .note { font-size: 0.85rem; line-height: 1.45; padding: 10px 12px; border-radius: var(--radius-md); }
    .note--warn { color: var(--color-pro-light); background: rgb(var(--pro-rgb) / 0.1); border: 1px solid rgb(var(--pro-rgb) / 0.28); }
    .note--bad { color: var(--color-danger-soft); background: rgb(var(--danger-rgb) / 0.14); border: 1px solid rgb(var(--danger-rgb) / 0.35); }
    .privacy { display: flex; gap: 8px; align-items: flex-start; font-size: 0.78rem; color: var(--color-text-muted); line-height: 1.4; }
    .privacy svg { width: 15px; height: 15px; flex-shrink: 0; margin-top: 1px; color: var(--color-success-bright); }

    @media (min-width: 640px) {
      .idc { grid-template-columns: 1fr auto; grid-template-areas: "slots stage" "info stage"; align-items: start; column-gap: 24px; }
      .slots { grid-area: slots; }
      .stage { grid-area: stage; }
      .info { grid-area: info; }
      .sheet { width: 220px; }
    }
  `],
})
export class IdCardSheetComponent {
  /** Purpose stamp text to preview on each card, or null. */
  stamp = input<string | null>(null);
  /** Blocking problem (upload would fail) or null. */
  problem = output<string | null>();

  readonly sides: readonly Side[] = ['front', 'back'];
  readonly boxes = cardBoxes();

  private views = { front: signal<SideView | null>(null), back: signal<SideView | null>(null) };
  private errors = { front: signal<string | null>(null), back: signal<string | null>(null) };
  /** True while a big photo for that side is being made smaller on the device. */
  readonly busy = { front: signal(false), back: signal(false) };
  /** "Take photo" buttons only where they open the camera (phones, tablets). */
  readonly canTakePhoto = isPhoneOrTablet();
  // Set when the sheet leaves the page (switch to Document while a photo is shrinking)
  private gone = false;
  /** The photo open in the scan editor (which side, the photo, earlier choice). */
  scanning = signal<{ side: Side; file: File; initial: ScanChoice | null } | null>(null);
  /** Per side: the ORIGINAL photo behind a scan, so "Crop" never scans a scan. */
  private scans = {
    front: signal<{ original: File; choice: ScanChoice } | null>(null),
    back: signal<{ original: File; choice: ScanChoice } | null>(null),
  };

  // A purpose too long for a card blocks the upload (the server refuses it)
  private stampProblem = computed(() =>
    this.stamp() && !this.stampFont() ? 'The purpose is too long to fit on the card. Shorten it, or turn the stamp off.' : null);
  problemText = computed(() => this.errors.front() ?? this.errors.back() ?? this.stampProblem());

  constructor() {
    // Rebuild a side's preview whenever its photo or turn changes
    for (const side of this.sides) {
      effect((onCleanup) => {
        const file = this.fileOf(side);
        const turn = this.turnOf(side);
        const run = { live: true };
        this.views[side].set(null);
        this.errors[side].set(null);
        let url: string | null = null;
        if (file) {
          this.render(file, turn).then(v => {
            if (!run.live) { URL.revokeObjectURL(v.url); return; }
            url = v.url;
            this.views[side].set(v);
          }).catch((msg: string) => {
            if (run.live) this.errors[side].set(`${side === 'front' ? 'Front' : 'Back'} photo: ${msg}`);
          });
        }
        onCleanup(() => {
          run.live = false;
          if (url) URL.revokeObjectURL(url);
        });
      });
    }
    // Tell the upload page about blocking problems
    effect(() => this.problem.emit(this.problemText()));
    inject(DestroyRef).onDestroy(() => { this.gone = true; this.problem.emit(null); });
  }

  fileOf(side: Side): File | null {
    return side === 'front' ? selectedFile() : backFile();
  }
  private turnOf(side: Side): QuarterTurn {
    return side === 'front' ? frontTurn() : backTurn();
  }
  view(side: Side): SideView | null {
    return this.views[side]();
  }

  /**
   * A photo was chosen or taken in a slot (type and size checked here first).
   * @param scan true for "Take photo": the photo goes to the scan editor
   *             first (it handles big photos itself)
   */
  async pick(side: Side, e: Event, scan = false): Promise<void> {
    const input = e.target as HTMLInputElement;
    const picked = input.files?.[0];
    input.value = '';
    if (!picked || this.busy[side]()) return;
    const name = side === 'front' ? 'Front' : 'Back';
    if (!IMAGE_TYPES.includes(picked.type)) {
      this.errors[side].set(isHeic(picked)
        ? `${name} photo: HEIC photos are not supported yet. On iPhone choose Settings › Camera › Formats › "Most Compatible", or send a JPG.`
        : `${name} photo: use a JPG, PNG or WEBP photo (not a PDF).`);
      return;
    }
    this.errors[side].set(null);
    if (scan) { this.scanning.set({ side, file: picked, initial: null }); return; }
    // A big photo (50 / 108 MP mode) is made smaller here instead of refused
    let file: File | null = picked;
    if (picked.size > MAX_BYTES) {
      this.busy[side].set(true);
      try { file = await fitPhotoToLimit(picked); } finally { this.busy[side].set(false); }
      if (this.gone) return; // the late photo must not land in Document mode
    }
    if (!file || file.size > MAX_BYTES) {
      this.errors[side].set(`${name} photo: larger than 10 MB and could not be made smaller. Use a smaller photo.`);
      return;
    }
    this.scans[side].set(null);
    if (side === 'front') { selectedFile.set(file); frontTurn.set(0); }
    else { backFile.set(file); backTurn.set(0); }
  }

  /** Crop: opens the scan editor on this side's ORIGINAL photo. */
  openScan(side: Side): void {
    const last = this.scans[side]();
    const file = last?.original ?? this.fileOf(side);
    if (file) this.scanning.set({ side, file, initial: last?.choice ?? null });
  }

  /** The editor made the flat card: it replaces the photo in that slot. */
  onScanDone(side: Side, original: File, result: { file: File; choice: ScanChoice }): void {
    this.scanning.set(null);
    if (this.gone) return;
    this.errors[side].set(null);
    this.scans[side].set({ original, choice: result.choice });
    if (side === 'front') { selectedFile.set(result.file); frontTurn.set(0); }
    else { backFile.set(result.file); backTurn.set(0); }
  }

  /** ↻: a quarter turn clockwise (the server turns the real photo the same way). */
  turn(side: Side): void {
    const next = (((this.turnOf(side) + 90) % 360) as QuarterTurn);
    if (side === 'front') frontTurn.set(next); else backTurn.set(next);
  }

  remove(side: Side): void {
    if (side === 'front') { selectedFile.set(null); frontTurn.set(0); }
    else { backFile.set(null); backTurn.set(0); }
    this.errors[side].set(null);
    this.scans[side].set(null);
  }

  /** Purpose stamp size on a card (one row), as % of the sheet width; '' = does not fit. */
  stampFont = computed(() => {
    const label = this.stamp();
    if (!label) return '';
    const geo = stampGeometry(CARD_W, CARD_H, textWidthAt1pt(label), undefined, 1);
    return geo ? `${(geo.fontSize / SHEET_W) * 100}cqw` : '';
  });

  /** Non-blocking advice: low resolution, not cropped to the card, stamp too long. */
  warnings = computed(() => {
    const out: string[] = [];
    for (const side of this.sides) {
      const v = this.views[side]();
      if (!v) continue;
      const name = side === 'front' ? 'Front' : 'Back';
      const scale = Math.min(CARD_W / v.width, CARD_H / v.height); // pt per px
      const dpi = Math.round(72 / scale);
      if (dpi < MIN_DPI) out.push(`${name} photo is small (${dpi} dpi at card size), so it may print blurry. Use a sharper photo.`);
      const ratio = v.width / v.height;
      if (ratio < 1) out.push(`${name} photo is standing up. Press ↻ to turn it so the card lies flat.`);
      else if (Math.abs(ratio - CARD_RATIO) / CARD_RATIO > 0.12) {
        out.push(`${name} photo is not cropped to the card, so the card will print smaller than real size. Press the crop button to fit it to the card's edges.`);
      }
    }
    return out;
  });

  sheetLabel = computed(() => {
    const parts = [this.views.front() ? 'front added' : 'front missing', this.views.back() ? 'back added' : 'back missing'];
    return `Print preview: A4 with both sides of the card at real size, ${parts.join(', ')}`;
  });

  /**
   * What: loads the photo (browsers apply its rotation flag, like the
   * server), turns it by `turn`, and draws a small preview image.
   * Rejects with a short reason when the photo cannot be used.
   */
  private async render(file: File, turn: QuarterTurn): Promise<SideView> {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      throw 'it could not be read. It may be damaged; try another photo.';
    }
    try {
      if (bitmap.width * bitmap.height > MAX_PIXELS) throw 'it is too large (over 100 megapixels).';
      const sideways = turn === 90 || turn === 270;
      const width = sideways ? bitmap.height : bitmap.width;
      const height = sideways ? bitmap.width : bitmap.height;
      const k = Math.min(1, PREVIEW_LONG_SIDE / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * k));
      canvas.height = Math.max(1, Math.round(height * k));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw 'the preview could not be drawn.';
      // Paper first: the server flattens transparent parts onto white
      // (prepareImage .flatten), so a transparent PNG must not preview black
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--color-paper').trim() || 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((turn * Math.PI) / 180);
      ctx.drawImage(bitmap, (-bitmap.width * k) / 2, (-bitmap.height * k) / 2, bitmap.width * k, bitmap.height * k);
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.9));
      if (!blob) throw 'the preview could not be drawn.';
      return { url: URL.createObjectURL(blob), width, height };
    } finally {
      bitmap.close();
    }
  }
}
