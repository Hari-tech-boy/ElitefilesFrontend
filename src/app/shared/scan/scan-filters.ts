// ============================================================================
// EliteFiles | Scan filters — flatten, clean and sharpen a photographed page
// ============================================================================
// What (all on the phone, on raw pixels, no library):
//   - warp(): makes the flat page. For every output pixel it asks the
//     perspective formula (scan-geometry.ts homography) where that point is
//     in the photo and blends the 4 nearest photo pixels (bilinear).
//   - enhance(): the CamScanner-style clean-up:
//       'enhanced' = paper turns white, shadows and the yellow light cast are
//                    removed (each colour is balanced against the paper),
//                    text gets darker and a little sharper, colours stay
//                    (stamps, photo on the card, signatures in blue)
//       'bw'       = black text on pure white paper (best for text pages;
//                    saved as lossless PNG)
//       'original' = only flattened, colours as photographed
//   - sharpness(): tells a blurry photo from a sharp one, so the user can
//     retake it (no filter can bring back detail the camera never caught).
// How the shadow removal works: the page is cut into a grid of about 32×45
// cells. In each cell the bright end of the grey levels is the paper there.
// Cells that are not paper (a photo, a dark logo) are filled in from their
// neighbours. Dividing every pixel by that smooth "paper map" makes the whole
// sheet evenly white, whether the corner was in shadow or under a lamp.
// Long loops pause now and then (yieldIfBusy) so the page never freezes.
// ============================================================================

export type ScanFilter = 'original' | 'enhanced' | 'bw';

/** Called with 0..1 while a long job runs (for a progress bar). */
export type Progress = (fraction: number) => void;

let lastYield = 0;
/** Lets the browser draw (spinner, progress) when a loop has run > 30 ms. */
async function yieldIfBusy(): Promise<void> {
  const now = performance.now();
  if (now - lastYield > 30) {
    await new Promise(r => setTimeout(r, 0));
    lastYield = performance.now();
  }
}

/**
 * What: the flat page, W × H pixels, pulled out of the photo `src`.
 * @param h homography from scan-geometry.ts (output → photo coordinates)
 * @param area optional part of the output to make (used for the
 *             full-resolution blur check on a small patch)
 */
export async function warp(
  src: ImageData, h: number[], W: number, H: number,
  area: { x: number; y: number; w: number; h: number } = { x: 0, y: 0, w: W, h: H },
  progress?: Progress,
): Promise<ImageData> {
  const out = new ImageData(area.w, area.h);
  const o = out.data, s = src.data;
  const sw = src.width, sh = src.height;
  const [a, b, c, d, e, f, g, hh] = h;
  for (let row = 0; row < area.h; row++) {
    const v = area.y + row + 0.5;
    for (let col = 0; col < area.w; col++) {
      const u = area.x + col + 0.5;
      const den = g * u + hh * v + 1;
      // photo position, shifted so pixel centres sit on whole numbers
      let x = (a * u + b * v + c) / den - 0.5;
      let y = (d * u + e * v + f) / den - 0.5;
      if (x < 0) x = 0; else if (x > sw - 1) x = sw - 1;
      if (y < 0) y = 0; else if (y > sh - 1) y = sh - 1;
      const x0 = x | 0, y0 = y | 0;
      const x1 = x0 < sw - 1 ? x0 + 1 : x0, y1 = y0 < sh - 1 ? y0 + 1 : y0;
      const fx = x - x0, fy = y - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const oi = (row * area.w + col) * 4;
      o[oi] = s[i00] * w00 + s[i10] * w10 + s[i01] * w01 + s[i11] * w11;
      o[oi + 1] = s[i00 + 1] * w00 + s[i10 + 1] * w10 + s[i01 + 1] * w01 + s[i11 + 1] * w11;
      o[oi + 2] = s[i00 + 2] * w00 + s[i10 + 2] * w10 + s[i01 + 2] * w01 + s[i11 + 2] * w11;
      o[oi + 3] = 255;
    }
    if ((row & 15) === 0) { progress?.(row / area.h); await yieldIfBusy(); }
  }
  return out;
}

/** Grey level of each pixel (Rec. 601 weights, like most scanners). */
export function toGray(img: ImageData): Uint8Array {
  const d = img.data, n = img.width * img.height;
  const g = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
  return g;
}

// ── Paper map (for shadow / light removal) ─────────────────────────────────

