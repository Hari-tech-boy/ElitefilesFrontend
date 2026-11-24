// ============================================================================
// EliteFiles | Share Service
// ============================================================================
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Share, ShareStatus, DailyUsage } from '../models/share.model';
import { activeShares, shareHistory, dailyUsage } from '../../state/share/share.state';

@Injectable({ providedIn: 'root' })
export class ShareService {
  private http = inject(HttpClient);
  private api = environment.apiUrl;

  async getActiveShares(): Promise<void> {
    const res = await firstValueFrom(
      this.http.get<{ success: boolean; data: Share[] }>(`${this.api}/share/active`)
    );
    activeShares.set(res.data);
  }

  async getShareHistory(): Promise<void> {
    const res = await firstValueFrom(
      this.http.get<{ success: boolean; data: Share[] }>(`${this.api}/share/history`)
    );
    shareHistory.set(res.data);
  }

  async revokeShare(token: string): Promise<void> {
    await firstValueFrom(
      this.http.delete(`${this.api}/share/${token}/revoke`)
    );
    // Remove from active shares signal
    activeShares.update(list => list.filter(s => s.token !== token));
  }

  async getShareStatus(token: string): Promise<ShareStatus> {
    const res = await firstValueFrom(
      this.http.get<{ success: boolean; data: ShareStatus }>(`${this.api}/share/${token}/status`)
    );
    return res.data;
  }

  async getDailyUsage(): Promise<void> {
    const res = await firstValueFrom(
      this.http.get<{ success: boolean; data: DailyUsage }>(`${this.api}/share/daily-usage`)
    );
    dailyUsage.set(res.data);
  }

  openShare(token: string, password: string) {
    return this.http.post(`${this.api}/share/${token}/open`, { password }, {
      responseType: 'blob',
      observe: 'response',
    });
  }
}
