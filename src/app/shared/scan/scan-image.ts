// ============================================================================
// EliteFiles | Scan image — loads a photo for the scan editor and makes the
// final scanned file
// ============================================================================
// What: the steps between "a photo" and "a clean, flat scan":
//   loadScanPhoto()  photo → upright pixels (≤ 4000 px) + a small copy for
//                    the screen + the corners found automatically
//   renderScan()     corners + look ('original' / 'enhanced' / 'bw') + turn
//                    → flat page pixels (small for the preview, full for the file)
//   scanBlurScore()  sharpness of 5 full-resolution patches of the page
//   scanToFile()     pixels → JPEG (colour) or lossless PNG (black & white)
// Corners are kept as fractions of the photo (0..1), so the same corners
// work on the small preview and on the full photo.
// Quality rules: the flat page never gets more pixels than the photo really
// has (no made-up detail) and is made at the size the print uses (300 dpi
// A4, 600 dpi card), so the server keeps the file exactly as made here.
// Privacy: all in this browser. The output has no EXIF / GPS data.
// ============================================================================
import { decodeUpright, UPLOAD_MAX_BYTES } from '../utils/camera-photo';
import { Pt, Quad, ScanKind, detectPageQuads, homography, outputSize, refineQuad } from './scan-geometry';
import { ScanFilter, enhance, rotate, sharpness, warp, Progress } from './scan-filters';

export type { Quad, ScanKind } from './scan-geometry';
export type { ScanFilter } from './scan-filters';
export type QuarterTurn = 0 | 90 | 180 | 270;

const FULL_LONG_SIDE = 4000;      // photo pixels kept for the final scan
const SCREEN_LONG_SIDE = 1400;    // small copy for the editor screen
const DETECT_LONG_SIDE = 640;     // tiny copy for finding the page
const PREVIEW_OUT_LONG = 1100;    // flat preview size

/** One photo opened in the scan editor. Call dispose() when finished. */
export interface ScanPhoto {
  width: number;                  // upright photo size (≤ 4000 px long)
  height: number;
  screenUrl: string;              // object URL of the small copy (for <img>)
  screen: HTMLCanvasElement;      // the small copy (for the magnifier)
  autoQuad: Quad | null;          // corners found automatically (0..1), or null
  /** @internal */ canvas: HTMLCanvasElement;
  /** @internal */ screenPixels: ImageData;
  dispose(): void;
}

