// ============================================================================
// EliteFiles | Print note — "Print 2 copies · Colour" (the SAME rules as the server)
// ============================================================================
// What: how many copies the shop should print (1–10) and colour or black &
//       white. Chosen on the upload page, shown on the share-success page,
//       added to the WhatsApp message, and shown in big letters to the print
//       shop next to the Print button.
// Where it travels: inside the encrypted PDF (two short texts in its
//       information section: EFCopies, EFColour), so no database change is
//       needed and only someone with the password can read it.
// Copy of: backend/src/modules/pdf/print-note/print-note.ts. If you change a
//       rule there, change it here too.
// ============================================================================

export const MAX_COPIES = 10;

export interface PrintNote {
  copies: number;    // 1..MAX_COPIES
  colour: boolean;   // true = colour, false = black & white
}

/** "Print 2 copies · Colour" / "Print 1 copy · Black & white" */
export function printNoteText(note: PrintNote): string {
  return `Print ${note.copies} ${note.copies === 1 ? 'copy' : 'copies'} · ${note.colour ? 'Colour' : 'Black & white'}`;
}

/** For the WhatsApp message: "Please print 2 copies in colour." */
export function printNoteSentence(note: PrintNote): string {
  return `Please print ${note.copies} ${note.copies === 1 ? 'copy' : 'copies'} in ${note.colour ? 'colour' : 'black & white'}.`;
}

/**
 * What: reads the note from pdf.js document info (`info.Custom`), or null
 * for files shared before this feature (or anything that does not look right).
 */
export function readPrintNote(info: unknown): PrintNote | null {
  const custom = (info as { Custom?: Record<string, unknown> } | null)?.Custom;
  if (!custom) return null;
  const copies = Number(custom['EFCopies']);
  const colour = custom['EFColour'];
  if (!Number.isInteger(copies) || copies < 1 || copies > MAX_COPIES) return null;
  if (colour !== 'colour' && colour !== 'bw') return null;
  return { copies, colour: colour === 'colour' };
}
