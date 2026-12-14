// ============================================================================
// EliteFiles | User Model
// ============================================================================
export interface User {
  userId: number;
  email: string;
  name?: string;
  mobile?: string;
  userplan: string;    // 'FREE' | 'PRO' — same name as the backend user + JWT
  /** App owner (email in the server's ADMIN_EMAILS): shows the Owner
   *  dashboard link. Only a hint for the UI; the server checks again. */
  isAdmin?: boolean;
}

export interface LoginDto {
  email: string;
  password: string;
  // "Keep me signed in". false/missing → the server sets a session cookie
  // that dies when the browser closes (right for a shared shop PC).
  remember?: boolean;
}

export interface RegisterDto {
  name: string;
  email: string;
  mobile?: string; // optional: the backend accepts a missing mobile
  password: string;
}

export interface AuthResponse {
  success: boolean;
  message: string;
  data: {
    accessToken: string;
    user: User;
  };
}

export interface RefreshResponse {
  success: boolean;
  data: {
    accessToken: string;
    user?: User; // sent since 26 Nov 2026 (used to restore the session on reload)
  };
}

/** The user object as an older backend sent it (before 7 Dec 2026). */
type LegacyUser = Partial<User> & { id?: number; Userplan?: string };

/**
 * What: turns the user object from the server into the app's `User`.
 * Why: since 7 Dec the backend sends `userId` + `userplan` (same as this
 *      type). Older builds sent `id` + `Userplan`; this still accepts those,
 *      so a backend that has not restarted yet cannot log anyone out as FREE.
 *      Every place that stores a user goes through here, and the plan is
 *      upper-cased once so readers can compare with 'PRO' directly.
 */
export function toUser(raw: LegacyUser): User {
  return {
    userId: (raw.userId ?? raw.id) as number,
    email: raw.email ?? '',
    name: raw.name ?? undefined,
    mobile: raw.mobile ?? undefined,
    userplan: (raw.userplan ?? raw.Userplan ?? 'FREE').toUpperCase(),
    isAdmin: raw.isAdmin === true,
  };
}
