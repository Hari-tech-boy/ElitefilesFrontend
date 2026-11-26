// ============================================================================
// EliteFiles | Plan Rules (browser copy)
// ============================================================================
// The choices the upload page shows. The SERVER enforces the real rules in
// backend/src/config/plan-rules.ts — keep these two lists the same.
// ============================================================================

export interface ExpiryOption {
  minutes: number;
  label: string;
}

/** FREE: 5 or 10 minutes. */
export const FREE_EXPIRY_OPTIONS: readonly ExpiryOption[] = [
  { minutes: 5, label: '5 min' },
  { minutes: 10, label: '10 min' },
];

/** PRO: 10 minutes up to 7 days. */
export const PRO_EXPIRY_OPTIONS: readonly ExpiryOption[] = [
  { minutes: 10, label: '10 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 hour' },
  { minutes: 1440, label: '24 hours' },
  { minutes: 10080, label: '7 days' },
];

/** Default choice when the page opens (valid for both plans). */
export const DEFAULT_EXPIRY_MINUTES = 10;

/** PRO custom password length (empty = auto-generate). */
export const CUSTOM_PASSWORD_MIN_LENGTH = 8;
export const CUSTOM_PASSWORD_MAX_LENGTH = 64;
