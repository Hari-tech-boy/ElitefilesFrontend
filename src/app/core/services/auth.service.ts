// ============================================================================
// EliteFiles | Auth Service
// ============================================================================
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { LoginDto, RegisterDto, AuthResponse, RefreshResponse, User } from '../models/user.model';
import { setAuth, clearAuth, setAccessToken, setAuthUser } from '../../state/auth/auth.state';
import { SocketService } from './socket.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private socketService = inject(SocketService);
  private api = environment.apiUrl;

  async login(dto: LoginDto): Promise<void> {
    const res = await firstValueFrom(
      this.http.post<AuthResponse>(`${this.api}/auth/login`, dto, { withCredentials: true })
    );
    setAuth(res.data.accessToken, res.data.user);
    this.router.navigate(['/upload']);
  }

  async register(dto: RegisterDto): Promise<void> {
    await firstValueFrom(
      this.http.post(`${this.api}/auth/register`, dto)
    );
    this.router.navigate(['/login']);
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(
        this.http.post(`${this.api}/auth/logout`, {}, { withCredentials: true })
      );
    } catch {
      // Continue logout even if API call fails
    }
    // Close live connections first: the owner socket sits in this user's
    // room, and the next person on this PC must never receive their events.
    // (Also runs when a refresh fails — the jwt interceptor calls logout().)
    this.socketService.disconnectOwner();
    this.socketService.disconnectViewer();
    clearAuth();
    this.router.navigate(['/login']);
  }

  async refreshToken(): Promise<string> {
    const res = await firstValueFrom(
      this.http.post<RefreshResponse>(`${this.api}/auth/refresh`, {}, { withCredentials: true })
    );
    setAccessToken(res.data.accessToken);
    return res.data.accessToken;
  }

  async me(): Promise<void> {
    const res = await firstValueFrom(
      this.http.post<{ success: boolean; data: { user: User } }>(`${this.api}/auth/me`, {})
    );
    setAuthUser(res.data.user);
  }
}
