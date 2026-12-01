// ============================================================================
// EliteFiles | Camera photos — "Take photo" helpers
// ============================================================================
// What: two small helpers for the "Take photo" buttons on the upload page.
//   - isPhoneOrTablet(): true on touch screens, where <input capture> opens
//     the camera straight away. On a laptop the button is hidden (there
//     `capture` is ignored and it would just open the same file picker).
//   - fitPhotoToLimit(): phone cameras in 50 / 108 MP mode make photos over
//     the 10 MB upload limit. Instead of refusing them, the photo is made
//     smaller HERE, in the browser, to at most 4000 px on the long side.
//     That is still about 370 dpi on a full A4 page (prints need 300), so
//     nothing is lost on paper. Photos under 10 MB are never touched.
// Privacy: the shrunk copy is drawn on a canvas, so it carries no EXIF / GPS
//   data at all. Nothing leaves the phone until "Protect & Share".
// How it connects: drag-drop-zone (Document mode) and id-card-sheet (ID card
//   mode) call fitPhotoToLimit() before their own type/size checks.
// ============================================================================

export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;   // same as the server (multer)
const LONG_SIDE = 4000;                              // px after shrinking
const SHRINKABLE = ['image/jpeg', 'image/png', 'image/webp'];

/** iPhone "High Efficiency" photos: the server cannot read them yet. */
export function isHeic(file: File): boolean {
  return /^image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

/** True on phones and tablets (main pointer is a finger), where `capture` opens the camera. */
export function isPhoneOrTablet(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/**
 * What: returns the photo unchanged when it is within 10 MB (or not a
 * JPG/PNG/WEBP: the caller's own check explains that). A bigger photo is
 * redrawn at ≤ 4000 px (upright, on white) and saved as JPEG.
 * Returns null when a big photo could not be read or made small enough.
 */
export async function fitPhotoToLimit(file: File): Promise<File | null> {
  if (file.size <= UPLOAD_MAX_BYTES || !SHRINKABLE.includes(file.type)) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await decodeUpright(file, LONG_SIDE);
  } catch {
    return null;
  }
  try {
    const k = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * k));
    canvas.height = Math.max(1, Math.round(bitmap.height * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';                   // transparent PNG parts print white, like the server
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.92, 0.85, 0.75]) {
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', quality));
      if (blob && blob.size <= UPLOAD_MAX_BYTES) {
        canvas.width = 0; canvas.height = 0;     // free the pixels at once
        const name = file.name.replace(/\.[^.]*$/, '') + '.jpg';
        return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified });
      }
    }
    canvas.width = 0; canvas.height = 0;
    return null;
  } finally {
    bitmap.close();
  }
}

/**
 * Decodes the photo upright (its rotation flag applied). Asks the browser
 * to decode straight to about `longSide` px when it can, so a 108 MP photo
 * does not need ~430 MB of memory on a phone. Only the width is given, so
 * the shape is always kept. Also used by the scan editor (shared/scan).
 */
export async function decodeUpright(file: File, longSide: number): Promise<ImageBitmap> {
  const size = await naturalSize(file).catch(() => null);
  if (size) {
    const k = longSide / Math.max(size.w, size.h);
    if (k < 1) {
      try {
        return await createImageBitmap(file, {
          imageOrientation: 'from-image',
          resizeWidth: Math.max(1, Math.round(size.w * k)),
          resizeQuality: 'high',
        });
      } catch { /* older browser: decode at full size below */ }
    }
  }
  return createImageBitmap(file, { imageOrientation: 'from-image' });
}

/** The photo's upright pixel size, read by an <img> (cheap: no full decode needed). */
function naturalSize(file: File): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve({ w: img.naturalWidth, h: img.naturalHeight }); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
    img.src = url;
  });
}
