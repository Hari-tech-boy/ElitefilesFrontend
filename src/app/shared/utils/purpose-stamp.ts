// ============================================================================
// EliteFiles | Purpose stamp — the SAME rules the server uses
// ============================================================================
// What: checks the purpose text and builds the label the stamp will show,
//       e.g. "Only for SIM card · 28 Nov 2026".
// Copy of: backend/src/modules/pdf/stamp/purpose-stamp.ts (normalizePurpose,
//       stampDate). If you change a rule there, change it here too.
// The server checks again; this copy is only for instant feedback and the
// live preview on the upload page.
// ============================================================================

export const PURPOSE_MIN = 3;
export const PURPOSE_MAX = 60;
const PURPOSE_PATTERN = /^[A-Za-z0-9 .,\-/&()'#:+]+$/;

/** Quick picks: the reasons people in India most often hand over an ID copy. */
export const PURPOSE_PRESETS: readonly string[] = [
  'Only for SIM card',
  'Only for bank KYC',
  'Only for job application',
  'Only for college admission',
  'Only for passport',
  'Only for rent agreement',
];

/** Trims and collapses spaces, like the server. */
export function cleanPurpose(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

/**
 * What: the problem with this text, in the words the server would use, or
 * '' when it is fine (empty is fine too: it means "no stamp").
 */
export function purposeProblem(raw: string): string {
  const text = cleanPurpose(raw);
  if (!text) return '';
  if (text.length < PURPOSE_MIN || text.length > PURPOSE_MAX) {
    return `Use ${PURPOSE_MIN} to ${PURPOSE_MAX} characters.`;
  }
  if (!PURPOSE_PATTERN.test(text)) {
    return "Use English letters, numbers and . , - / & ( ) ' # : + only.";
  }
  return '';
}

/** Today's date in India time, as the stamp will print it: "28 Nov 2026". */
export function stampDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
  }).format(now);
}

// ── Layout: the same maths as the server's stampGeometry() ─────────────────
const ANGLE = Math.PI / 6;
const PAD_X = 0.6;
const PAD_Y = 0.45;
const A4_SHORT = 595.28;
const MAX_FONT_A4 = 40;
const MIN_FONT = 6;
/** Helvetica Bold cap height per 1 pt (pdf-lib's value). */
export const STAMP_CAP_PER_PT = 0.718;

export interface StampGeometry {
  fontSize: number;       // pt
  rowOffsets: number[];   // pt, upwards from the page centre
}

/**
 * What: the biggest stamp that fits completely on a seenW × seenH page (pt),
 * 3 rows portrait / 2 landscape, fewer if needed; null = page too small.
 * Copy of backend/src/modules/pdf/stamp/purpose-stamp.ts stampGeometry().
 */
export function stampGeometry(
  seenW: number,
  seenH: number,
  widthPer1pt: number,
  capPer1pt = STAMP_CAP_PER_PT,
  maxLines = 3
): StampGeometry | null {
  if (!(seenW > 0 && seenH > 0 && widthPer1pt > 0)) return null;
  const short = Math.min(seenW, seenH);
  const margin = Math.min(18, short * 0.04);
  const maxFont = MAX_FONT_A4 * Math.max(1, short / A4_SHORT);
  const boxW = widthPer1pt + 2 * PAD_X;
  const boxH = capPer1pt + 2 * PAD_Y;
  const halfXPer1 = (boxW / 2) * Math.cos(ANGLE) + (boxH / 2) * Math.sin(ANGLE);
  const halfYPer1 = (boxW / 2) * Math.sin(ANGLE) + (boxH / 2) * Math.cos(ANGLE);
  const preferred = Math.max(1, Math.min(maxLines, seenW > seenH ? 2 : 3));
  for (let lines = preferred; lines >= 1; lines--) {
    const maxOffset = (seenH * ((lines - 1) / 2)) / lines;
    const size = Math.min((seenW / 2 - margin) / halfXPer1, (seenH / 2 - margin - maxOffset) / halfYPer1, maxFont);
    if (size >= MIN_FONT) {
      return { fontSize: size, rowOffsets: Array.from({ length: lines }, (_, i) => (seenH * ((lines - 1) / 2 - i)) / lines) };
    }
  }
  return null;
}

/** The full stamp text: "<purpose> · <date>". */
export function stampLabel(purpose: string, now: Date = new Date()): string {
  return `${cleanPurpose(purpose)} · ${stampDate(now)}`;
}

/**
 * What: width of `text` in Helvetica Bold at 1 pt (the stamp's PDF font),
 * measured with a canvas (Arial Bold has the same widths). Cached per text.
 */
const widthCache = new Map<string, number>();
export function textWidthAt1pt(text: string): number {
  let w = widthCache.get(text);
  if (w === undefined) {
    const ctx = document.createElement('canvas').getContext('2d');
    if (ctx) {
      ctx.font = 'bold 100px Helvetica, Arial, sans-serif';
      w = ctx.measureText(text).width / 100;
    } else {
      w = text.length * 0.6; // rough fallback
    }
    widthCache.set(text, w);
  }
  return w;
}
