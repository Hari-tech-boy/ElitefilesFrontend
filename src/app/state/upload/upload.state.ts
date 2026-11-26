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
// Message from the server when an upload is rejected, e.g.
// "Invalid expiry for the FREE plan. Allowed minutes: 5, 10"
export const uploadError = signal<string>('');

export function resetUploadState(): void {
  uploadError.set('');
  uploadStage.set('IDLE');
  uploadProgress.set(0);
  selectedFile.set(null);
  uploadPassword.set('');
  expiryMinutes.set(10);
  uploadResult.set(null);
}
