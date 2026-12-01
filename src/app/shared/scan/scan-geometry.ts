// ============================================================================
// EliteFiles | Scan geometry — find the page in a photo, and the maths to
// flatten it (like CamScanner, but on the phone, with no library)
// ============================================================================
// What:
//   - detectPageQuads() + refineQuad(): look at small copies of the photo and
//     find the four corners of the paper / card lying on the table.
//   - homography(): the 3×3 "perspective" formula that maps a flat output
//     rectangle onto the tilted four-corner shape in the photo. The warp in
//     scan-filters.ts uses it to pull every output pixel from the photo.
//   - outputSize(): how many pixels the flat page gets (never more than the
//     photo really has, and never more than the print needs: 300 dpi on A4,
//     600 dpi on an ID card — the same limits the server keeps).
// How the page is found (detectPageQuads, then refineQuad):
//   1. blur the grey image a little (text and grain disappear)
//   2. split sheet from table four ways: brighter / darker (Otsu's method),
//      brighter after dividing out the room light, different colour
//   3. take the biggest connected area, wrap it in its convex hull
//   4. simplify the hull to the 4 corners that keep the most area
//   5. keep it only if it really looks like a sheet (fills its 4 corners)
//   6. refineQuad: each side must lie on a real edge; the corners become
//      exact where the fitted edge lines cross
//   If nothing convincing is found, the whole photo is used and the user drags
//   the corners. The user can always correct the corners.
// ============================================================================

export interface Pt { x: number; y: number }
/** Four corners, always in the order top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Pt, Pt, Pt, Pt];

/** The whole image as a quad (fallback, and the "Whole photo" button). */
export function fullQuad(w: number, h: number): Quad {
  return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
}

export function scaleQuad(q: Quad, k: number): Quad {
  return q.map(p => ({ x: p.x * k, y: p.y * k })) as Quad;
}

/** Puts four points in the order TL, TR, BR, BL (clockwise on screen). */
export function orderCorners(pts: Pt[]): Quad {
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const sorted = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  // start at the corner nearest the top-left (smallest x + y)
  let start = 0;
  sorted.forEach((p, i) => { if (p.x + p.y < sorted[start].x + sorted[start].y) start = i; });
  return [0, 1, 2, 3].map(i => sorted[(start + i) % 4]) as Quad;
}

