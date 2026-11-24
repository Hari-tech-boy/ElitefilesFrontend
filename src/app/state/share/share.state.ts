// ============================================================================
// EliteFiles | Share State — Signal Store
// ============================================================================

import { signal } from '@angular/core';
import { Share, ShareResult, DailyUsage } from '../../core/models/share.model';

export const currentShare = signal<ShareResult | null>(null);
export const activeShares = signal<Share[]>([]);
export const shareHistory = signal<Share[]>([]);
export const dailyUsage = signal<DailyUsage | null>(null);

export function clearShareState(): void {
  currentShare.set(null);
  activeShares.set([]);
  shareHistory.set([]);
  dailyUsage.set(null);
}
