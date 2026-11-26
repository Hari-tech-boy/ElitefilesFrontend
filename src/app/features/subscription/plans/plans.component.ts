// ============================================================================
// EliteFiles | Pricing page (/pricing)
// ============================================================================
// What: shows the FREE and PRO plans side by side, with a short FAQ below.
// Who sees it:
//   - signed out  -> no app header, so we draw a small "Back" link to /login.
//                    Both plan buttons go to /register (same as before).
//   - signed in   -> the shared app header is shown by AppComponent.
//                    FREE users see "Upgrade — coming soon" (Razorpay is not
//                    built yet), PRO users see "Your current plan".
// The feature lists match the REAL rules the server enforces today
// (backend config/plan-rules.ts + the plans table). Change both together.
// ============================================================================
import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { isAuthenticated, isProUser } from '../../../state/auth/auth.state';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { Shield3dComponent } from '../../../shared/components/shield-3d/shield-3d.component';

/** One line in a plan's checklist. `ok` = included, `soon` = planned, not live yet. */
interface PlanFeature {
  text: string;
  ok: boolean;
  soon?: boolean;
}

/** One question + answer in the FAQ accordion. */
interface FaqItem {
  q: string;
  a: string;
}

@Component({
  selector: 'app-plans',
  standalone: true,
  imports: [RouterLink, ButtonComponent, Shield3dComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page plans" [class.plans--guest]="!signedIn()">
      <!-- Signed-out visitors have no app header, so give them a way back -->
      @if (!signedIn()) {
        <a routerLink="/login" class="back rise">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" fill="none" stroke="currentColor" stroke-width="2.2"
                  stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          Back
        </a>
      }

      <!-- Hero: small 3D shield + title -->
      <header class="hero">
        <div class="hero__shield pop" aria-hidden="true">
          <app-shield-3d [size]="64" [state]="isPro() ? 'locked' : 'idle'" />
        </div>
        <h1 class="page-title rise" style="--i: 1"><span class="gradient-text">Simple plans</span></h1>
        <p class="page-subtitle rise" style="--i: 2">
          Start free. Go Pro when you need longer links, more shares and your own password.
        </p>
        <ul class="trust rise" style="--i: 3" aria-label="Included in every plan">
          <li>AES-256 encrypted</li>
          <li>Auto-deleted</li>
          <li>No download for the shop</li>
        </ul>
      </header>

      <!-- Plan cards: stacked on phones, side by side from 768px -->
      <section class="grid" aria-label="Plans">
        <!-- FREE -->
        <div class="rise" style="--i: 3">
          <article class="plan card" [class.plan--current]="signedIn() && !isPro()" aria-labelledby="plan-free">
            <div class="plan__top">
              <h2 id="plan-free" class="plan__name">Free</h2>
              @if (signedIn() && !isPro()) {
                <span class="badge badge--active">Your plan</span>
              }
            </div>
            <p class="plan__price">₹0<span>/forever</span></p>
            <p class="plan__desc">For the occasional print-shop visit.</p>

            <ul class="feats">
              @for (f of freeFeatures; track f.text) {
                <li [class.feats__no]="!f.ok">
                  <span class="ico" [class.ico--no]="!f.ok" aria-hidden="true">
                    @if (f.ok) {
                      <svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" /></svg>
                    } @else {
                      <svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" /></svg>
                    }
                  </span>
                  <span class="sr-only">{{ f.ok ? 'Included:' : 'Not included:' }}</span>
                  {{ f.text }}
                </li>
              }
            </ul>

            <div class="plan__cta">
              @if (!signedIn()) {
                <a routerLink="/register" class="btn-link btn-link--ghost cta">Get started free</a>
              } @else if (isPro()) {
                <p class="plan__note">Included with Pro</p>
              } @else {
                <app-button variant="ghost" [disabled]="true">Your current plan</app-button>
              }
            </div>
          </article>
        </div>

        <!-- PRO (highlighted) -->
        <div class="rise" style="--i: 4">
          <article class="plan plan--pro card" [class.plan--current]="isPro()" aria-labelledby="plan-pro">
            <span class="ribbon">Most popular</span>
            <div class="plan__top">
              <h2 id="plan-pro" class="plan__name">Pro</h2>
              @if (isPro()) {
                <span class="badge badge--pro">Your plan</span>
              }
            </div>
            <p class="plan__price">₹149<span>/month</span></p>
            <p class="plan__desc">For regular use, families and small offices.</p>

            <ul class="feats">
              @for (f of proFeatures; track f.text) {
                <li>
                  <span class="ico" aria-hidden="true">
                    <svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" /></svg>
                  </span>
                  <span class="sr-only">{{ f.soon ? 'Coming soon:' : 'Included:' }}</span>
                  {{ f.text }}
                  @if (f.soon) {
                    <span class="soon" aria-hidden="true">soon</span>
                  }
                </li>
              }
            </ul>

            <div class="plan__cta">
              @if (!signedIn()) {
                <a routerLink="/register" class="btn-link cta">Go Pro</a>
              } @else if (isPro()) {
                <app-button variant="success" [disabled]="true">Your current plan</app-button>
              } @else {
                <app-button variant="primary" [disabled]="true">Upgrade — coming soon</app-button>
                <p class="plan__note">Online payment is on its way. Your Free plan keeps working.</p>
              }
            </div>
          </article>
        </div>
      </section>

      <!-- FAQ: native <details> = works without JS, keyboard and screen readers -->
      <section class="faq rise" style="--i: 5" aria-labelledby="faq-title">
        <h2 id="faq-title" class="section-title">Questions people ask</h2>
        @for (item of faqs; track item.q) {
          <details class="faq__item">
            <summary>
              <span>{{ item.q }}</span>
              <svg class="chev" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </summary>
            <p class="faq__a">{{ item.a }}</p>
          </details>
        }
      </section>
    </div>
  `,
  styleUrl: './plans.component.scss',
})
export class PlansComponent {
  // Read the global auth signals so the buttons change as soon as you sign in/out.
  readonly signedIn = computed(() => isAuthenticated());
  readonly isPro = computed(() => isProUser());

  // FREE checklist: what the server allows a FREE user today (crosses = Pro only).
  readonly freeFeatures: PlanFeature[] = [
    { text: '3 shares per day', ok: true },
    { text: 'Link expires in 5 or 10 minutes', ok: true },
    { text: 'Auto-generated password', ok: true },
    { text: 'Revoke a link anytime', ok: true },
    { text: 'WhatsApp share button', ok: true },
    { text: 'Your own password', ok: false },
    { text: 'Share history', ok: false },
  ];

  // PRO checklist: WhatsApp alerts are not built yet (Twilio), so they say "soon".
  readonly proFeatures: PlanFeature[] = [
    { text: 'Unlimited shares', ok: true },
    { text: 'Expiry from 10 minutes up to 7 days', ok: true },
    { text: 'Set your own password', ok: true },
    { text: 'Share history (last 30)', ok: true },
    { text: 'Live view tracking', ok: true },
    { text: 'Revoke a link anytime', ok: true },
    { text: 'WhatsApp alerts when opened or deleted', ok: true, soon: true },
  ];

  // FAQ text: honest answers (we never promise "100% unhackable").
  readonly faqs: FaqItem[] = [
    {
      q: 'How does auto-delete work?',
      a: 'When you upload, you pick how long the link lives. When the timer ends, the file is deleted from our server and the link stops working, even if the shop still has it.',
    },
    {
      q: 'Can the print shop download my file?',
      a: 'No. The shop sees the document in the browser after typing the password. There is no download button, and the file is never saved to their phone or PC by EliteFiles.',
    },
    {
      q: 'Can someone take a screenshot?',
      a: 'Yes, honestly. A determined person can take a screenshot or photograph the screen, and no website can fully stop that. What EliteFiles stops is your file sitting on someone’s phone forever, like it does on WhatsApp.',
    },
    {
      q: 'Is my password stored?',
      a: 'No. We only keep the first 2 characters as a hint for you. The full password is shown to you once, right after upload, so you can send it to the shop.',
    },
    {
      q: 'What should I share for Aadhaar?',
      a: 'Tip: download the masked Aadhaar from the UIDAI website. It hides the first 8 digits of your number and is accepted in most places.',
    },
    {
      q: 'What happens if I revoke?',
      a: 'The link stops working straight away, even if the timer is still running. The shop will not be able to open it again, and you can create a new link any time.',
    },
  ];
}
