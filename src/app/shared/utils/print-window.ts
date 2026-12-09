// ============================================================================
// EliteFiles | Print window — did the browser's print window really open?
// ============================================================================
// What: calls window.print() for the pages already on the page and works out
//       what happened. A web page cannot ask the browser; it can only watch
//       the 'beforeprint' / 'afterprint' events and how long print() took.
// Why: the print-shop page counts a copy on the server BEFORE it calls
//       print(). If the browser ignores the call, that copy must not be lost,
//       and the decrypted pages must not stay on screen for ever.
// Facts (Chromium source, WHATWG HTML "printing steps"; checked 8 Dec 2026):
// - Desktop Chrome / Edge / Safari / Firefox stop the page inside print()
//   until the print window closes ('afterprint' fires before it returns).
// - Some phones return from print() at once while the system print screen
//   is still open (old Chrome Android; iOS Safari fires 'afterprint' early).
// - Chrome ignores print() without any event when print preview is turned
//   off (Android, the DisablePrintPreview admin policy) and calls come too
//   often (2, 2, 2, 4, 8 … 32 s apart), and always inside Android in-app
//   browsers (WebView) and when printing is disabled by an admin. A print()
//   called directly inside a click is never braked.
// ============================================================================

/** What became of one print() call. */
export type PrintWindowOutcome =
  | 'closed'      // it opened and is closed again (printed or cancelled: a page cannot tell)
  | 'open'        // it opened, but print() came back at once: the print screen may still be using the pages
  | 'not-opened'; // the browser ignored print(): nothing was shown

/**
 * A print() that took at least this long kept the page waiting while the
 * print window was on screen. Quicker means a phone that returns at once.
 */
export const PRINT_BLOCKED_MS = 500;

/** The parts of `window` this file uses (tests pass a fake). */
export interface PrintTarget {
  print(): void;
  addEventListener(type: 'beforeprint' | 'afterprint', listener: () => void): void;
  removeEventListener(type: 'beforeprint' | 'afterprint', listener: () => void): void;
}

/**
 * What: opens the print window and says what happened (see PrintWindowOutcome).
 * How: listens for 'beforeprint' (sent only when a print window really
 * starts) and 'afterprint' during the call, and times the call.
 * Call it straight from a click handler, with no await before it, when
 * retrying: Chrome then treats it as the user's own action and never brakes it.
 */
export function openPrintWindow(
  target: PrintTarget = window,
  now: () => number = () => performance.now(),
): PrintWindowOutcome {
  let before = false;
  let after = false;
  const onBefore = () => { before = true; };
  const onAfter = () => { after = true; };
  target.addEventListener('beforeprint', onBefore);
  target.addEventListener('afterprint', onAfter);
  const started = now();
  try {
    target.print();
  } catch {
    return 'not-opened'; // e.g. a sandboxed frame: treated like an ignored call
  } finally {
    target.removeEventListener('beforeprint', onBefore);
    target.removeEventListener('afterprint', onAfter);
  }
  if (!before) return 'not-opened';
  return after && now() - started >= PRINT_BLOCKED_MS ? 'closed' : 'open';
}