/** True when the quad is a proper convex shape (no crossed or folded corners). */
export function isConvex(q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    const s = Math.sign(cross);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

function polyArea(p: Pt[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const j = (i + 1) % p.length;
    a += p[i].x * p[j].y - p[j].x * p[i].y;
  }
  return Math.abs(a) / 2;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

// ── Output size ────────────────────────────────────────────────────────────

/** A4 is 1 : 1.414; an ID-1 card 85.6 × 53.98 mm is 1.586 : 1. */
export const A4_RATIO = 297 / 210;
export const CARD_RATIO = 85.6 / 53.98;

/** The server's "keep" limits (backend print-layout.ts maxKeepPixels and
 *  id-card.service.ts cardPixels). Bigger would only be shrunk again there. */
const DOC_MAX = { short: 2244, long: 3272 };   // 190 × 277 mm at 300 dpi
const CARD_MAX = { long: 2022, short: 1275 };  // 85.6 × 53.98 mm at 600 dpi

export type ScanKind = 'document' | 'card';

type V3 = [number, number, number];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * What: the REAL width ÷ height of the sheet, undoing the camera tilt.
 * Why: in a tilted photo the near edge looks longer than the far one, so
 *   plain edge lengths squash the page (an A4 sheet came out 1 : 1.29).
 * How: Zhang & He's method ("Whiteboard scanning", 2007): from the four
 *   corners it works out the camera's focal length and with it the true
 *   proportions. The photo centre is taken as the lens centre (true for
 *   phone photos). When the photo is taken straight from above there is no
 *   tilt to measure, and the average edge lengths are used instead.
 * @param cx, cy the photo centre, in the same pixels as q
 */
export function trueAspect(q: Quad, cx: number, cy: number): number {
  const [tl, tr, br, bl] = q;
  const avg = (dist(tl, tr) + dist(bl, br)) / Math.max(1e-6, dist(tl, bl) + dist(tr, br));
  const m1: V3 = [tl.x - cx, tl.y - cy, 1], m2: V3 = [tr.x - cx, tr.y - cy, 1];
  const m3: V3 = [bl.x - cx, bl.y - cy, 1], m4: V3 = [br.x - cx, br.y - cy, 1];
  const d2 = dot3(cross3(m2, m4), m3), d3 = dot3(cross3(m3, m4), m2);
  if (Math.abs(d2) < 1e-9 || Math.abs(d3) < 1e-9) return avg;
  const k2 = dot3(cross3(m1, m4), m3) / d2;
  const k3 = dot3(cross3(m1, m4), m2) / d3;
  const n2 = m2.map((v, i) => k2 * v - m1[i]) as V3;
  const n3 = m3.map((v, i) => k3 * v - m1[i]) as V3;
  const scale = Math.max(Math.abs(cx), Math.abs(cy)) * 2;           // ≈ photo long side
  // almost no tilt: the focal length cannot be measured, and is not needed
  if (Math.abs(n2[2] * n3[2]) * scale * scale < 1e-3 * Math.hypot(n2[0], n2[1]) * Math.hypot(n3[0], n3[1])) return avg;
  const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
  // a phone lens is between ultra-wide and 5× zoom; anything else is noise
  if (!(f2 > (0.3 * scale) ** 2 && f2 < (6 * scale) ** 2)) return avg;
  const r = Math.sqrt((n2[0] ** 2 + n2[1] ** 2 + f2 * n2[2] ** 2) / (n3[0] ** 2 + n3[1] ** 2 + f2 * n3[2] ** 2));
  // A real tilt changes the proportions by well under 25 %; more means the
  // corners are a little off and the formula is amplifying that error
  if (!Number.isFinite(r) || r <= 0 || Math.abs(Math.log(r / avg)) > Math.log(1.25)) return avg;
  return r;
}

/**
 * What: the pixel size of the flattened page for this quad.
 * - its shape is the sheet's real shape (trueAspect); a page that is
 *   nearly A4 is set to exactly A4, a card always to the card shape;
 * - it never gets more pixels than the photo holds (no invented detail),
 *   and never more than the print can use (see DOC_MAX / CARD_MAX).
 * @param photoW, photoH the photo size in the same pixels as q (its centre
 *   is the lens centre for trueAspect)
 */
export function outputSize(q: Quad, kind: ScanKind, photoW: number, photoH: number): { width: number; height: number } {
  const [tl, tr, br, bl] = q;
  const aspect = trueAspect(q, photoW / 2, photoH / 2);             // width ÷ height
  const landscape = aspect >= 1;
  // detail available along the long side = the longest photo edge there
  const long = landscape
    ? Math.max(dist(tl, tr), dist(bl, br))
    : Math.max(dist(tl, bl), dist(tr, br));
  let ratio = landscape ? aspect : 1 / aspect;
  let w: number, h: number;
  if (kind === 'card') ratio = CARD_RATIO;
  else if (Math.abs(ratio - A4_RATIO) / A4_RATIO < 0.09) ratio = A4_RATIO;
  const max = kind === 'card' ? CARD_MAX : DOC_MAX;
  let longPx = Math.min(long, max.long);
  let shortPx = longPx / ratio;
  if (shortPx > max.short) { shortPx = max.short; longPx = shortPx * ratio; }
  w = landscape ? longPx : shortPx;
  h = landscape ? shortPx : longPx;
  return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) };
}

// ── Perspective (homography) ───────────────────────────────────────────────