interface PaperMap { grid: Float32Array; gw: number; gh: number; cell: number; ok: Uint8Array }

/**
 * The paper's brightness across the page, as a smooth grid (see file header).
 * @param value one channel per pixel (grey, or red / green / blue)
 * @param paperCells which cells are paper; when given (from the grey map),
 *   every colour channel fills in exactly the same non-paper cells
 */
function paperMap(value: (i: number) => number, W: number, H: number, paperCells?: Uint8Array): PaperMap {
  const cell = Math.max(8, Math.ceil(Math.max(W, H) / 32));
  const gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
  const BINS = 64;
  const hist = new Uint32Array(gw * gh * BINS);
  for (let y = 0; y < H; y++) {
    const cy = ((y / cell) | 0) * gw;
    for (let x = 0; x < W; x++) hist[(cy + ((x / cell) | 0)) * BINS + (value(y * W + x) >> 2)]++;
  }
  // bright end (90th percentile) of each cell = the paper there
  const grid = new Float32Array(gw * gh);
  for (let k = 0; k < gw * gh; k++) {
    let total = 0;
    for (let b = 0; b < BINS; b++) total += hist[k * BINS + b];
    let need = total * 0.1, b = BINS - 1;
    for (; b > 0; b--) { need -= hist[k * BINS + b]; if (need <= 0) break; }
    grid[k] = b * 4 + 2;
  }
  // Which cells are paper? Start from the clearly bright ones and grow into
  // neighbours whose brightness changes SMOOTHLY (≥ 85 % of an accepted
  // neighbour). A shadow fades gradually, so it is reached and corrected;
  // a photo, a dark logo or a black box starts abruptly, so it is not.
  const sorted = Array.from(grid).sort((p, q) => p - q);
  const paper = sorted[Math.floor(sorted.length * 0.75)];
  const ok = new Uint8Array(gw * gh);
  let okCount = 0;
  if (paperCells) {
    for (let k = 0; k < grid.length; k++) if (paperCells[k]) { ok[k] = 1; okCount++; }
  } else {
    for (let k = 0; k < grid.length; k++) if (grid[k] >= paper * 0.95) { ok[k] = 1; okCount++; }
    for (let grew = true, pass = 0; grew && pass < gw * gh; pass++) {
      grew = false;
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const k = y * gw + x;
        if (ok[k]) continue;
        for (let dy = -1; dy <= 1 && !ok[k]; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const nk = ny * gw + nx;
          if (ok[nk] && grid[k] >= grid[nk] * 0.85) { ok[k] = 1; okCount++; grew = true; break; }
        }
      }
    }
  }
  const isPaper = ok.slice();
  if (!okCount) { grid.fill(paper); ok.fill(1); okCount = grid.length; }
  // fill the non-paper cells from their paper neighbours, ring by ring
  for (let pass = 0; pass < gw + gh && okCount < grid.length; pass++) {
    const add: [number, number][] = [];
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const k = y * gw + x;
      if (ok[k]) continue;
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const nk = ny * gw + nx;
        if (ok[nk]) { sum += grid[nk]; n++; }
      }
      if (n) add.push([k, sum / n]);
    }
    for (const [k, v] of add) { grid[k] = v; ok[k] = 1; okCount++; }
  }
  // smooth it twice (3×3), so the correction has no visible steps
  for (let pass = 0; pass < 2; pass++) {
    const copy = grid.slice();
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        sum += copy[ny * gw + nx]; n++;
      }
      grid[y * gw + x] = sum / n;
    }
  }
  return { grid, gw, gh, cell, ok: isPaper };
}

/** Paper brightness at pixel (x, y): bilinear between cell centres. */
function paperAt(m: PaperMap, x: number, y: number): number {
  let gx = (x + 0.5) / m.cell - 0.5, gy = (y + 0.5) / m.cell - 0.5;
  if (gx < 0) gx = 0; else if (gx > m.gw - 1) gx = m.gw - 1;
  if (gy < 0) gy = 0; else if (gy > m.gh - 1) gy = m.gh - 1;
  const x0 = gx | 0, y0 = gy | 0;
  const x1 = Math.min(m.gw - 1, x0 + 1), y1 = Math.min(m.gh - 1, y0 + 1);
  const fx = gx - x0, fy = gy - y0;
  const g = m.grid;
  return (g[y0 * m.gw + x0] * (1 - fx) + g[y0 * m.gw + x1] * fx) * (1 - fy)
       + (g[y1 * m.gw + x0] * (1 - fx) + g[y1 * m.gw + x1] * fx) * fy;
}

