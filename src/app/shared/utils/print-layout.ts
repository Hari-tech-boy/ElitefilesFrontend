// ============================================================================
// EliteFiles | Print layout — the SAME rules the server uses
// ============================================================================
// What: where an image will sit on the printed A4 page, so the upload page
//       can show Priya exactly what the print shop will print.
// Copy of: backend/src/modules/pdf/convert/print-layout.ts. If you change a
//       number there, change it here too, or the preview stops matching.
//
// Rules: paper follows the image (wide → landscape), 10 mm margin, fit inside
// the margins, never enlarged thinner than 150 dpi (small images print
// smaller but sharp).
// ============================================================================

const A4_SHORT_PT = 595.28;
const A4_LONG_PT = 841.89;
const MARGIN_PT = 28.35;
export const MIN_PRINT_DPI = 150;

export interface PrintPreviewLayout {
  landscape: boolean;
  /** Image box in % of the page, for CSS (left/top/width/height). */
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  /** Printed size in centimetres. */
  widthCm: number;
  heightCm: number;
  /** Image pixels per printed inch. */
  dpi: number;
  /** true when the image is too small to fill the page sharply. */
  shrunk: boolean;
}

/**
 * What: the preview version of the server's layoutImageOnA4().
 * Input: the image's upright pixel size (browsers already apply the photo's
 *        rotation flag when they load it, just like the server does).
 */
export function previewLayout(pxWidth: number, pxHeight: number): PrintPreviewLayout {
  const landscape = pxWidth > pxHeight;
  const pageW = landscape ? A4_LONG_PT : A4_SHORT_PT;
  const pageH = landscape ? A4_SHORT_PT : A4_LONG_PT;
  const boxW = pageW - 2 * MARGIN_PT;
  const boxH = pageH - 2 * MARGIN_PT;

  const fit = Math.min(boxW / pxWidth, boxH / pxHeight);
  const scale = Math.min(fit, 72 / MIN_PRINT_DPI);
  const w = pxWidth * scale;
  const h = pxHeight * scale;

  return {
    landscape,
    leftPct: ((pageW - w) / 2 / pageW) * 100,
    topPct: ((pageH - h) / 2 / pageH) * 100,
    widthPct: (w / pageW) * 100,
    heightPct: (h / pageH) * 100,
    widthCm: (w / 72) * 2.54,
    heightCm: (h / 72) * 2.54,
    dpi: Math.round(72 / scale),
    shrunk: scale < fit,
  };
}