/**
 * What: the 8 numbers of the perspective map from the output rectangle
 * (0..W, 0..H) to the quad in the photo:
 *   x = (a·u + b·v + c) / (g·u + h·v + 1),  y = (d·u + e·v + f) / (g·u + h·v + 1)
 * Found by solving 8 equations (2 per corner) with Gaussian elimination.
 */
export function homography(q: Quad, W: number, H: number): number[] {
  const src: Pt[] = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = src[i];
    const { x, y } = q[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  }
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    const p = A[col][col];
    if (Math.abs(p) < 1e-12) throw new Error('corners do not make a shape');
    for (let c = col; c < 9; c++) A[col][c] /= p;
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = A[r][col];
      if (f) for (let c = col; c < 9; c++) A[r][c] -= f * A[col][c];
    }
  }
  return A.map(row => row[8]);
}

// ── Finding the page ───────────────────────────────────────────────────────

/** Otsu's threshold: the grey level that best splits the image in two groups. */
function otsu(gray: Uint8Array): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, bestT = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; bestT = t; }
  }
  return bestT;
}

/** Box blur (radius r), horizontal then vertical. */
function boxBlur(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const tmp = new Uint8Array(src.length);
  const out = new Uint8Array(src.length);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let acc = 0;
    const row = y * w;
    for (let x = -r; x <= r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc / n;
      acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / n;
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/** Convex hull (monotone chain), counter-clockwise, no repeated end point. */
function convexHull(points: Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Pt[] = [];
  for (const pt of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop();
    lower.push(pt);
  }
  const upper: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p[i]) <= 0) upper.pop();
    upper.push(p[i]);
  }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}

/** Drops hull corners one by one (the one whose loss costs least area) until 4 are left. */
function simplifyTo4(hull: Pt[]): Pt[] {
  const p = [...hull];
  while (p.length > 4) {
    let bestI = 0, bestLoss = Infinity;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
      const loss = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2;
      if (loss < bestLoss) { bestLoss = loss; bestI = i; }
    }
    p.splice(bestI, 1);
  }
  return p;
}

interface Candidate { quad: Quad; score: number; area: number }

/**
 * The biggest connected region of `mask` (1 = inside) that could be a sheet:
 * returns its 4-corner shape and how well it fills that shape.
 */
function bestRegion(mask: Uint8Array, w: number, h: number): Candidate | null {
  const label = new Int32Array(w * h).fill(-1);
  const stack = new Int32Array(w * h);
  let bestPixels: number[] | null = null;
  let bestCount = 0;
  let id = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || label[start] !== -1) continue;
    // flood fill (4-connected) with an explicit stack
    let top = 0, count = 0;
    stack[top++] = start;
    label[start] = id;
    const members: number[] = [];
    while (top) {
      const i = stack[--top];
      members.push(i);
      count++;
      const x = i % w, y = (i / w) | 0;
      if (x > 0 && mask[i - 1] && label[i - 1] === -1) { label[i - 1] = id; stack[top++] = i - 1; }
      if (x < w - 1 && mask[i + 1] && label[i + 1] === -1) { label[i + 1] = id; stack[top++] = i + 1; }
      if (y > 0 && mask[i - w] && label[i - w] === -1) { label[i - w] = id; stack[top++] = i - w; }
      if (y < h - 1 && mask[i + w] && label[i + w] === -1) { label[i + w] = id; stack[top++] = i + w; }
    }
    if (count > bestCount) { bestCount = count; bestPixels = members; }
    id++;
  }
  if (!bestPixels || bestCount < w * h * 0.08) return null;

  // Row edges of the region: enough points for the hull, and the "filled"
  // area ignores holes (text, the photo on a card)
  const minX = new Int32Array(h).fill(w), maxX = new Int32Array(h).fill(-1);
  for (const i of bestPixels) {
    const x = i % w, y = (i / w) | 0;
    if (x < minX[y]) minX[y] = x;
    if (x > maxX[y]) maxX[y] = x;
  }
  const pts: Pt[] = [];
  let filled = 0;
  for (let y = 0; y < h; y++) {
    if (maxX[y] < 0) continue;
    pts.push({ x: minX[y], y }, { x: maxX[y] + 1, y }, { x: minX[y], y: y + 1 }, { x: maxX[y] + 1, y: y + 1 });
    filled += maxX[y] - minX[y] + 1;
  }
  const hull = convexHull(pts);
  if (hull.length < 4) return null;
  const four = simplifyTo4(hull);
  const quad = orderCorners(four);
  if (!isConvex(quad)) return null;
  const quadArea = polyArea(quad);
  const share = quadArea / (w * h);
  if (share < 0.08) return null;
  // How much of the 4-corner shape the region really fills (a sheet ≈ 1)
  const fill = Math.min(filled, quadArea) / Math.max(filled, quadArea);
  // Two or more corners on the photo's edge: not a sheet lying in the photo
  // but a split of the background or the light (a confident wrong answer is
  // worse than asking the user to drag the corners)
  const m = Math.min(w, h) * 0.015;
  const onEdge = quad.filter(p => p.x < m || p.y < m || p.x > w - m || p.y > h - m).length;
  if (onEdge >= 2) return null;
  return { quad, score: fill, area: quadArea };
}