/** The dark end of the page (1st percentile), sampled on every 3rd pixel. */
function blackPoint(values: (i: number) => number, n: number): number {
  const hist = new Uint32Array(256);
  let count = 0;
  for (let i = 0; i < n; i += 3) { hist[Math.max(0, Math.min(255, values(i) | 0))]++; count++; }
  let need = count * 0.01, v = 0;
  for (; v < 255; v++) { need -= hist[v]; if (need <= 0) break; }
  return v;
}

// ── Sharpening ─────────────────────────────────────────────────────────────

/**
 * Unsharp mask (radius 1): out = pixel + amount × (pixel − its 3×3 average).
 * Makes text edges crisper without the halo of a strong sharpen.
 */
async function sharpen(img: ImageData, amount: number): Promise<void> {
  const W = img.width, H = img.height, d = img.data;
  const src = d.slice();
  for (let y = 0; y < H; y++) {
    const y0 = y > 0 ? y - 1 : y, y1 = y < H - 1 ? y + 1 : y;
    for (let x = 0; x < W; x++) {
      const x0 = x > 0 ? x - 1 : x, x1 = x < W - 1 ? x + 1 : x;
      const i = (y * W + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const avg = (
          src[(y0 * W + x0) * 4 + ch] + src[(y0 * W + x) * 4 + ch] + src[(y0 * W + x1) * 4 + ch] +
          src[(y * W + x0) * 4 + ch] + src[i + ch] + src[(y * W + x1) * 4 + ch] +
          src[(y1 * W + x0) * 4 + ch] + src[(y1 * W + x) * 4 + ch] + src[(y1 * W + x1) * 4 + ch]
        ) / 9;
        d[i + ch] = src[i + ch] + amount * (src[i + ch] - avg);   // Uint8ClampedArray clamps 0..255
      }
    }
    if ((y & 31) === 0) await yieldIfBusy();
  }
}

// ── The filters ────────────────────────────────────────────────────────────

const PAPER_TARGET = 240;   // paper brightness after the shadow correction

/**
 * What: applies the chosen look to the flat page, in place.
 * 'original' leaves the pixels exactly as photographed (no sharpening).
 */
export async function enhance(img: ImageData, filter: ScanFilter, progress?: Progress): Promise<void> {
  if (filter === 'original') return;
  const W = img.width, H = img.height, d = img.data, n = W * H;
  const gray = toGray(img);
  const map = paperMap(i => gray[i], W, H);
  progress?.(0.15);
  await yieldIfBusy();

  // gain per pixel (black & white): how much brighter the paper must get to be white
  const gainRow = new Float32Array(W);
  const gainOf = (y: number) => {
    for (let x = 0; x < W; x++) gainRow[x] = Math.min(3, Math.max(1, PAPER_TARGET / Math.max(1, paperAt(map, x, y))));
  };

  if (filter === 'enhanced') {
    // One paper map per colour: dividing each colour by the paper's own
    // colour there turns cream / yellow lamp-lit paper neutral white, while
    // blue ink and a red seal keep their colour (white balance on the paper)
    const mapR = paperMap(i => d[i * 4], W, H, map.ok);
    const mapG = paperMap(i => d[i * 4 + 1], W, H, map.ok);
    const mapB = paperMap(i => d[i * 4 + 2], W, H, map.ok);
    progress?.(0.25);
    await yieldIfBusy();
    const MAX_GAIN = 2.5;
    const gainFor = (m: PaperMap, x: number, y: number) => Math.min(MAX_GAIN, Math.max(1, PAPER_TARGET / Math.max(1, paperAt(m, x, y))));
    // black point after correction (sampled with the grey map); capped low
    // so dark parts of a photo on the page (hair, eyes) keep their detail
    const black = Math.min(50, blackPoint(i => gray[i] * gainFor(map, i % W, (i / W) | 0), n));
    // white point a little BELOW the paper level: camera noise in the paper
    // (±10 levels) lands on pure white instead of grey speckles
    const scale = 255 / (PAPER_TARGET - 14 - black);
    const SAT = 1.12;
    const gR = new Float32Array(W), gG = new Float32Array(W), gB = new Float32Array(W);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) { gR[x] = gainFor(mapR, x, y); gG[x] = gainFor(mapG, x, y); gB[x] = gainFor(mapB, x, y); }
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        let r = (d[i] * gR[x] - black) * scale;
        let g = (d[i + 1] * gG[x] - black) * scale;
        let b = (d[i + 2] * gB[x] - black) * scale;
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        r = l + (r - l) * SAT; g = l + (g - l) * SAT; b = l + (b - l) * SAT;
        d[i] = r; d[i + 1] = g; d[i + 2] = b;               // clamped to 0..255
      }
      if ((y & 31) === 0) { progress?.(0.25 + 0.45 * (y / H)); await yieldIfBusy(); }
    }
    await sharpen(img, 0.6);
  } else {
    // 'bw': evenly lit grey, then a steep curve: paper → white, ink → black,
    // with soft (anti-aliased) letter edges so small text stays readable
    const norm = new Uint8ClampedArray(n);
    for (let y = 0; y < H; y++) {
      gainOf(y);
      for (let x = 0; x < W; x++) norm[y * W + x] = gray[y * W + x] * gainRow[x];
      if ((y & 31) === 0) { progress?.(0.15 + 0.4 * (y / H)); await yieldIfBusy(); }
    }
    const black = blackPoint(i => norm[i], n);
    const lo = Math.min(130, black + 40);
    const hi = 205;
    const scale = 255 / (hi - lo);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const v = (norm[i] - lo) * scale;
      d[j] = d[j + 1] = d[j + 2] = v;                         // clamped to 0..255
    }
    progress?.(0.7);
    await sharpen(img, 0.5);
  }
  progress?.(1);
}

