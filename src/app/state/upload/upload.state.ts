// ============================================================================
// EliteFiles | Upload State — Signal Store
// ============================================================================

import { signal } from '@angular/core';
import { UploadStage, ShareResult } from '../../core/models/share.model';
import type { ScanChoice } from '../../shared/scan/scan-image';

// ── Upload FORM state (cleared whenever the upload page opens or closes) ────
export const uploadStage = signal<UploadStage>('IDLE');
export const uploadProgress = signal<number>(0);
export const selectedFile = signal<File | null>(null);
// What a PRO user types in the "custom password" box (empty = auto-generate)
export const uploadPassword = signal<string>('');
export const expiryMinutes = signal<number>(10);
// Purpose stamp ("Only for SIM card · 28 Nov 2026" across every page):
// on/off switch and the text. Empty text = no stamp.
export const purposeOn = signal<boolean>(false);
export const purposeText = signal<string>('');
// "Aadhaar on one page": 'id-card' = selectedFile is the card's FRONT photo,
// backFile its BACK; each side can be turned in quarter turns (↻ button).
export type UploadLayout = 'document' | 'id-card';
export type QuarterTurn = 0 | 90 | 180 | 270;
export const uploadLayout = signal<UploadLayout>('document');
export const backFile = signal<File | null>(null);
export const frontTurn = signal<QuarterTurn>(0);
export const backTurn = signal<QuarterTurn>(0);
// Message from the server when an upload is rejected, e.g.
// "Invalid expiry for the FREE plan. Allowed minutes: 5, 10"
export const uploadError = signal<string>('');

// Multi-page scan (Document mode, photos only): every page in order, one A4
// page per photo in the shared PDF. selectedFile is always page 1, so a
// single photo works exactly as before. Empty for a PDF and in ID-card mode.
// `scan` keeps the ORIGINAL photo behind a scanned page, so "Adjust scan"
// starts again from the camera picture (not from the already-cropped one).
export interface DocPage {
  id: number;
  file: File;
  scan: { original: File; choice: ScanChoice } | null;
}
export const docPages = signal<DocPage[]>([]);

// Print note for the shop: copies (1–10) + colour / black & white
export const printCopies = signal<number>(1);
export const printColour = signal<boolean>(false);

/**
 * What: resets the upload form.
 * Why: the upload page calls this when it opens and when it closes. It must
 *      NOT touch `lastShare`, otherwise the share-success page (which opens
 *      right as the upload page closes) would find the password already gone.
 */
export function resetUploadState(): void {
  uploadError.set('');
  uploadStage.set('IDLE');
  uploadProgress.set(0);
  selectedFile.set(null);
  uploadPassword.set('');
  expiryMinutes.set(10);
  purposeOn.set(false);
  purposeText.set('');
  uploadLayout.set('document');
  backFile.set(null);
  frontTurn.set(0);
  backTurn.set(0);
  docPages.set([]);
  printCopies.set(1);
  printColour.set(false);
}

// ── Hand-off from upload to share-success (holds the real password) ────────
// Set once by UploadService after a successful upload; read ONCE by the
// share-success page with takeLastShare(). The full password exists only in
// browser memory, only until that page has taken it.
const lastShare = signal<ShareResult | null>(null);

/** Called by UploadService when POST /upload succeeds. */
export function setLastShare(result: ShareResult): void {
  lastShare.set(result);
}

/**
 * What: gives the share-success page the new share (with password) and
 *       clears it from shared state, so it can be read only once.
 * Why: "shown only once" — after Priya leaves the success page, no other
 *      page (or a later visit) can read her password from memory.
 * Returns null if the token does not match (e.g. opening an old
 * /share-success link, or after a page reload).
 */
export function takeLastShare(token: string): ShareResult | null {
  const r = lastShare();
  lastShare.set(null);
  return r && r.token === token ? r : null;
}
