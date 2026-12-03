// ============================================================================
// EliteFiles | Share Service
// ============================================================================
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Share, ShareStatus, DailyUsage } from '../models/share.model';
import { activeShares, shareHistory, dailyUsage } from '../../state/share/share.state';

// Share tokens are UUIDs (made by the server in token.service). Anything else
// in the URL is a typo or a crafted link.
const SHARE_TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * What: true only when the :token from the URL looks like a real share token.
 * Why: the router decodes %2F, so a crafted link like /share/..%2F..%2Fx could
 * otherwise point our API call at a different endpoint. Pages show "Link not
 * valid" for anything else and never call the API with it.
 */
export function isShareToken(token: string | null | undefined): token is string {
  return typeof token === 'string' && SHARE_TOKEN_RE.test(token);
}

/**
 * What: the API URL for one share, e.g. `/api/share/<token>/status`.
 * Why: encodeURIComponent keeps the token inside its own path segment, even if
 * a caller forgot to check it with isShareToken() first.
 */
export function shareApiUrl(token: string, action: 'open' | 'printed' | 'status' | 'revoke'): string {
  return `${environment.apiUrl}/share/${encodeURIComponent(token)}/${action}`;
}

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
      this.http.delete(shareApiUrl(token, 'revoke'))
    );
    // Remove from active shares signal
    activeShares.update(list => list.filter(s => s.token !== token));
  }

  async getShareStatus(token: string): Promise<ShareStatus> {
    const res = await firstValueFrom(
      this.http.get<{ success: boolean; data: ShareStatus }>(shareApiUrl(token, 'status'))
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
    return this.http.post(shareApiUrl(token, 'open'), { password }, {
      responseType: 'blob',
      observe: 'response',
    });
  }
}
