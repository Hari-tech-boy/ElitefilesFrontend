// ============================================================================
// EliteFiles | Auth State — Signal Store
// ============================================================================
// Access token in Signal memory ONLY — NEVER localStorage.
// ============================================================================

import { signal, computed } from '@angular/core';
import { User } from '../../core/models/user.model';

// ── Private writable signals ─────────────────────────────────────────────────
const _accessToken = signal<string | null>(null);
const _authUser = signal<User | null>(null);

// ── Public readonly signals ──────────────────────────────────────────────────
export const accessToken = _accessToken.asReadonly();
export const authUser = _authUser.asReadonly();
export const isAuthenticated = computed(() => _accessToken() !== null);
// One place that says 'is this user Pro?' (toUser() upper-cases the plan).
export const isProUser = computed(() => authUser()?.userplan === 'PRO');

// ── Setters ──────────────────────────────────────────────────────────────────
export function setAuth(token: string, user: User): void {
  _accessToken.set(token);
  _authUser.set(user);
}

export function setAccessToken(token: string): void {
  _accessToken.set(token);
}

export function setAuthUser(user: User): void {
  _authUser.set(user);
}

export function clearAuth(): void {
  _accessToken.set(null);
  _authUser.set(null);
}
