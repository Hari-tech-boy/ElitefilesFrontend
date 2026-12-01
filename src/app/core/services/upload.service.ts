// ============================================================================
// EliteFiles | Upload Service
// ============================================================================
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ShareResult } from '../models/share.model';
import { uploadStage, uploadProgress, uploadError, setLastShare } from '../../state/upload/upload.state';

// Server error codes that mean "today's usage changed" — refresh the usage bar
const USAGE_ERROR_CODES = new Set(['DAILY_LIMIT_REACHED']);

@Injectable({ providedIn: 'root' })
export class UploadService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private api = environment.apiUrl;

  /**
   * What: sends the file to POST /upload and tracks progress in signals.
   * On error it keeps the server's message (e.g. "Custom passwords are a Pro
   * feature…") so the page can show the real reason instead of "try again".
   * `onUsageChanged` lets the page reload the "x of 3 used today" bar.
   * `purpose` (optional) is the stamp text; the server checks it again.
   * `idCard` (optional): "Aadhaar on one page" — `file` is the card's FRONT
   * photo, `idCard.back` the BACK, plus each side's quarter turn.
   * `printNote` (optional): copies + colour for the print shop.
   * `morePages` (optional): multi-page scan — `file` is page 1 and these
   * photos are pages 2..N, in order; the server makes one PDF of them.
   */
  uploadFile(
    file: File,
    password: string,
    expiry: number,
    onUsageChanged?: () => void,
    purpose = '',
    idCard?: { back: File; frontTurn: number; backTurn: number },
    printNote?: { copies: number; colour: boolean },
    morePages: File[] = []
  ): void {
    uploadStage.set('UPLOADING');
    uploadProgress.set(0);
    uploadError.set('');

    const formData = new FormData();
    formData.append('file', file);
    formData.append('expiryMinutes', String(expiry));
    if (password) {
      formData.append('password', password);
    }
    if (purpose) {
      formData.append('purpose', purpose);
    }
    if (printNote) {
      formData.append('copies', String(printNote.copies));
      formData.append('colour', printNote.colour ? 'colour' : 'bw');
    }
    if (morePages.length) {
      formData.append('layout', 'pages');
      for (const page of morePages) formData.append('pages', page);
    }
    if (idCard) {
      formData.append('layout', 'id-card');
      formData.append('back', idCard.back);
      formData.append('frontTurn', String(idCard.frontTurn));
      formData.append('backTurn', String(idCard.backTurn));
    }

    this.http.post<{ success: boolean; data: ShareResult }>(
      `${this.api}/upload`,
      formData,
      {
        reportProgress: true,
        observe: 'events',
      }
    ).subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress) {
          const pct = event.total ? Math.round((100 * event.loaded) / event.total) : 0;
          uploadProgress.set(pct);
          if (pct >= 100) {
            uploadStage.set('PROTECTING');
          }
        }
        if (event.type === HttpEventType.Response) {
          const body = event.body;
          if (body?.success && body.data) {
            // Hand the new share (incl. the one-time password) to share-success.
            // Kept apart from the form state, which the upload page resets
            // as soon as we navigate away.
            setLastShare(body.data);
            uploadStage.set('DONE');
            this.router.navigate(['/share-success', body.data.token]);
          }
        }
      },
      error: (err: HttpErrorResponse) => {
        const body = err.error as { message?: string; code?: string } | null;
        uploadError.set(body?.message || 'Upload failed. Please try again.');
        uploadStage.set('ERROR');
        if (body?.code && USAGE_ERROR_CODES.has(body.code)) onUsageChanged?.();
      },
    });
  }
}
