// ============================================================================
// EliteFiles | Multi-page scan limits (the SAME numbers as the server)
// ============================================================================
// What: several photos become ONE PDF, one A4 page per photo (a marksheet
//       front + back, a 4-page form). These limits are checked here so Priya
//       hears about them before a long upload; the server checks them again.
// Copy of: backend/src/modules/pdf/pdf-limits.ts (MAX_SCAN_PAGES,
//       MAX_SCAN_TOTAL_BYTES). If you change a number there, change it here.
// ============================================================================

import { fitPhotoToLimit, isHeic, UPLOAD_MAX_BYTES } from './camera-photo';

/** Most photos in one multi-page scan. */
export const MAX_SCAN_PAGES = 20;

/** All photos of one scan together (each photo is ≤ 10 MB too). */
export const MAX_SCAN_TOTAL_BYTES = 50 * 1024 * 1024;

/** The photo types a scan page can be. */
export const PAGE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** "3.4 MB" / "820 KB" */
export function sizeLabel(bytes: number): string {
  const kb = bytes / 1024;
  return kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(kb))} KB`;
}

/**
 * What: checks photos picked for a scan and makes any photo over 10 MB
 *       smaller on this device (camera-photo.ts), like the drop zone does.
 * Returns the usable photos (same order) and a message for the ones that
 * were left out (HEIC, not a photo, could not be shrunk), or '' if none.
 */
export async function preparePagePhotos(picked: File[]): Promise<{ files: File[]; error: string }> {
  const files: File[] = [];
  let error = '';
  for (const f of picked) {
    if (!PAGE_PHOTO_TYPES.includes(f.type)) {
      error = isHeic(f)
        ? 'HEIC photos are not supported yet. On iPhone choose Settings › Camera › Formats › "Most Compatible", or send a JPG.'
        : 'Only photos (JPG, PNG, WEBP) can be added as pages. Share a PDF on its own.';
      continue;
    }
    const fitted = f.size > UPLOAD_MAX_BYTES ? await fitPhotoToLimit(f) : f;
    if (!fitted || fitted.size > UPLOAD_MAX_BYTES) {
      error = 'A photo could not be made small enough. Please use a smaller photo.';
      continue;
    }
    files.push(fitted);
  }
  return { files, error };
}
