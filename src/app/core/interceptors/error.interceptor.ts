// ============================================================================
// EliteFiles | Error Interceptor — Functional
// ============================================================================
// Catches HTTP errors and can log/handle globally.
// Toast notifications are handled at the component level.
// ============================================================================

import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      // Let specific error handling bubble up to components
      // Could add global logging here if needed
      return throwError(() => error);
    })
  );
};
