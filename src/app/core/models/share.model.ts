// ============================================================================
// EliteFiles | Share Model
// ============================================================================
export interface Share {
  token: string;
  originalFilename: string;
  passwordHint: string;
  expiryMinutes: number;
  expiresAt: string;
  status: 'ACTIVE' | 'OPENED' | 'EXPIRED' | 'REVOKED';
  viewCount: number;
  createdAt: string;
  deletedAt?: string;
  // Copies the shop may print / has printed (null = not known, older server)
  printLimit?: number | null;
  printCount?: number | null;
}

export interface ShareResult {
  token: string;
  shareUrl: string;
  passwordHint: string;
  password?: string;
  expiresAt: string;
  printNote?: { copies: number; colour: boolean }; // what the shop will see
}

export interface ShareStatus {
  token: string;
  originalFilename: string;
  passwordHint: string;
  expiryMinutes: number;
  expiresAt: string;
  status: string;
  viewCount: number;
  createdAt: string;
  remainingSeconds: number;
  isExpired: boolean;
  // Locked after too many wrong passwords (missing on an older server)
  isLocked?: boolean;
  failedAttempts?: number;
  // Copies the shop may print / has printed (null = not known, older server)
  printLimit?: number | null;
  printCount?: number | null;
}

export interface DailyUsage {
  daily_used: number;
  daily_limit: number;
  remaining: number;
  userplan: string;
}

export type UploadStage = 'IDLE' | 'UPLOADING' | 'CONVERTING' | 'PROTECTING' | 'DONE' | 'ERROR';
