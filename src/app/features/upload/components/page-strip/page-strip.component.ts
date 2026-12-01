// ============================================================================
// EliteFiles | Page strip — the pages of a multi-page scan
// ============================================================================
// What: under the print preview, a row of small A4 thumbnails, one per photo
//       (page 1, 2, 3…). Priya taps a page to see it big in the preview above
//       (and crop it, or remove it there), moves it earlier / later, and adds
//       more pages: "Photo" opens the back camera (then the scanner), "Choose"
//       picks one or more photos from the gallery. All pages go to the shop
//       as ONE PDF, one A4 page per photo, in this order.
// Limits: up to 20 pages, 50 MB together (shared/utils/scan-pages.ts, the
//       same numbers as the server).
// Privacy: thumbnails come from local object URLs; nothing is uploaded here.
//
// How it connects: upload.component.html shows it whenever the document is
// made of photos. The page owns the list (state/upload: docPages); this
// component only shows it and reports what Priya did:
//   select(i)        → show page i in the preview
//   move(-1 | +1)    → move the shown page earlier / later
//   added(files)     → photos picked to add as new pages (already checked)
//   photoTaken(file) → a camera photo, to go through the scanner first
// ============================================================================
import { Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { DocPage } from '../../../../state/upload/upload.state';
import { isPhoneOrTablet } from '../../../../shared/utils/camera-photo';
import { MAX_SCAN_PAGES, MAX_SCAN_TOTAL_BYTES, preparePagePhotos, sizeLabel } from '../../../../shared/utils/scan-pages';

@Component({
  selector: 'app-page-strip',
  standalone: true,
  template: `
    <section class="strip card" aria-labelledby="strip-title">
      <div class="strip__head">
        <h2 id="strip-title" class="strip__title">
          {{ pages().length === 1 ? '1 page' : pages().length + ' pages' }}
          <span>· sent as one PDF</span>
        </h2>
        <span class="strip__size" [class.strip__size--over]="tooBig()">{{ size() }}</span>
      </div>

      <ol class="strip__list">
        @for (p of pages(); track p.id; let i = $index) {
          <li>
            <button type="button" class="thumb" [class.thumb--on]="i === current()"
                    (click)="select.emit(i)"
                    [attr.aria-label]="'Show page ' + (i + 1)"
                    [attr.aria-current]="i === current() ? 'true' : null">
              <span class="thumb__paper">
                @if (urls().get(p.file); as src) { <img [src]="src" alt="" /> }
              </span>
              <span class="thumb__no">{{ i + 1 }}</span>
            </button>
          </li>
        }
        @if (pages().length < maxPages) {
          <li class="add">
            @if (canTakePhoto) {
              <label class="add__btn" [class.add__btn--busy]="busy()">
                <input type="file" accept="image/*" capture="environment"
                       (change)="onCamera($event)" [disabled]="busy()"
                       aria-label="Take a photo of the next page" />
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13.5" r="3.5" /></svg>
                <span>Photo</span>
              </label>
            }
            <button type="button" class="add__btn" [class.add__btn--tall]="!canTakePhoto"
                    (click)="openPicker()" [disabled]="busy()"
                    [attr.aria-label]="canTakePhoto ? 'Choose photos to add as pages' : 'Add pages: choose one or more photos'">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              <span>{{ busy() ? 'Wait…' : canTakePhoto ? 'Choose' : 'Add page' }}</span>
            </button>
          </li>
        }
      </ol>

      @if (pages().length > 1) {
        <div class="move" role="group" aria-label="Move the page shown above">
          <button type="button" class="move__btn" (click)="move.emit(-1)" [disabled]="current() === 0">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg> Earlier
          </button>
          <span class="move__where" aria-live="polite">Page {{ current() + 1 }} of {{ pages().length }}</span>
          <button type="button" class="move__btn" (click)="move.emit(1)" [disabled]="current() === pages().length - 1">
            Later <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </button>
        </div>
      } @else {
        <p class="strip__hint">More pages? Add them here and the shop gets one PDF (up to {{ maxPages }} pages).</p>
      }
      @if (tooBig()) {
        <p class="strip__msg" role="alert">These pages are {{ size() }} together. The limit is 50 MB: remove a page, or crop large photos with Crop &amp; enhance.</p>
      }
      @if (message(); as m) {
        <p class="strip__msg" role="alert">{{ m }}</p>
      }
      <input #pickerInput type="file" accept="image/jpeg,image/png,image/webp" multiple hidden (change)="onPicked($event)" />
    </section>
  `,
  styles: [`
    :host { display: block; }
    svg { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
    .strip { display: flex; flex-direction: column; gap: 12px; padding: 16px 18px; }
    .strip__head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
    .strip__title { font-size: 1rem; font-weight: 800; }
    .strip__title span { font-weight: 500; font-size: 0.85rem; color: var(--color-text-secondary); }
    .strip__size { font-size: 0.8rem; color: var(--color-text-muted); white-space: nowrap; }
    .strip__size--over { color: var(--color-danger-soft); font-weight: 700; }

    .strip__list {
      list-style: none;
      display: flex;
      gap: 10px;
      overflow-x: auto;
      padding: 4px 2px 8px;
      scroll-snap-type: x proximity;
    }
    .strip__list > li { flex: none; scroll-snap-align: start; }

    .thumb {
      position: relative;
      display: block;
      width: 64px;
      padding: 0;
      border-radius: 6px;
      outline: 2px solid transparent;
      outline-offset: 2px;
      transition: transform var(--dur-fast, 0.15s) var(--ease-out), outline-color var(--dur-fast, 0.15s);
    }
    .thumb:hover { transform: translateY(-2px); }
    .thumb--on { outline-color: var(--color-accent-bright); }
    .thumb:focus-visible { outline-color: var(--color-accent-bright); }
    .thumb__paper {
      display: grid;
      place-items: center;
      aspect-ratio: 210 / 297;
      padding: 4px;
      border-radius: 4px;
      background: var(--color-paper);
      box-shadow: 0 4px 12px rgb(var(--shadow-rgb) / 0.35);
      overflow: hidden;
    }
    .thumb__paper img { max-width: 100%; max-height: 100%; object-fit: contain; user-select: none; }
    .thumb__no {
      position: absolute;
      left: 50%;
      bottom: -8px;
      transform: translateX(-50%);
      min-width: 22px;
      height: 22px;
      padding: 0 6px;
      display: grid;
      place-items: center;
      border-radius: 999px;
      font-size: 0.72rem;
      font-weight: 800;
      color: var(--color-on-accent);
      background: var(--grad-accent, var(--color-accent));
      box-shadow: 0 2px 6px rgb(var(--shadow-rgb) / 0.35);
    }

    .add { display: flex; flex-direction: column; gap: 6px; }
    .add__btn {
      position: relative;
      width: 64px;
      height: calc(64px * 297 / 210 / 2 - 3px);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      border-radius: 6px;
      border: 1.5px dashed var(--color-border-accent);
      background: rgb(var(--accent-rgb) / 0.08);
      color: var(--color-accent-bright);
      font-size: 0.72rem;
      font-weight: 700;
      cursor: pointer;
    }
    .add__btn--tall { height: calc(64px * 297 / 210); }
    .add__btn svg { width: 18px; height: 18px; }
    .add__btn input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
    .add__btn:disabled, .add__btn--busy { opacity: 0.55; cursor: progress; }
    .add__btn:focus-visible, .add__btn:focus-within { outline: 2px solid var(--color-accent-bright); outline-offset: 2px; }

    .move { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .move__btn {
      display: inline-flex; align-items: center; gap: 4px;
      min-height: 40px; padding: 0 12px;
      border-radius: var(--radius-pill, 999px);
      border: 1px solid var(--color-border-strong);
      font-size: 0.85rem; font-weight: 700;
      color: var(--color-text-primary);
    }
    .move__btn svg { width: 16px; height: 16px; }
    .move__btn:disabled { opacity: 0.4; }
    .move__btn:focus-visible { outline: 2px solid var(--color-accent-bright); outline-offset: 2px; }
    .move__where { font-size: 0.82rem; color: var(--color-text-secondary); }

    .strip__hint { font-size: 0.82rem; color: var(--color-text-muted); }
    .strip__msg {
      font-size: 0.85rem; line-height: 1.45; padding: 10px 12px; border-radius: var(--radius-md);
      color: var(--color-danger-soft); background: rgb(var(--danger-rgb) / 0.14); border: 1px solid rgb(var(--danger-rgb) / 0.35);
    }
  `],
})
export class PageStripComponent {
  /** All pages, in order (owned by the upload page). */
  pages = input.required<DocPage[]>();
  /** Index of the page shown in the preview. */
  current = input(0);

  select = output<number>();
  move = output<number>();
  added = output<File[]>();
  photoTaken = output<File>();

  readonly maxPages = MAX_SCAN_PAGES;
  readonly canTakePhoto = isPhoneOrTablet();
  /** True while picked photos are being checked / made smaller. */
  busy = signal(false);
  /** Why some picked photos were not added (or '' when all were). */
  message = signal('');

  private picker = viewChild<ElementRef<HTMLInputElement>>('pickerInput');
  private gone = false;

  private totalBytes = computed(() => this.pages().reduce((sum, p) => sum + p.file.size, 0));
  size = computed(() => sizeLabel(this.totalBytes()));
  tooBig = computed(() => this.totalBytes() > MAX_SCAN_TOTAL_BYTES);

  // One object URL per page photo; revoked when the page goes away
  private urlMap = new Map<File, string>();
  urls = signal(new Map<File, string>());

  constructor() {
    effect(() => {
      const files = new Set(this.pages().map(p => p.file));
      for (const [f, u] of this.urlMap) {
        if (!files.has(f)) { URL.revokeObjectURL(u); this.urlMap.delete(f); }
      }
      for (const f of files) {
        if (!this.urlMap.has(f)) this.urlMap.set(f, URL.createObjectURL(f));
      }
      this.urls.set(new Map(this.urlMap));
    });
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      for (const u of this.urlMap.values()) URL.revokeObjectURL(u);
      this.urlMap.clear();
    });
  }

  /** "Choose" / "Add page": opens the photo picker (several allowed). */
  openPicker(): void {
    if (!this.busy()) this.picker()?.nativeElement?.click();
  }

  /** "Photo": a camera picture of the next page → the scanner first. */
  async onCamera(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const { files, error } = await this.check([file]);
    if (files[0]) this.photoTaken.emit(files[0]);
    this.message.set(error);
  }

  /** "Choose" / "Add page": one or more photos from the gallery or disk. */
  async onPicked(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const picked = Array.from(input.files ?? []);
    input.value = '';
    if (!picked.length) return;
    const room = MAX_SCAN_PAGES - this.pages().length;
    const { files, error } = await this.check(picked.slice(0, room));
    if (files.length) this.added.emit(files);
    this.message.set(picked.length > room
      ? `A scan can have up to ${MAX_SCAN_PAGES} pages, so only ${room} ${room === 1 ? 'photo was' : 'photos were'} added.`
      : error);
  }

  /** Type check + shrink big photos (shared with the drop zone's rules). */
  private async check(picked: File[]): Promise<{ files: File[]; error: string }> {
    this.busy.set(true);
    try {
      const result = await preparePagePhotos(picked);
      return this.gone ? { files: [], error: '' } : result;
    } finally {
      this.busy.set(false);
    }
  }
}