/** Turns the page a quarter turn clockwise (90), half (180) or three quarters (270). */
export function rotate(img: ImageData, turn: 0 | 90 | 180 | 270): ImageData {
  if (!turn) return img;
  const W = img.width, H = img.height;
  const side = turn === 90 || turn === 270;
  const out = new ImageData(side ? H : W, side ? W : H);
  const s = new Uint32Array(img.data.buffer), o = new Uint32Array(out.data.buffer);
  const OW = out.width;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = s[y * W + x];
    if (turn === 90) o[x * OW + (H - 1 - y)] = v;
    else if (turn === 180) o[(H - 1 - y) * OW + (W - 1 - x)] = v;
    else o[(W - 1 - x) * OW + y] = v;
  }
  return out;
}

// ── Blur check ─────────────────────────────────────────────────────────────

/**
 * What: how crisp the edges in this patch are, from 0 (very soft) upwards,
 * or null when the patch has too little text/lines to judge (blank paper).
 * How: at a sharp edge the brightness changes over 1–2 pixels, so the
 * second difference (Laplacian) is big compared with the first (gradient).
 * At a blurred edge the change is spread out and that ratio drops.
 * Measured on a patch at FULL output resolution (a small preview hides blur).
 */
export function sharpness(img: ImageData): number | null {
  const W = img.width, H = img.height;
  const g = toGray(img);
  // Is there anything to judge? (blank paper is neither sharp nor blurry)
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) hist[g[i]]++;
  const pct = (p: number) => { let need = g.length * p, v = 0; for (; v < 255; v++) { need -= hist[v]; if (need <= 0) break; } return v; };
  if (pct(0.99) - pct(0.01) < 60) return null;
  // The edges = the strongest 30 % of this patch's own gradients, so a
  // soft (blurry) patch is measured on its own soft edges too
  const mag = new Float32Array(W * H);
  let top = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const gx = (g[i - W + 1] + 2 * g[i + 1] + g[i + W + 1]) - (g[i - W - 1] + 2 * g[i - 1] + g[i + W - 1]);
    const gy = (g[i + W - 1] + 2 * g[i + W] + g[i + W + 1]) - (g[i - W - 1] + 2 * g[i - W] + g[i - W + 1]);
    mag[i] = Math.hypot(gx, gy);
    if (mag[i] > top) top = mag[i];
  }
  if (top < 1) return null;
  let lapSum = 0, gradSum = 0;
  const limit = top * 0.3;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (mag[i] < limit) continue;
    gradSum += mag[i];
    lapSum += Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W]);
  }
  return gradSum ? (lapSum / gradSum) * 10 : null;
}
