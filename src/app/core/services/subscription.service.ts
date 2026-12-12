// ============================================================================
// EliteFiles | Subscription service (buy the 30-day Pro pass with Razorpay)
// ============================================================================
// The browser's part of the payment (server side: backend
// modules/subscription/services/pro-pass.service.ts):
//   1. POST /subscription/create-order  → order id + amount (set by the server)
//   2. Razorpay Checkout (their window) → Priya pays with UPI / card / netbanking
//   3. POST /subscription/verify-payment with Checkout's 3 values
//   4. /auth/refresh                     → new token says PRO, no new login
// Razorpay's checkout.js is loaded only when "Buy" is pressed, so the first
// page load stays light and no Razorpay code runs on other pages.
// ============================================================================
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { ProStatus, setProStatus, setUnconfirmedPayment, unconfirmedPayment } from '../../state/subscription/subscription.state';
import { authUser } from '../../state/auth/auth.state';

/** What create-order answers: a new order, or an earlier payment the server
 *  found and confirmed instead ({ recovered: true }, no new charge). */
interface OrderData {
  recovered?: boolean;
  proExpiresAt?: string | null;
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  passDays: number;
}

/** The 3 values Checkout gives after a successful payment. */
export interface CheckoutSuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

/** The little of Razorpay's global we use (window.Razorpay from checkout.js). */
interface RazorpayInstance {
  open(): void;
  on(event: 'payment.failed', cb: (r: { error?: { description?: string } }) => void): void;
}
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

/** How a purchase ended. 'unconfirmed' = Razorpay took the money but our
 *  server could not confirm it yet (network, server busy): do NOT pay again,
 *  press "Check my payment" (checkUnconfirmed) instead. */
export type BuyResult =
  | { outcome: 'paid'; proExpiresAt: string | null }
  | { outcome: 'closed'; lastError: string | null }
  | { outcome: 'unconfirmed'; message: string }
  | { outcome: 'refused'; message: string };

/** A server answer with its HTTP status (0 = no answer: network down). */
class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Final refusals: asking again gives the same answer, so stop offering it. */
const FINAL_STATUSES = new Set([400, 404, 409]);

const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