/** Grey value at (x, y) with bilinear blending; -1 outside the image. */
function sampleGray(g: Uint8Array, w: number, h: number, x: number, y: number): number {
  if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return -1;
  const x0 = x | 0, y0 = y | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
  const fx = x - x0, fy = y - y0;
  return (g[y0 * w + x0] * (1 - fx) + g[y0 * w + x1] * fx) * (1 - fy) + (g[y1 * w + x0] * (1 - fx) + g[y1 * w + x1] * fx) * fy;
}

interface Line { px: number; py: number; dx: number; dy: number }

/** Straight line through points (least squares, perpendicular distance). */
function fitLine(pts: Pt[]): Line {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (const p of pts) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my); syy += (p.y - my) ** 2; }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { px: mx, py: my, dx: Math.cos(angle), dy: Math.sin(angle) };
}

function intersect(a: Line, b: Line): Pt | null {
  const den = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(den) < 1e-6) return null;
  const t = ((b.px - a.px) * b.dy - (b.py - a.py) * b.dx) / den;
  return { x: a.px + t * a.dx, y: a.py + t * a.dy };
}

/**
 * What: makes rough corners exact. Along each side of the quad it looks
 * (at ~40 places) for the sharpest brightness step within `reach` pixels,
 * fits a straight line through those points (dropping strays), and puts
 * each corner where two neighbouring lines cross.
 * Why: the first search works on a tiny copy (1 px there ≈ 6 px in the
 * photo); a few pixels off makes the page edge wavy and the shape wrong.
 * It is also the final check: returns null ("not sure") unless EVERY side
 * really lies on a visible edge along most of its length. A shape whose
 * side runs through the middle of the page (one corner found in a shadow)
 * is dropped, and the user places the corners instead.
 */
