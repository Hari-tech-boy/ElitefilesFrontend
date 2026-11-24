import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-plans',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="plans-page">
      <header class="plans-header">
        <a routerLink="/" class="plans-header__back">← Back</a>
        <h1 class="plans-header__title">Choose Your Plan</h1>
        <p class="plans-header__subtitle">Protect your documents with EliteFiles</p>
      </header>

      <div class="plans-grid">
        <!-- Free plan -->
        <div class="plan-card card">
          <h2 class="plan-card__name">Free</h2>
          <div class="plan-card__price">₹0<span>/month</span></div>
          <ul class="plan-card__features">
            <li>✓ 3 shares per day</li>
            <li>✓ Auto-generated passwords</li>
            <li>✓ 10/15/30 min expiry</li>
            <li>✗ No share history</li>
            <li>✗ No custom passwords</li>
          </ul>
          <div class="plan-card__action">
            <a routerLink="/register" class="plan-btn plan-btn--ghost">Get Started</a>
          </div>
        </div>

        <!-- Pro plan -->
        <div class="plan-card plan-card--pro card">
          <span class="plan-card__badge">POPULAR</span>
          <h2 class="plan-card__name">Pro</h2>
          <div class="plan-card__price">₹149<span>/month</span></div>
          <ul class="plan-card__features">
            <li>✓ Unlimited shares</li>
            <li>✓ Custom passwords</li>
            <li>✓ View tracking</li>
            <li>✓ Share history</li>
            <li>✓ Revoke shares anytime</li>
          </ul>
          <div class="plan-card__action">
            <a routerLink="/register" class="plan-btn plan-btn--primary">Go Pro</a>
          </div>
        </div>
      </div>
    </div>
  `,
  styleUrl: './plans.component.scss',
})
export class PlansComponent {}
