// ============================================================================
// EliteFiles | Print footer — "EliteFiles · EF-7K2QXM · Copy 2 of 3 · 08 Dec 2026, 10:42 IST"
// ============================================================================
// What: one small grey line on every PRINTED page saying which share it came
//       from (the Print ID), which copy it is, and when it was printed.
// Why (decision 3, chosen by Hari on 8 Dec 2026): a web page cannot lock the
//       print dialog's Copies box. If the shop prints 3 papers from one press,
//       all 3 say "Copy 1 of 3", so the owner can see the extra copies; a
//       stray copy found later can be traced back to the share.
// Legal rule (CLAUDE.md, "Only legally valid marks on paper"):
//   Official basis (checked 8 Dec 2026): no Indian rule mentions print footers.
//   UIDAI (press release, 16 Nov 2016) asks people to write the purpose, date
//   and time on Aadhaar photocopies they hand over: our purpose stamp plus this
//   line's date and time. RBI KYC Directions 2025 (they replaced the 2016 Master
//   Direction) check a copy against the original, and the UIDAI Offline
//   Verification Regulations 2021 check a paper Aadhaar by its QR code. So the
//   line never changes the document: it goes only where the bottom margin is
//   blank (or under a small page), else the whole page is drawn about 4 %
//   smaller, like a printer's "fit to printable area". It is small, grey,
//   clearly ours, and never says "original", "verified" or "attested".
// Burned into the page pixels, not added as a text layer, so it is on paper
// and in "Save as PDF" alike. Not shown on screen.
// ============================================================================

/** Crockford base32: no I, L, O, U (easy to read aloud and to type). */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * What: the share's short Print ID, e.g. "EF-7K2QXM".
 * How: SHA-256 of the share token, first 30 bits, 6 Crockford characters.
 * Why not the token itself: the token is the link's secret. A hash cannot be
 *      turned back into the token, so the ID is safe to print on paper.
 * The shop page and the owner's pages (share-success, dashboard) all compute
 * it from the same token, so the owner can match a paper to a share.
 * Needs a secure page (https or localhost) for crypto.subtle.
 */
export async function printIdFor(token: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token.trim().toLowerCase())));
  const first32 = ((hash[0] << 24) | (hash[1] << 16) | (hash[2] << 8) | hash[3]) >>> 0;
  const bits30 = first32 >>> 2;
  let id = '';
  for (let shift = 25; shift >= 0; shift -= 5) id += CROCKFORD[(bits30 >>> shift) & 31];
  return `EF-${id}`;
}

/**
 * Date and time in India time, as printed: "08 Dec 2026, 10:42 IST".
 * Same date look as the purpose stamp ("08 Dec 2026"), so one sheet has one style.
 */
export function footerTime(when: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata',
  }).formatToParts(when);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === t)?.value ?? '';
  return `${get('day')} ${get('month')} ${get('year')}, ${get('hour')}:${get('minute')} IST`;
}

/**
 * What: the footer line. `of` is the copies the owner allowed (null = no
 * limit known, then just "Copy 2"). An empty printId (the browser could not
 * hash) is left out rather than printed as a blank.
 */
export function printFooterText(o: { printId: string; copy: number; of: number | null; when?: Date }): string {
  const copy = o.of ? `Copy ${o.copy} of ${o.of}` : `Copy ${o.copy}`;
  return ['EliteFiles', o.printId, copy, footerTime(o.when)].filter(Boolean).join(' · ');
}

/**
 * Sizes in mm ON PAPER (an A4 sheet; small pages print at its top-left corner).
 * Why these numbers: printers leave the last 4–6 mm of the sheet unprinted
 * (Canon LBP2900 / MF3010: 6 mm at the bottom; HP, Brother, Kyocera: about
 * 4.2 mm) and Chrome cuts that strip off rather than shrinking the page. With
 * baseline 7.5 the lowest ink is about 7 mm up. The whole line, with its pad,
 * ends about 9.5 mm up: our photo pages have a 10 mm white margin, so they
 * keep their real size. (A few inkjets, e.g. HP DeskJet 2130, leave 14.5 mm:
 * no line this low survives there.)
 */
