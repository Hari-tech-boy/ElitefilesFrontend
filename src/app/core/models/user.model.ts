// ============================================================================
// EliteFiles | User Model
// ============================================================================
export interface User {
  userId: number;
  email: string;
  name?: string;
  mobile?: string;
  Userplan: string;    // 'FREE' | 'PRO' — matches JWT field name from backend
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

/**
 * What: turns the user object from the server into the app's `User`.
 * Why: the backend sends `id`, while this app's type (and code) uses
 *      `userId`. Every place that stores a user goes through here, so
 *      `authUser().userId` is always filled.
 */
export function toUser(raw: User & { id?: number }): User {
  return { ...raw, userId: raw.userId ?? (raw.id as number) };
}
