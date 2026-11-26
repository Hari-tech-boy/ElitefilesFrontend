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
import { environment } from '../../../environments/environment';

// Our own API. The token is only ever sent to URLs under this prefix.
const API_PREFIX = environment.apiUrl + '/';

// Endpoints that must NOT carry the access token (exact URLs, not "contains").
const NO_TOKEN_URLS = new Set([
  `${environment.apiUrl}/auth/refresh`,
  `${environment.apiUrl}/auth/login`,
  `${environment.apiUrl}/auth/register`,
]);

/**
 * What: adds "Authorization: Bearer <access token>" to calls to OUR API, and
 * refreshes the token once when the server says TOKEN_EXPIRED.
 * Why the checks: a call to any other host (a payment or map API later) must
 * never receive Priya's token, so the header is added only when the URL
 * starts with environment.apiUrl + '/'. The auth endpoints are matched
 * exactly, so a URL that merely contains "/auth/login" is not skipped by mistake.
 */
export const jwtInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const token = accessToken();

  const isApi = req.url.startsWith(API_PREFIX);
  // Ignore a ?query when matching the auth endpoints exactly
  const isAuthEndpoint = NO_TOKEN_URLS.has(req.url.split('?')[0]);
  const needsToken = isApi && !isAuthEndpoint;

  if (token && needsToken) {
    req = req.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    });
  }

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      // Only refresh on TOKEN_EXPIRED, not other 401s
      if (error.status === 401 && error.error?.code === 'TOKEN_EXPIRED' && needsToken) {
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
