// ============================================================================
// EliteFiles | Subscription state (Pro pass)
// ============================================================================
// What: the last answer of GET /subscription/status, shared by the plans page
//       (buy button) and the dashboard ("Pro until 11 Jan 2027").
// Filled by SubscriptionService.loadStatus(); cleared on logout via clearProStatus().
// ============================================================================
import { computed, signal } from '@angular/core';

/** Mirror of the server's ProStatus (backend pro-pass.service.ts). */
export interface ProStatus {
  userplan: 'FREE' | 'PRO';
  /** ISO date the pass ends, or null (FREE, or PRO with no end date). */
  proExpiresAt: string | null;
  priceInr: number | null;
  passDays: number;
  /** Show a "Buy" / "Add 30 days" button. */
  canBuy: boolean;
  /** False until the server has Razorpay keys and the payment SQL. */
  paymentsReady: boolean;
}

const _proStatus = signal<ProStatus | null>(null);

export const proStatus = _proStatus.asReadonly();

/** The pass end as a Date, or null. */
export const proExpiresAt = computed(() => {
  const iso = _proStatus()?.proExpiresAt;
  return iso ? new Date(iso) : null;
});

/**
 * Checkout's answer for a payment Razorpay took but our server has not
 * confirmed yet. Kept in memory only (never localStorage); cleared once
 * confirmed or on logout. Lets the plans page offer "Check my payment"
 * instead of a second Buy.
 */
export interface UnconfirmedPayment {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
const _unconfirmed = signal<UnconfirmedPayment | null>(null);
export const unconfirmedPayment = _unconfirmed.asReadonly();
export function setUnconfirmedPayment(p: UnconfirmedPayment | null): void {
  _unconfirmed.set(p);
}

export function setProStatus(status: ProStatus): void {
  _proStatus.set(status);
}

export function clearProStatus(): void {
  _proStatus.set(null);
  _unconfirmed.set(null);
}
