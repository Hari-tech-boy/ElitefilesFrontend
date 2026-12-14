// ============================================================================
// EliteFiles | Auth Guards — Functional
// ============================================================================
// authGuard: redirects to /login if not authenticated
// guestGuard: redirects to /upload if already authenticated
// ============================================================================

import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { authUser, isAuthenticated } from '../../state/auth/auth.state';

export const authGuard = () => {
  if (!isAuthenticated()) {
    return inject(Router).createUrlTree(['/login']);
  }
  return true;
};

/**
 * adminGuard: the owner dashboard (/admin) only for the app owner.
 * Others go to /upload. Only a convenience: the API itself answers 404 to
 * anyone who is not in ADMIN_EMAILS, so hiding the page is not the security.
 */
export const adminGuard = () => {
  if (!isAuthenticated()) return inject(Router).createUrlTree(['/login']);
  if (!authUser()?.isAdmin) return inject(Router).createUrlTree(['/upload']);
  return true;
};

export const guestGuard = () => {
  if (isAuthenticated()) {
    return inject(Router).createUrlTree(['/upload']);
  }
  return true;
};