export const FOOTER_MM = {
  font: 2.2,      // em size (about 6.2 pt)
  minFont: 1.6,   // narrow pages get smaller text, never below this
  baseline: 7.5,  // line's baseline, above the bottom edge of the sheet
  pad: 0.25,      // blank space checked around the letters
  side: 4,        // line ON a page: this far from the page's left and right edges
  sheetSide: 6,   // line UNDER a small page: this far from the sheet's left edge
  gap: 1.5,       // line UNDER a small page: space between the page and the line
  reserve: 11,    // full-height page with content at the bottom: strip freed by drawing it smaller
  sheetW: 210,    // A4, the one sheet size we print on
  sheetH: 297,
} as const;

/** The parts of a canvas this file uses (HTMLCanvasElement fits; Node tests pass another canvas). */
export interface FooterCanvas {
  width: number;
  height: number;
  getContext(type: '2d'): FooterContext | null;
}
type FooterContext = Pick<CanvasRenderingContext2D,
  'font' | 'fillStyle' | 'textBaseline' | 'textAlign' | 'measureText' | 'fillText' | 'fillRect' | 'drawImage'
  | 'getImageData' | 'imageSmoothingEnabled' | 'imageSmoothingQuality'>;

/**
 * Where the line went:
 * - 'below'  under a page shorter than the sheet (a card, A5, Letter): the page keeps its real size
 * - 'margin' in the blank bottom margin of a full-height page (A4 photo pages, the ID-card sheet)
 * - 'shrunk' the bottom margin had content, so the page was drawn about 4 % smaller
 */
export type FooterSlot = 'below' | 'margin' | 'shrunk';

export interface FooterResult {
  canvas: FooterCanvas;     // the same canvas ('margin'), or a new one ('below' is taller and maybe wider, 'shrunk')
  drawn: boolean;           // false: page too narrow for the line (printed without it)
  slot: FooterSlot | null;
}

/**
 * Draws the page again, `scale` times its size, on a new canvas of exactly
 * that size (the component uses pdf.js: sharp, and nothing from outside the
 * page box gets onto the paper). Optional; without it the page is resampled.
 */
export type FooterRerender = (scale: number) => Promise<FooterCanvas>;

/** Text size that fits, and how far the letters reach above/below the baseline (px). */
interface FooterFit { fontMm: number; width: number; ascent: number; descent: number }

/**
 * What: burns the footer line into a rendered page.
 * @param canvas    the page at print resolution (portrait, as it goes on paper)
 * @param text      printFooterText(...)
 * @param pxPerMm   canvas pixels per mm ON PAPER (canvas.width / printed width in mm)
 * @param colours   paper colour (--color-paper) and grey ink as "r g b" (--paper-ink-rgb)
 * @param newCanvas makes an empty canvas
 * @param rerender  draws the page smaller (see FooterRerender)
 * Steps: 1. page shorter than the sheet → copy it 1:1 onto a taller canvas and
 * write the line under it. 2. full-height page → write the line in its bottom
 * margin if nothing is printed there. 3. otherwise draw the page smaller
 * (same shape, centred, top aligned) and write the line in the freed strip.
 * Never writes over content.
 */
