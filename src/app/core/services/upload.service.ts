// ============================================================================
// EliteFiles | Upload Service
// ============================================================================
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEventType } from '@angular/common/http';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ShareResult } from '../models/share.model';
import { uploadStage, uploadProgress, uploadResult, uploadPassword } from '../../state/upload/upload.state';

@Injectable({ providedIn: 'root' })
export class UploadService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private api = environment.apiUrl;

  uploadFile(file: File, password: string, expiry: number): void {
    uploadStage.set('UPLOADING');
    uploadProgress.set(0);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('expiryMinutes', String(expiry));
    if (password) {
      formData.append('password', password);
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
            uploadResult.set(body.data);
            if (body.data.password) {
              uploadPassword.set(body.data.password);
            }
            uploadStage.set('DONE');
            this.router.navigate(['/share-success', body.data.token]);
          }
        }
      },
      error: () => {
        uploadStage.set('ERROR');
      },
    });
  }
}
