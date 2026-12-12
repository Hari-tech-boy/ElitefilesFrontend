// ============================================================================
// EliteFiles | Auth Service
// ============================================================================
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

import { LoginDto, RegisterDto, AuthResponse, RefreshResponse, User, toUser } from '../models/user.model';
import { setAuth, clearAuth, setAccessToken, setAuthUser } from '../../state/auth/auth.state';
import { SocketService } from './socket.service';
import { clearProStatus } from '../../state/subscription/subscription.state';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private socketService = inject(SocketService);
  private api = environment.apiUrl;

  /**
   * What: signs in, stores the access token in a Signal and opens /upload.
   * `remember` is always sent (default false), so the server knows whether
   * the refresh cookie may outlive the browser ("Keep me signed in").
   */
  async login(dto: LoginDto): Promise<void> {
    const body: LoginDto = { email: dto.email, password: dto.password, remember: dto.remember ?? false };
    const res = await firstValueFrom(
      this.http.post<AuthResponse>(`${this.api}/auth/login`, body, { withCredentials: true })
    );
    setAuth(res.data.accessToken, toUser(res.data.user));
    this.router.navigate(['/upload']);
  }

  /**
   * What: after a page reload, logs the user back in from the httpOnly
   *       refresh cookie (the access token lived only in memory and is gone).
   * Why: before this, pressing F5 always sent Priya back to the login page.
   * How it connects: called once at app start (main.ts, provideAppInitializer)
   *       BEFORE the first route loads, so authGuard already sees the user.
   * Never throws: no cookie / expired cookie / server down → just logged out.
   * Max wait 5 s, so a slow server never blocks the app from opening.
   */
  async restoreSession(): Promise<boolean> {
    try {
      const res = await firstValueFrom(
        this.http.post<RefreshResponse>(`${this.api}/auth/refresh`, {}, { withCredentials: true })
          .pipe(timeout(5000))
      );
      if (!res.data?.accessToken || !res.data.user) return false;
      setAuth(res.data.accessToken, toUser(res.data.user));
      return true;
    } catch {
      return false;
    }
  }

  async register(dto: RegisterDto): Promise<void> {
    await firstValueFrom(
      this.http.post(`${this.api}/auth/register`, dto)
    );
    this.router.navigate(['/login']);
  }

  /**
   * What: signs out on this browser.
   * Order: close live sockets FIRST (the owner socket sits in this user's
   * room, and the next person on this PC must never receive their events),
   * then tell the server (it clears the cookie and closes any other /shares
   * sockets of this user). Closing first also means our own socket is already
   * gone when the server's "disconnect" arrives, so nothing tries to
   * reconnect it. (Also runs when a refresh fails — the jwt interceptor
   * calls logout().)
   */
  async logout(): Promise<void> {
    this.socketService.disconnectOwner();
    this.socketService.disconnectViewer();
    try {
      await firstValueFrom(
        this.http.post(`${this.api}/auth/logout`, {}, { withCredentials: true })
      );
    } catch {
      // Continue logout even if API call fails
    }
    clearAuth();
    clearProStatus();
    this.router.navigate(['/login']);
  }

  async refreshToken(): Promise<string> {
    const res = await firstValueFrom(
      this.http.post<RefreshResponse>(`${this.api}/auth/refresh`, {}, { withCredentials: true })
    );
    setAccessToken(res.data.accessToken);
    // Keep the user (and plan) current, e.g. right after Pro is bought
    if (res.data.user) setAuthUser(toUser(res.data.user));
    return res.data.accessToken;
  }

  async me(): Promise<void> {
    const res = await firstValueFrom(
      this.http.post<{ success: boolean; data: { user: User } }>(`${this.api}/auth/me`, {})
    );
    setAuthUser(toUser(res.data.user));
  }
}