export async function stampPrintFooter(
  canvas: FooterCanvas,
  text: string,
  pxPerMm: number,
  colours: { paper: string; inkRgb: string },
  newCanvas: (w: number, h: number) => FooterCanvas,
  rerender?: FooterRerender,
): Promise<FooterResult> {
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d');
  const none: FooterResult = { canvas, drawn: false, slot: null };
  if (!ctx || !(pxPerMm > 0) || !text || !W || !H) return none;
  const mm = (v: number) => v * pxPerMm;
  const ink = `rgb(${colours.inkRgb.trim().split(/[\s,]+/).join(' ')})`;

  // 1. Page shorter than the sheet: the line goes UNDER it. Nothing to check
  //    (below the page is blank paper) and the page keeps every pixel.
  const under = fitText(ctx, text, mm(FOOTER_MM.sheetW - 2 * FOOTER_MM.sheetSide), pxPerMm);
  if (under) {
    const base = H + mm(FOOTER_MM.gap + FOOTER_MM.pad) + under.ascent;
    // ...only while the line stays at least as high as the normal footer
    if (base <= mm(FOOTER_MM.sheetH - FOOTER_MM.baseline)) {
      const side = mm(FOOTER_MM.sheetSide);
      // A narrow page (a card) gets a wider image so the line fits at full size
      const w = Math.max(W, Math.min(Math.round(mm(FOOTER_MM.sheetW)), Math.ceil(under.width + 2 * side)));
      const h = Math.ceil(base + under.descent + mm(FOOTER_MM.pad));
      const next = newCanvas(w, h);
      const nctx = next.getContext('2d');
      if (!nctx) return none;
      nctx.fillStyle = colours.paper;
      nctx.fillRect(0, 0, w, h);
      nctx.drawImage(canvas as unknown as CanvasImageSource, 0, 0); // 1:1, real size
      // centred under the page, but never closer than `side` to the sheet's edges
      const x = Math.max(side, Math.min(W / 2 - under.width / 2, w - side - under.width));
      writeLine(nctx, text, under.fontMm, pxPerMm, ink, x, base);
      return { canvas: next, drawn: true, slot: 'below' };
    }
  }

  // 2. Full-height page: the line goes in its own bottom margin, centred
  const fit = fitText(ctx, text, W - 2 * mm(FOOTER_MM.side), pxPerMm);
  if (!fit) return none;
  const x = (W - fit.width) / 2;
  const base = H - mm(FOOTER_MM.baseline);
  const pad = mm(FOOTER_MM.pad);
  const box = {
    x: Math.max(0, Math.floor(x - pad)),
    y: Math.max(0, Math.floor(base - fit.ascent - pad)),
    x2: Math.min(W, Math.ceil(x + fit.width + pad)),
    y2: Math.min(H, Math.ceil(base + fit.descent + pad)),
  };
  if (!hasInk(ctx, box)) {
    writeLine(ctx, text, fit.fontMm, pxPerMm, ink, x, base);
    return { canvas, drawn: true, slot: 'margin' };
  }

  // 3. Content there: draw the whole page a little smaller, freeing a strip at the bottom
  const scale = (H - mm(FOOTER_MM.reserve)) / H;
  const small = rerender ? await rerender(scale) : resample(canvas, scale, newCanvas);
  const next = newCanvas(W, H);
  const nctx = next.getContext('2d');
  if (!nctx) return none;
  nctx.fillStyle = colours.paper;
  nctx.fillRect(0, 0, W, H);
  // whole pixels: a 1:1 copy, no second blur
  nctx.drawImage(small as unknown as CanvasImageSource, Math.round((W - small.width) / 2), 0);
  small.width = 0; // free its pixels at once
  small.height = 0;
  writeLine(nctx, text, fit.fontMm, pxPerMm, ink, x, base);
  return { canvas: next, drawn: true, slot: 'shrunk' };
}

/** CSS font for the line at `fontMm` on paper. */
function fontCss(fontMm: number, pxPerMm: number): string {
  return `500 ${fontMm * pxPerMm}px "Inter Variable", Inter, Arial, sans-serif`;
}

/**
 * What: the biggest text size (FOOTER_MM.font, smaller on narrow pages, never
 * below minFont) at which `text` fits in `roomPx`; null if it never fits.
 * Also measures how far THIS text reaches above and below its baseline, so
 * the blank-margin check covers exactly the letters plus pad.
 */
