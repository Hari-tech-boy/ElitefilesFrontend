// ============================================================================
// EliteFiles | Owner dashboard data (same shape as the backend's AdminStats,
// backend/src/modules/admin/services/admin-stats.service.ts). Counts only.
// ============================================================================

export interface AdminStats {
  generatedAt: string;
  timezone: 'Asia/Kolkata';
  users: {
    total: number;
    active: number;
    free: number;
    pro: number;
    proPaidPass: number;
    proByHand: number;
    newToday: number;
    new7d: number;
    new30d: number;
    activeToday: number;
    active7d: number;
    active30d: number;
    freeHitLimit30d: number;
    conversionPct: number;
  };
  usage: {
    sharesTotal: number;
    sharesToday: number;
    shares7d: number;
    shares30d: number;
    liveNow: number;
    openedShares: number;
    openRatePct: number;
    totalOpens: number;
    printedShares: number;
    printedCopies: number;
    revoked: number;
    locked: number;
  };
  earnings: {
    ready: boolean;
    mode: 'live' | 'test' | 'off';
    currency: 'INR';
    totalInr: number;
    todayInr: number;
    monthInr: number;
    last30Inr: number;
    payments: number;
    payingUsers: number;
    repeatBuyers: number;
  };
  daily: Array<{ date: string; shares: number; activeUsers: number; signups: number }>;
  monthly: Array<{ month: string; revenueInr: number; payments: number }>;
  expiryChoices: Array<{ minutes: number; shares: number }>;
}
