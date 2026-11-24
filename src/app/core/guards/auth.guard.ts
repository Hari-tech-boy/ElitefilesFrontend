// ============================================================================
// EliteFiles | Auth Guards — Functional
// ============================================================================
// authGuard: redirects to /login if not authenticated
// guestGuard: redirects to /upload if already authenticated
// ============================================================================

import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { isAuthenticated } from '../../state/auth/auth.state';

export const authGuard = () => {
  if (!isAuthenticated()) {
    return inject(Router).createUrlTree(['/login']);
  }
  return true;
};

export const guestGuard = () => {
  if (isAuthenticated()) {
    return inject(Router).createUrlTree(['/upload']);
  }
  return true;
};