/** What the user chose in the editor (kept so "Crop & enhance" can reopen it). */
export interface ScanChoice { quad: Quad; filter: ScanFilter; turn: QuarterTurn }

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('canvas unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/**
 * Reads only the part of the photo inside `box` (+ a small margin) and
 * returns those pixels with the quad moved to match. Phone memory: a whole
 * 12 MP photo is ~48 MB as pixels; the page or a test patch is often much less.
 */
function readArea(canvas: HTMLCanvasElement, quad: Quad, box: Pt[]): { src: ImageData; quad: Quad } {
  const xs = box.map(p => p.x), ys = box.map(p => p.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 3), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 3);
  const x1 = Math.min(canvas.width, Math.ceil(Math.max(...xs)) + 3), y1 = Math.min(canvas.height, Math.ceil(Math.max(...ys)) + 3);
  const src = ctx2d(canvas).getImageData(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
  return { src, quad: quad.map(p => ({ x: p.x - x0, y: p.y - y0 })) as Quad };
}

/** Corners in 0..1 → pixels of an image of size w × h. */
export function quadToPixels(q: Quad, w: number, h: number): Quad {
  return q.map(p => ({ x: p.x * w, y: p.y * h })) as Quad;
}

/**
 * What: opens a photo for scanning. Rejects with a short, user-friendly
 * reason when the photo cannot be read.
 */
export async function loadScanPhoto(file: File): Promise<ScanPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await decodeUpright(file, FULL_LONG_SIDE);
  } catch {
    throw new Error('This photo could not be read. It may be damaged; try another photo.');
  }
  try {
    const k = Math.min(1, FULL_LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = canvasOf(bitmap.width * k, bitmap.height * k);
    const ctx = ctx2d(canvas);
    ctx.fillStyle = '#ffffff';                 // transparent parts are white paper
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const ks = Math.min(1, SCREEN_LONG_SIDE / Math.max(canvas.width, canvas.height));
    const screen = canvasOf(canvas.width * ks, canvas.height * ks);
    const sctx = ctx2d(screen);
    sctx.drawImage(canvas, 0, 0, screen.width, screen.height);
    const screenPixels = sctx.getImageData(0, 0, screen.width, screen.height);
    const blob = await new Promise<Blob | null>(r => screen.toBlob(r, 'image/jpeg', 0.9));
    if (!blob) throw new Error('This photo could not be shown.');

    // find the page on a tiny grey copy
    const kd = Math.min(1, DETECT_LONG_SIDE / Math.max(canvas.width, canvas.height));
    const tiny = canvasOf(canvas.width * kd, canvas.height * kd);
    const tctx = ctx2d(tiny);
    tctx.drawImage(canvas, 0, 0, tiny.width, tiny.height);
    const tw = tiny.width, th = tiny.height;
    const candidates = detectPageQuads(tctx.getImageData(0, 0, tw, th).data, tw, th);
    tiny.width = 0; tiny.height = 0;
    // then make the corners exact on the bigger screen copy; the first
    // candidate whose four sides all sit on real edges wins. Not sure →
    // no automatic corners: the user drags them (never a wrong guess)
    let autoQuad: Quad | null = null;
    const sw = screen.width, sh = screen.height, up = sw / tw;
    search: for (const found of candidates) {
      const rough = found.map(p => ({ x: p.x * up, y: p.y * up })) as Quad;
      for (const reach of [Math.ceil(3.5 * up), Math.ceil(8 * up)]) {
        const exact = refineQuad(screenPixels.data, sw, sh, rough, reach);
        if (exact) { autoQuad = exact.map(p => ({ x: p.x / sw, y: p.y / sh })) as Quad; break search; }
      }
    }

    const screenUrl = URL.createObjectURL(blob);
    const photo: ScanPhoto = {
      width: canvas.width, height: canvas.height,
      screenUrl, screen, autoQuad, canvas, screenPixels,
      dispose() {
        URL.revokeObjectURL(screenUrl);
        canvas.width = 0; canvas.height = 0;
        screen.width = 0; screen.height = 0;
      },
    };
    return photo;
  } finally {
    bitmap.close();
  }
}

/**
 * What: the flat, cleaned page.
 * @param size 'preview' = about 1100 px for the screen; 'full' = print size
 */
export async function renderScan(
  photo: ScanPhoto, choice: ScanChoice, kind: ScanKind, size: 'preview' | 'full', progress?: Progress,
): Promise<ImageData> {
  const quadFull = quadToPixels(choice.quad, photo.width, photo.height);
  const out = outputSize(quadFull, kind, photo.width, photo.height);
  let W = out.width, H = out.height;
  let src: ImageData | null;
  let quad: Quad;
  if (size === 'preview') {
    const k = Math.min(1, PREVIEW_OUT_LONG / Math.max(W, H));
    W = Math.max(1, Math.round(W * k)); H = Math.max(1, Math.round(H * k));
    src = photo.screenPixels;
    quad = quadToPixels(choice.quad, src.width, src.height);
  } else {
    // When the page needs far fewer pixels than the photo has, shrink the
    // photo first with the browser's high-quality filter: a straight 2:1
    // pull would make letters jagged
    const edge = Math.max(
      Math.hypot(quadFull[1].x - quadFull[0].x, quadFull[1].y - quadFull[0].y),
      Math.hypot(quadFull[3].x - quadFull[0].x, quadFull[3].y - quadFull[0].y),
      Math.hypot(quadFull[2].x - quadFull[3].x, quadFull[2].y - quadFull[3].y),
      Math.hypot(quadFull[2].x - quadFull[1].x, quadFull[2].y - quadFull[1].y),
    );
    const k = Math.max(W, H) / Math.max(1, edge);
    if (k < 0.75) {
      const shrink = Math.min(1, k * 1.15);
      const c = canvasOf(photo.width * shrink, photo.height * shrink);
      const ctx = ctx2d(c);
      ctx.drawImage(photo.canvas, 0, 0, c.width, c.height);
      const small = quadToPixels(choice.quad, c.width, c.height);
      ({ src, quad } = readArea(c, small, small));
      c.width = 0; c.height = 0;
    } else {
      ({ src, quad } = readArea(photo.canvas, quadFull, quadFull));
    }
  }
  const h = homography(quad, W, H);
  const flat = await warp(src, h, W, H, undefined, f => progress?.(f * 0.45));
  src = null;                                  // photo pixels no longer needed: let them go
  await enhance(flat, choice.filter, f => progress?.(0.45 + f * 0.5));
  const turned = rotate(flat, choice.turn);
  progress?.(1);
  return turned;
}

