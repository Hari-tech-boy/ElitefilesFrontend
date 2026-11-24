// ============================================================================
// EliteFiles | JWT Interceptor — Functional
// ============================================================================
// Reads accessToken() signal.
// Adds Authorization: Bearer header if token exists.
// On 401 TOKEN_EXPIRED → refreshes token → retries original request.
// ============================================================================

import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { from } from 'rxjs';
import { accessToken } from '../../state/auth/auth.state';
import { AuthService } from '../services/auth.service';

export const jwtInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const token = accessToken();

  // Skip auth header for refresh and public endpoints
  const isAuthEndpoint = req.url.includes('/auth/refresh') || req.url.includes('/auth/login') || req.url.includes('/auth/register');

  if (token && !isAuthEndpoint) {
    req = req.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    });
  }

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      // Only refresh on TOKEN_EXPIRED, not other 401s
      if (error.status === 401 && error.error?.code === 'TOKEN_EXPIRED' && !isAuthEndpoint) {
        return from(authService.refreshToken()).pipe(
          switchMap((newToken) => {
            const retryReq = req.clone({
              setHeaders: { Authorization: `Bearer ${newToken}` },
            });
            return next(retryReq);
          }),
          catchError((refreshError) => {
            // Refresh failed — logout
            authService.logout();
            return throwError(() => refreshError);
          })
        );
      }
      return throwError(() => error);
    })
  );
};