export function refineQuad(rgba: Uint8ClampedArray, w: number, h: number, q: Quad, reach: number): Quad | null {
  // Colour channels separately: a green card header on brown wood is a
  // colour step more than a brightness step
  const chans = [0, 1, 2].map(c => {
    const a = new Uint8Array(w * h);
    for (let i = 0, j = c; i < a.length; i++, j += 4) a[i] = rgba[j];
    return a;
  });
  const lines: Line[] = [];
  for (let e = 0; e < 4; e++) {
    const a = q[e], b = q[(e + 1) % 4];
    const len = dist(a, b);
    if (len < 30) return null;
    const tx = (b.x - a.x) / len, ty = (b.y - a.y) / len;
    const nx = -ty, ny = tx;
    let pts: Pt[] = [];
    for (let k = 0; k <= 40; k++) {
      const t = 0.12 + 0.76 * (k / 40);                     // skip the corners themselves
      const cx = a.x + (b.x - a.x) * t, cy = a.y + (b.y - a.y) * t;
      let best = 0, bestS = 0;
      for (let s = -reach; s <= reach; s += 0.5) {
        let step = 0;
        for (const ch of chans) {
          const g1 = sampleGray(ch, w, h, cx + nx * (s + 1), cy + ny * (s + 1));
          const g0 = sampleGray(ch, w, h, cx + nx * (s - 1), cy + ny * (s - 1));
          if (g1 < 0 || g0 < 0) { step = -1; break; }
          step = Math.max(step, Math.abs(g1 - g0));
        }
        if (step > best) { best = step; bestS = s; }
      }
      // a strongest step at the very end of the search window is not the
      // edge itself (the edge is further away): skip it
      if (best >= 16 && Math.abs(bestS) < reach - 0.5) pts.push({ x: cx + nx * bestS, y: cy + ny * bestS });
    }
    if (pts.length < 23) return null;                     // edge seen along < 55 % of the side
    let line = fitLine(pts);
    const off = (p: Pt, l: Line) => Math.abs((p.x - l.px) * l.dy - (p.y - l.py) * l.dx);
    pts = pts.filter(p => off(p, line) < 1.5);
    if (pts.length < 18) return null;                     // not a straight edge
    line = fitLine(pts);
    lines.push(line);
  }
  const out: Pt[] = [];
  for (let i = 0; i < 4; i++) {
    const c = intersect(lines[(i + 3) % 4], lines[i]);
    // sampleGray works in pixel CENTRES (x = 3 is the middle of pixel 3);
    // the quad works in pixel EDGES (the middle of pixel 3 is 3.5)
    const p = c && { x: c.x + 0.5, y: c.y + 0.5 };
    if (!p || dist(p, q[i]) > reach * 2.5) return null;
    out.push({ x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) });
  }
  const refined = out as Quad;
  if (!isConvex(refined)) return null;
  // half a pixel inwards, so no thin line of table stays at the edge
  const cx = refined.reduce((s, p) => s + p.x, 0) / 4, cy = refined.reduce((s, p) => s + p.y, 0) / 4;
  return refined.map(p => {
    const d = Math.hypot(p.x - cx, p.y - cy) || 1;
    return { x: p.x + ((cx - p.x) / d) * 0.7, y: p.y + ((cy - p.y) / d) * 0.7 };
  }) as Quad;
}

/**
 * "How different from the table is each pixel?" The table's colour is the
 * middle colour of the photo's outer border (usually all table). Catches
 * parts of a card the brightness split misses: a coloured header band, a
 * dark logo strip. Returns null when the border is not one even colour.
 */
function tableDifference(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array | null {
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.04));
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x >= band && x < w - band && y >= band && y < h - band) continue;
    const i = (y * w + x) * 4;
    rs.push(rgba[i]); gs.push(rgba[i + 1]); bs.push(rgba[i + 2]);
  }
  const med = (a: number[]) => [...a].sort((p, q) => p - q)[a.length >> 1];   // copy: rs/gs/bs stay paired per pixel
  const mr = med(rs), mg = med(gs), mb = med(bs);
  // the border must be mostly one colour, or it is not "the table"
  let near = 0;
  for (let k = 0; k < rs.length; k++) if (Math.abs(rs[k] - mr) + Math.abs(gs[k] - mg) + Math.abs(bs[k] - mb) < 60) near++;
  if (near < rs.length * 0.7) return null;
  const diff = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < diff.length; i++, j += 4) {
    diff[i] = Math.min(255, (Math.abs(rgba[j] - mr) + Math.abs(rgba[j + 1] - mg) + Math.abs(rgba[j + 2] - mb)) >> 1);
  }
  return diff;
}

