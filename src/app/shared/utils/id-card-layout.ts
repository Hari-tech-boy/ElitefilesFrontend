// ============================================================================
// EliteFiles | ID card on one page — the SAME layout the server uses
// ============================================================================
// What: where the front and back cards sit on the A4 sheet, so the upload
//       page can show exactly what the shop will print.
// Copy of: backend/src/modules/pdf/convert/id-card.service.ts (cardRects).
//       If you change a number there, change it here too.
// ============================================================================

const MM = 72 / 25.4;
export const SHEET_W = 595.28;           // A4 portrait, points
export const SHEET_H = 841.89;
export const CARD_W = 85.6 * MM;         // ID-1 card: 85.6 × 53.98 mm
export const CARD_H = 53.98 * MM;
const TOP_MARGIN = 20 * MM;
const LABEL_SPACE = 12;
const CARD_GAP = 12 * MM;

export interface CardBox {
  /** % of the sheet, measured from the TOP-left (CSS coordinates). */
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

/** Front and back card boxes as % of the sheet (for absolute positioning). */
export function cardBoxes(): { front: CardBox; back: CardBox } {
  const left = (SHEET_W - CARD_W) / 2;
  const frontTop = TOP_MARGIN + LABEL_SPACE;                    // from the top edge
  const backTop = frontTop + CARD_H + CARD_GAP + LABEL_SPACE;
  const box = (top: number): CardBox => ({
    leftPct: (left / SHEET_W) * 100,
    topPct: (top / SHEET_H) * 100,
    widthPct: (CARD_W / SHEET_W) * 100,
    heightPct: (CARD_H / SHEET_H) * 100,
  });
  return { front: box(frontTop), back: box(backTop) };
}