@Injectable({ providedIn: 'root' })
export class SubscriptionService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private api = `${environment.apiUrl}/subscription`;
  private checkoutLoading: Promise<RazorpayCtor> | null = null;

  /**
   * What: reads plan, pass end, price and "can buy" from the server and
   *       stores it in the subscription state (plans page + dashboard read it).
   */
  async loadStatus(): Promise<ProStatus> {
    // Whose status is this? If they log out (or another user logs in) while
    // the answer is on its way, the late answer must not be stored.
    const askedFor = authUser()?.userId;
    const res = await firstValueFrom(
      this.http.get<{ success: boolean; data: ProStatus }>(`${this.api}/status`)
    );
    if (!askedFor || authUser()?.userId !== askedFor) return res.data;
    setProStatus(res.data);
    // The DB is the truth. If the plan in the login token differs (Pro just
    // bought, or the pass just ended), get a fresh token so the header badge,
    // dashboard and upload page all switch at once.
    const tokenPlan = authUser()?.userplan?.toUpperCase();
    if (tokenPlan && tokenPlan !== res.data.userplan) {
      await this.auth.refreshToken().catch(() => undefined);
    }
    return res.data;
  }

  /**
   * What: the whole purchase, steps 1–4 above.
   * Resolves 'paid' (the user is PRO now, token refreshed) or 'closed' (the
   * user closed the Razorpay window; lastError says why if a try failed).
   * Throws an Error with a readable message for server/network problems.
   */
  async buyProPass(): Promise<BuyResult> {
    const Razorpay = await this.loadCheckout();
    const order = await this.post<OrderData>('create-order', {});
    if (order.recovered) {
      // An earlier payment was found and confirmed: no new charge needed.
      setUnconfirmedPayment(null);
      await this.auth.refreshToken().catch(() => undefined);
      await this.loadStatus().catch(() => undefined);
      return { outcome: 'paid', proExpiresAt: order.proExpiresAt ?? null };
    }

    const answer = await new Promise<CheckoutSuccess | { closed: true; lastError: string | null }>((resolve) => {
      let lastError: string | null = null;
      const rzp = new Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'EliteFiles',
        description: `Pro pass · ${order.passDays} days`,
        // No prefill: Razorpay asks for contact details itself, so we send no
        // personal data from our side.
        ...(this.accentColour() ? { theme: { color: this.accentColour() } } : {}),
        handler: (r: CheckoutSuccess) => resolve(r),
        modal: {
          ondismiss: () => resolve({ closed: true, lastError }),
          confirm_close: true,
        },
      });
      // A failed try keeps the Razorpay window open (the user can retry);
      // remember the reason in case they close it.
      rzp.on('payment.failed', (r) => {
        lastError = r.error?.description ?? 'The payment failed.';
      });
      rzp.open();
    });

    if ('closed' in answer) return { outcome: 'closed', lastError: answer.lastError };

    // From here the money is taken. Keep Checkout's answer until the server
    // has confirmed it, so a failed check can be retried without paying again.
    setUnconfirmedPayment(answer);
    return this.confirm(answer);
  }

  /**
   * What: "Check my payment" — sends the kept Checkout answer to the server
   *       again (after a network error or a busy server). Never charges again.
   */
  async checkUnconfirmed(): Promise<BuyResult> {
    const answer = unconfirmedPayment();
    if (!answer) return { outcome: 'closed', lastError: null };
    return this.confirm(answer);
  }

  /** Step 3 + 4: server check, then fresh token and status. */
  private async confirm(answer: CheckoutSuccess): Promise<BuyResult> {
    try {
      const verified = await this.post<{ proExpiresAt: string | null }>('verify-payment', answer);
      setUnconfirmedPayment(null);
      // New access token + user (plan PRO) without logging in again
      await this.auth.refreshToken().catch(() => undefined);
      await this.loadStatus().catch(() => undefined);
      return { outcome: 'paid', proExpiresAt: verified.proExpiresAt };
    } catch (err) {
      await this.loadStatus().catch(() => undefined);
      if (err instanceof ApiError && FINAL_STATUSES.has(err.status)) {
        // e.g. already used for an ended pass, wrong signature: retrying
        // cannot help, so stop offering "Check my payment".
        setUnconfirmedPayment(null);
        return { outcome: 'refused', message: err.message };
      }
      const reason = err instanceof Error ? err.message : '';
      return {
        outcome: 'unconfirmed',
        message: `Razorpay has your payment, but we could not confirm it yet${reason ? ` (${reason})` : ''}. Do not pay again: press "Check my payment" in a minute.`,
      };
    }
  }

  /** POST to /subscription/<path>, turning server errors into readable messages. */
  private async post<T>(path: string, body: unknown): Promise<T> {
    try {
      const res = await firstValueFrom(
        this.http.post<{ success: boolean; data: T }>(`${this.api}/${path}`, body)
      );
      return res.data;
    } catch (err) {
      const msg = err instanceof HttpErrorResponse ? err.error?.message : null;
      const status = err instanceof HttpErrorResponse ? err.status : 0;
      throw new ApiError(typeof msg === 'string' && msg ? msg : 'Something went wrong. Please try again.', status);
    }
  }

  /**
   * What: adds Razorpay's checkout.js to the page once and returns window.Razorpay.
   * Why on demand: it is ~100 kB from Razorpay's server; most visits never pay.
   * Razorpay does not allow hosting this file ourselves.
   */
  private loadCheckout(): Promise<RazorpayCtor> {
    const existing = (window as unknown as { Razorpay?: RazorpayCtor }).Razorpay;
    if (existing) return Promise.resolve(existing);
    if (this.checkoutLoading) return this.checkoutLoading;

    this.checkoutLoading = new Promise<RazorpayCtor>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = CHECKOUT_SRC;
      script.async = true;
      script.onload = () => {
        const ctor = (window as unknown as { Razorpay?: RazorpayCtor }).Razorpay;
        if (ctor) resolve(ctor);
        else reject(new Error('The payment window could not start.'));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error('Could not load the payment window. Check your internet and try again.'));
      };
      document.head.appendChild(script);
    }).catch((err) => {
      this.checkoutLoading = null; // allow a retry
      throw err;
    });
    return this.checkoutLoading;
  }

  /**
   * The theme's accent colour for Razorpay's window (never a hardcoded
   * colour). Razorpay wants a hex value; anything else → its own default.
   */
  private accentColour(): string | null {
    const value = getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim();
    return /^#[0-9a-f]{3,8}$/i.test(value) ? value : null;
  }
}