/**
 * Brightness with the room light divided out. The light on the table is
 * modelled as a smooth curved surface (a + bx + cy + dx² + ey² + fxy) fitted
 * to the photo's border (the table). The sheet lies in the same light, so
 * after dividing, white paper on a pale table or bedsheet is clearly
 * brighter everywhere, even where a lamp makes one side darker.
 * Returns null when the fit fails.
 */
function lightCorrected(soft: Uint8Array, w: number, h: number): Uint8Array | null {
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.04));
  const N = 6;
  const A = Array.from({ length: N }, () => new Float64Array(N + 1));
  const terms = (x: number, y: number) => [1, x, y, x * x, y * y, x * y];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    if (x >= band && x < w - band && y >= band && y < h - band) continue;
    const t = terms(x / w, y / h), z = soft[y * w + x];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) A[r][c] += t[r] * t[c];
      A[r][N] += t[r] * z;
    }
  }
  for (let c = 0; c < N; c++) {
    let p = c;
    for (let r = c + 1; r < N; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-9) return null;
    for (let r = 0; r < N; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k <= N; k++) A[r][k] -= f * A[c][k];
    }
  }
  const coef = A.map((row, i) => row[N] / row[i]);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = terms(x / w, y / h);
    let light = 0;
    for (let k = 0; k < N; k++) light += coef[k] * t[k];
    out[y * w + x] = Math.min(255, Math.max(0, (soft[y * w + x] / Math.max(8, light)) * 128));
  }
  return out;
}

/**
 * What: finds the sheet / card in the photo.
 * @param rgba pixels of a SMALL copy of the photo (about 640 px long)
 * @returns possible 4-corner shapes in those small-image pixels (may be empty)
 * Four ways of separating sheet and table are tried (brighter, darker,
 * brighter once the room light is divided out, different colour) and the
 * most sheet-like result wins.
 */
export function detectPageQuads(rgba: Uint8ClampedArray, w: number, h: number): Quad[] {
  const gray = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) gray[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  const soft = boxBlur(boxBlur(gray, w, h, 2), w, h, 2);
  const t = otsu(soft);
  const bright = new Uint8Array(soft.length);
  const dark = new Uint8Array(soft.length);
  for (let i = 0; i < soft.length; i++) {
    if (soft[i] > t) bright[i] = 1; else dark[i] = 1;
  }
  const masks = [bright, dark];
  const even = lightCorrected(soft, w, h);
  if (even) {
    const te = otsu(even);
    const lit = new Uint8Array(even.length);
    for (let i = 0; i < even.length; i++) if (even[i] > te) lit[i] = 1;
    masks.push(lit);
  }
  const diffRaw = tableDifference(rgba, w, h);
  if (diffRaw) {
    const diff = boxBlur(boxBlur(diffRaw, w, h, 2), w, h, 2);
    // "different" = beyond the table's own variation (wood grain, cloth
    // pattern) measured on the border, plus a margin
    const band = Math.max(2, Math.round(Math.min(w, h) * 0.04));
    const border: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x < band || x >= w - band || y < band || y >= h - band) border.push(diff[y * w + x]);
    }
    border.sort((a, b) => a - b);
    const td = Math.min(otsu(diff), border[Math.floor(border.length * 0.98)] + 12);
    const differs = new Uint8Array(diff.length);
    for (let i = 0; i < diff.length; i++) if (diff[i] > td) differs[i] = 1;
    masks.push(differs);
  }
  // Every sheet-like region is returned, biggest first (a split that leaves
  // out a coloured header band gives a neat but SMALLER rectangle). The
  // caller checks each against the real edges (refineQuad) and keeps the
  // first that fits on all four sides.
  return masks.map(m => bestRegion(m, w, h))
    .filter((c): c is Candidate => !!c && c.score >= 0.86)
    .sort((a, b) => b.area - a.area)
    .map(c => c.quad);
}
