import { Component, output, signal, ElementRef, ViewChild } from '@angular/core';

@Component({
  selector: 'app-drag-drop-zone',
  standalone: true,
  template: `
    <div
      class="dropzone"
      [class.dropzone--active]="isDragging()"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave()"
      (drop)="onDrop($event)"
      (click)="openFilePicker()"
    >
      <div class="dropzone__content">
        <div class="dropzone__icon">📄</div>
        <p class="dropzone__title">Drop your document here or tap to browse</p>
        <p class="dropzone__formats">PDF, JPG, JPEG, PNG, WEBP</p>
      </div>
      <input
        #fileInput
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp"
        (change)="onFileSelected($event)"
        hidden
      />
    </div>
  `,
  styleUrl: './drag-drop-zone.component.scss',
})
export class DragDropZoneComponent {
  fileSelected = output<File>();
  isDragging = signal(false);

  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  openFilePicker(): void {
    this.fileInput?.nativeElement?.click();
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(true);
  }

  onDragLeave(): void {
    this.isDragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) this.fileSelected.emit(file);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.fileSelected.emit(file);
    input.value = '';
  }
}
