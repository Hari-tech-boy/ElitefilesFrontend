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
}

export interface ShareResult {
  token: string;
  shareUrl: string;
  passwordHint: string;
  password?: string;
  expiresAt: string;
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
}

export interface DailyUsage {
  daily_used: number;
  daily_limit: number;
  remaining: number;
  userplan: string;
}

export type UploadStage = 'IDLE' | 'UPLOADING' | 'CONVERTING' | 'PROTECTING' | 'DONE' | 'ERROR';
