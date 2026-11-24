// ============================================================================
// EliteFiles | Upload State — Signal Store
// ============================================================================

import { signal } from '@angular/core';
import { UploadStage, ShareResult } from '../../core/models/share.model';

export const uploadStage = signal<UploadStage>('IDLE');
export const uploadProgress = signal<number>(0);
export const selectedFile = signal<File | null>(null);
export const uploadPassword = signal<string>('');
export const expiryMinutes = signal<number>(10);
export const uploadResult = signal<ShareResult | null>(null);

export function resetUploadState(): void {
  uploadStage.set('IDLE');
  uploadProgress.set(0);
  selectedFile.set(null);
  uploadPassword.set('');
  expiryMinutes.set(10);
  uploadResult.set(null);
}
