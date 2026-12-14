// ============================================================================
// EliteFiles | Owner dashboard service
// ============================================================================
// What: loads GET /api/admin/stats (only works for the app owner; everyone
//       else gets 404 from the server).
// How it connects: used only by admin-dashboard.component.ts, so it lives in
//       the lazy /admin chunk and adds nothing to the first page load.
// ============================================================================
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AdminStats } from './admin.model';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private http = inject(HttpClient);

  /**
   * What: fetches every dashboard number.
   * Throws an Error with a readable message (no server details).
   */
  async loadStats(): Promise<AdminStats> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ success: boolean; data: AdminStats }>(`${environment.apiUrl}/admin/stats`)
      );
      return res.data;
    } catch (err) {
      const status = err instanceof HttpErrorResponse ? err.status : 0;
      if (status === 404) throw new Error('This page is only for the app owner.');
      if (status === 429) throw new Error('Too many refreshes. Wait a minute and try again.');
      if (status === 0) throw new Error('Cannot reach the server. Check that the backend is running.');
      throw new Error('Could not load the numbers. Please try again.');
    }
  }
}