/**
 * What: sharpness of the photo where it matters: 400 px patches of the
 * page at FULL print resolution (blur hides in small previews).
 * null = too little text or lines to judge.
 */
export async function scanBlurScore(photo: ScanPhoto, quadN: Quad, kind: ScanKind): Promise<number | null> {
  const quadFull = quadToPixels(quadN, photo.width, photo.height);
  const { width: W, height: H } = outputSize(quadFull, kind, photo.width, photo.height);
  const h = homography(quadFull, W, H);
  // where a point of the flat page lies in the photo
  const toPhoto = (u: number, v: number): Pt => {
    const den = h[6] * u + h[7] * v + 1;
    return { x: (h[0] * u + h[1] * v + h[2]) / den, y: (h[3] * u + h[4] * v + h[5]) / den };
  };
  const pw = Math.min(400, W), ph = Math.min(400, H);
  // centre + four spots around it; the sharpest one counts (a blank spot
  // cannot be judged, and one sharp spot proves the camera was focused)
  let best: number | null = null;
  for (const [fx, fy] of [[0.5, 0.5], [0.28, 0.3], [0.72, 0.3], [0.28, 0.7], [0.72, 0.7]]) {
    const area = {
      x: Math.round(Math.min(W - pw, Math.max(0, W * fx - pw / 2))),
      y: Math.round(Math.min(H - ph, Math.max(0, H * fy - ph / 2))),
      w: pw, h: ph,
    };
    // read only the photo pixels under this patch (not the whole photo)
    const corners = [toPhoto(area.x, area.y), toPhoto(area.x + pw, area.y), toPhoto(area.x + pw, area.y + ph), toPhoto(area.x, area.y + ph)];
    const part = readArea(photo.canvas, quadFull, corners);
    const s = sharpness(await warp(part.src, homography(part.quad, W, H), W, H, area));
    if (s !== null && (best === null || s > best)) best = s;
  }
  return best;
}

/**
 * Below this score the photo is called blurry. Calibrated on test photos of
 * an A4 page: sharp 1.2–1.6, blur 1.2 px 0.79, blur 2 px 0.55, 3+ px ≈ 0.45
 * (camera noise sets the floor). So blur of about 2 px and more is flagged.
 */
export const BLURRY_BELOW = 0.6;

/**
 * What: the finished scan as a file ready for upload.
 * Colour → JPEG 95 % (the server keeps these bytes as they are);
 * black & white → PNG (lossless: crisp letters, small file).
 * Falls back to a lighter JPEG only if the file would pass 10 MB.
 */
export async function scanToFile(img: ImageData, filter: ScanFilter, originalName: string): Promise<File> {
  const c = canvasOf(img.width, img.height);
  ctx2d(c).putImageData(img, 0, 0);
  const base = (originalName.replace(/\.[^.]*$/, '') || 'photo') + '-scan';
  const tries: [string, number | undefined][] = filter === 'bw'
    ? [['image/png', undefined], ['image/jpeg', 0.95]]
    : [['image/jpeg', 0.95], ['image/jpeg', 0.9], ['image/jpeg', 0.85]];
  try {
    for (const [type, q] of tries) {
      const blob = await new Promise<Blob | null>(r => c.toBlob(r, type, q));
      if (blob && blob.size <= UPLOAD_MAX_BYTES) {
        return new File([blob], base + (type === 'image/png' ? '.png' : '.jpg'), { type, lastModified: Date.now() });
      }
    }
  } finally {
    c.width = 0; c.height = 0;
  }
  throw new Error('The scan is too large to upload. Try the Black & white look.');
}
