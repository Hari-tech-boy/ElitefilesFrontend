// ============================================================================
// EliteFiles | pdf.js loader — one copy for the whole app
// ============================================================================
// What: loads pdf.js only when a page needs it (it is ~300 kB, so it is not
//       part of the app's first download).
// Who uses it: the print-shop page (shows the shared document) and the upload
//       page (preview of a PDF before it is locked).
// The worker file is served by this app itself (copied from pdfjs-dist by
// angular.json), not from a CDN, so the version always matches and the
// browser never contacts a third-party site. Loaded once, then cached.
// ============================================================================

let pdfJsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

export function loadPdfJs(): Promise<typeof import('pdfjs-dist')> {
  pdfJsPromise ??= import('pdfjs-dist').then(lib => {
    lib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    return lib;
  }).catch(err => {
    pdfJsPromise = null; // a network hiccup must not break every later try
    throw err;
  });
  return pdfJsPromise;
}

/**
 * Safe options for every getDocument() call: no eval (strict CSP, safer font
 * handling) and no XFA forms (never needed).
 */
export const SAFE_PDF_OPTIONS = { isEvalSupported: false, enableXfa: false } as const;
