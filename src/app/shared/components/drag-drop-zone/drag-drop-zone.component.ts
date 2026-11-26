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
// ============================================================================
import { Component, ElementRef, ViewChild, output, signal } from '@angular/core';
import { Shield3dComponent } from '../shield-3d/shield-3d.component';

// Same limits as the backend multer config (10 MB, PDF/JPG/PNG/WEBP)
const MAX_BYTES = 10 * 1024 * 1024;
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
  isDragging = signal(false);
  // Friendly message when a dropped/picked file is the wrong type or too big
  rejectReason = signal('');

  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  /** Opens the system file picker (tap / click / keyboard). */
  openFilePicker(): void {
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

  /** A file was chosen in the picker. Clearing the input lets the same file be picked again. */
  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.accept(file);
    input.value = '';
  }

  /**
   * What: quick browser-side check before the file reaches the page.
   * Why: tells Priya straight away that a 25 MB video will not work,
   *      instead of after a long upload. The server checks again.
   */
  private accept(file: File): void {
    const typeOk = ALLOWED_TYPES.includes(file.type) || ALLOWED_EXT.test(file.name);
    if (!typeOk) {
      this.rejectReason.set('That file type is not supported. Please choose a PDF, JPG, PNG or WEBP.');
      return;
    }
    if (file.size > MAX_BYTES) {
      this.rejectReason.set(`That file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 10 MB.`);
      return;
    }
    this.rejectReason.set('');
    this.fileSelected.emit(file);
  }
}
