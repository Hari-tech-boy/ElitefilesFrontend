// ============================================================================
// EliteFiles | Drag & Drop Zone — the big "drop your document here" area
// ============================================================================
// What: a large glass area with the 3D shield. Priya can drag a file onto it
//       or tap it to open the phone's file picker.
// Why:  the first thing on the upload page — it must be obvious and friendly.
// Keyboard: it is a role="button" with tabindex 0, so Enter / Space open the
//       picker too. A quick check here (type + 10 MB) saves people from
//       waiting for a big upload that the server would reject anyway. The
//       server still does the real check.
// Take photo: on phones and tablets a second button below the zone opens
//       the camera straight away (photo of a printed page, marksheet...).
//       The photo goes out on `photoTaken` (the page opens the scan editor:
//       corners, flatten, Enhanced / Black & white), not on `fileSelected`.
//       A photo over 10 MB (50/108 MP camera modes) is made smaller on the
//       phone instead of being refused (shared/utils/camera-photo.ts).
// ============================================================================
import { Component, DestroyRef, ElementRef, ViewChild, inject, output, signal } from '@angular/core';
import { Shield3dComponent } from '../shield-3d/shield-3d.component';
import { fitPhotoToLimit, isHeic, isPhoneOrTablet, UPLOAD_MAX_BYTES } from '../../utils/camera-photo';

// Same limits as the backend multer config (10 MB, PDF/JPG/PNG/WEBP)
const MAX_BYTES = UPLOAD_MAX_BYTES;
const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXT = /\.(pdf|jpe?g|png|webp)$/i;

@Component({
  selector: 'app-drag-drop-zone',
  standalone: true,
  imports: [Shield3dComponent],
  template: `
    <div
      class="dropzone"
      [class.dropzone--active]="isDragging()"
      role="button"
      tabindex="0"
      aria-label="Choose a document to share. PDF, JPG, PNG or WEBP, up to 10 MB"
      [attr.aria-describedby]="rejectReason() ? 'dropzone-error' : null"
      (dragenter)="onDragOver($event)"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave()"
      (drop)="onDrop($event)"
      (click)="openFilePicker()"
      (keydown.enter)="onKey($event)"
      (keydown.space)="onKey($event)"
    >
      <div class="dropzone__content">
        <app-shield-3d [size]="86" state="idle" />
        <p class="dropzone__title">
          @if (isDragging()) { Drop it here } @else { Drop your document here }
        </p>
        <p class="dropzone__formats">or tap to choose · PDF, JPG, PNG, WEBP · up to 10&nbsp;MB</p>
        <span class="dropzone__pill" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 16V4M6 10l6-6 6 6M5 20h14" />
          </svg>
          Choose file
        </span>
      </div>
    </div>

    @if (canTakePhoto) {
      <label class="camera" [class.camera--busy]="preparing()">
        <input type="file" accept="image/*" capture="environment"
               (change)="onPhotoTaken($event)" [disabled]="preparing()"
               aria-label="Take a photo of the document with the camera" />
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13.5" r="3.5" /></svg>
        <span>{{ preparing() ? 'Getting the photo ready…' : 'Take photo' }}</span>
      </label>
    } @else if (preparing()) {
      <p class="camera camera--busy" role="status">Getting the photo ready…</p>
    }

    @if (rejectReason()) {
      <p id="dropzone-error" class="dropzone__error" role="alert">{{ rejectReason() }}</p>
    }

    <!-- Kept outside the zone so its own click does not bubble back into openFilePicker() -->
    <input
      #fileInput
      type="file"
      accept=".pdf,.jpg,.jpeg,.png,.webp"
      (change)="onFileSelected($event)"
      hidden
    />
  `,
  styleUrl: './drag-drop-zone.component.scss',
})
export class DragDropZoneComponent {
  fileSelected = output<File>();
  /** A photo from the camera, to be scanned (flattened + cleaned) first. */
  photoTaken = output<File>();
  isDragging = signal(false);
  // Friendly message when a dropped/picked file is the wrong type or too big
  rejectReason = signal('');
  // "Take photo" is shown only where it opens the camera (phones, tablets)
  readonly canTakePhoto = isPhoneOrTablet();
  // True while a big photo is being made smaller on the device
  preparing = signal(false);
  // Set when the zone leaves the page (e.g. switch to ID card while a photo is shrinking)
  private gone = false;
  constructor() { inject(DestroyRef).onDestroy(() => { this.gone = true; }); }

  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  /** Opens the system file picker (tap / click / keyboard). */
  openFilePicker(): void {
    if (this.preparing()) return;
    this.fileInput?.nativeElement?.click();
  }

  /** Enter or Space on the focused zone behaves like a click (Space would scroll otherwise). */
  onKey(event: Event): void {
    event.preventDefault();
    this.openFilePicker();
  }

  /** A file is being dragged over the zone: light it up. */
  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(true);
  }

  /** The drag left the zone: back to normal. */
  onDragLeave(): void {
    this.isDragging.set(false);
  }

  /** A file was dropped: check it, then hand it to the page. */
  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) this.accept(file);
  }

  /** A file was chosen in the picker or taken with the camera. Clearing the input lets the same file be picked again. */
  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.accept(file);
    input.value = '';
  }

  /** A photo from "Take photo": checked for type, then sent to the scan editor. */
  onPhotoTaken(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      this.rejectReason.set(isHeic(file)
        ? 'HEIC photos are not supported yet. On iPhone choose Settings › Camera › Formats › "Most Compatible", or send a JPG.'
        : 'The camera gave a photo type we cannot read. Please take it again or choose a JPG.');
      return;
    }
    this.rejectReason.set('');
    this.photoTaken.emit(file);
  }

  /**
   * What: quick browser-side check before the file reaches the page.
   * Why: tells Priya straight away that a 25 MB video will not work,
   *      instead of after a long upload. The server checks again.
   */
  private async accept(picked: File): Promise<void> {
    if (this.preparing()) return;
    const typeOk = ALLOWED_TYPES.includes(picked.type) || ALLOWED_EXT.test(picked.name);
    if (!typeOk) {
      this.rejectReason.set(isHeic(picked)
        ? 'HEIC photos are not supported yet. On iPhone choose Settings › Camera › Formats › "Most Compatible", or send a JPG.'
        : 'That file type is not supported. Please choose a PDF, JPG, PNG or WEBP.');
      return;
    }
    // A big photo is made smaller on this device instead of being refused
    let file: File | null = picked;
    if (picked.size > MAX_BYTES) {
      this.preparing.set(true);
      this.rejectReason.set('');
      try { file = await fitPhotoToLimit(picked); } finally { this.preparing.set(false); }
      if (this.gone) return;
      if (!file) {
        this.rejectReason.set('That photo could not be made small enough. Please use a smaller photo.');
        return;
      }
    }
    if (file.size > MAX_BYTES) {
      this.rejectReason.set(`That file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 10 MB.`);
      return;
    }
    this.rejectReason.set('');
    this.fileSelected.emit(file);
  }
}