function fitText(ctx: FooterContext, text: string, roomPx: number, pxPerMm: number): FooterFit | null {
  if (!(roomPx > 0)) return null;
  let fontMm: number = FOOTER_MM.font;
  ctx.font = fontCss(fontMm, pxPerMm);
  let m = ctx.measureText(text);
  // (text width does not scale exactly with the size, so step down until it fits)
  if (m.width > roomPx) fontMm = Math.max(FOOTER_MM.minFont, (fontMm * roomPx * 0.98) / m.width);
  while (m.width > roomPx) {
    ctx.font = fontCss(fontMm, pxPerMm);
    m = ctx.measureText(text);
    if (m.width <= roomPx) break;
    if (fontMm <= FOOTER_MM.minFont) return null;
    fontMm = Math.max(FOOTER_MM.minFont, fontMm * 0.95);
  }
  const fontPx = fontMm * pxPerMm;
  // Older canvases without glyph metrics: Inter's caps reach ~0.73 em, descenders ~0.22 em
  const ascent = m.actualBoundingBoxAscent > 0 ? m.actualBoundingBoxAscent : 0.8 * fontPx;
  const descent = m.actualBoundingBoxDescent >= 0 ? m.actualBoundingBoxDescent : 0.25 * fontPx;
  return { fontMm, width: m.width, ascent, descent };
}

/** Writes the grey line with its baseline at (x, base). */
function writeLine(ctx: FooterContext, text: string, fontMm: number, pxPerMm: number, ink: string, x: number, base: number) {
  ctx.font = fontCss(fontMm, pxPerMm);
  ctx.fillStyle = ink;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(text, x, base);
}

/** Fallback when no rerender is given: the page resampled to `scale`, best smoothing. */
function resample(canvas: FooterCanvas, scale: number, newCanvas: (w: number, h: number) => FooterCanvas): FooterCanvas {
  const small = newCanvas(Math.round(canvas.width * scale), Math.round(canvas.height * scale));
  const sctx = small.getContext('2d');
  if (sctx) {
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(canvas as unknown as CanvasImageSource, 0, 0, small.width, small.height);
  }
  return small;
}

/** Darker than the paper by more than this (0–255, in any colour channel) = printed content. */
const INK_STEP = 28;

/**
 * What: is anything already printed inside `box`?
 * How: finds the box's paper colour (its lightest common shade: white, or
 * the tint of an old scan), then counts pixels clearly darker than that in
 * any colour channel. So light-grey text (#D0D0D0) or a pale pink seal on
 * white counts as content, while an even paper tint, scanner noise and the
 * odd speck do not. A box whose "paper" is itself dark (a photo running to
 * the edge) is content too. Transparent pixels count as white paper.
 */
function hasInk(ctx: FooterContext, box: { x: number; y: number; x2: number; y2: number }): boolean {
  const w = box.x2 - box.x;
  const h = box.y2 - box.y;
  if (w <= 0 || h <= 0) return false;
  const px = ctx.getImageData(box.x, box.y, w, h).data;
  const n = w * h;
  // Darkest channel of each pixel (transparent = white)
  const shade = new Uint8Array(n);
  const count = new Uint32Array(256);
  for (let i = 0, p = 0; p < n; i += 4, p++) {
    const v = px[i + 3] > 128 ? Math.min(px[i], px[i + 1], px[i + 2]) : 255;
    shade[p] = v;
    count[v]++;
  }
  // Paper = the shade that 95 % of the box is at or below (ignores a few bright specks)
  let paper = 255;
  for (let v = 255, seen = 0; v >= 0; v--) {
    seen += count[v];
    if (seen > n * 0.05) { paper = v; break; }
  }
  if (paper < 200) return true; // the whole box is dark: content, not paper
  const allowed = Math.max(3, Math.floor(n * 0.0005));
  let dark = 0;
  for (let p = 0; p < n; p++) {
    if (shade[p] < paper - INK_STEP && ++dark > allowed) return true;
  }
  return false;
}
