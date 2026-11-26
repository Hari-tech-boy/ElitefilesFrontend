// ============================================================================
// EliteFiles | App Header + Mobile Bottom Nav (shared by signed-in pages)
// ============================================================================
// What: one sticky glass header for every signed-in page, plus a bottom tab
//       bar on phones (thumb reach): Upload · Dashboard · Pro.
// Why: before this, each page drew its own header (different buttons in
//       different places). One header = users always know where they are.
// How it connects: AppComponent shows it on /upload, /dashboard,
//       /share-success/* and /pricing (signed in). Hidden on /login,
//       /register and the print shop's /share/* page.
// Both bars have their own view-transition-name, so they stay perfectly
// still while the page underneath animates (styles.scss).
// ============================================================================
import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { authUser } from '../../state/auth/auth.state';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <header class="top">
      <a routerLink="/upload" class="brand" aria-label="EliteFiles home">
        <svg class="brand__mark" viewBox="0 0 120 140" aria-hidden="true">
          <defs>
            <linearGradient id="hdr-face" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#818CF8" /><stop offset="1" stop-color="#4F46E5" />
            </linearGradient>
          </defs>
          <path d="M60 4 L112 20 V62 C112 98 90 122 60 136 C30 122 8 98 8 62 V20 Z" fill="url(#hdr-face)" />
          <rect x="41" y="69" width="38" height="30" rx="7" fill="#fff" />
          <path d="M47 70 V59 a13 13 0 0 1 26 0 V70" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" />
        </svg>
        <span class="brand__name">Elite<span>Files</span></span>
      </a>

      <!-- Desktop / tablet navigation -->
      <nav class="links" aria-label="Main">
        <a routerLink="/upload" routerLinkActive="is-active">Upload</a>
        <a routerLink="/dashboard" routerLinkActive="is-active">Dashboard</a>
        <a routerLink="/pricing" routerLinkActive="is-active">Plans</a>
      </nav>

      <div class="right">
        @if (isPro()) {
          <span class="badge badge--pro" title="Pro plan">PRO</span>
        } @else {
          <a routerLink="/pricing" class="go-pro">Go Pro</a>
        }
        <span class="avatar" [title]="email()">{{ initial() }}</span>
        <button class="icon-btn" (click)="logout()" title="Log out" aria-label="Log out">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" />
          </svg>
        </button>
      </div>
    </header>

    <!-- Phone bottom tab bar -->
    <nav class="bottom" aria-label="Main">
      <a routerLink="/upload" routerLinkActive="is-active" class="tab">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0-5 5m5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
        <span>Upload</span>
      </a>
      <a routerLink="/dashboard" routerLinkActive="is-active" class="tab">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>
        <span>Dashboard</span>
      </a>
      <a routerLink="/pricing" routerLinkActive="is-active" class="tab">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7Z" /></svg>
        <span>{{ isPro() ? 'Pro' : 'Go Pro' }}</span>
      </a>
    </nav>
  `,
  styles: [`
    :host { display: contents; }

    .top {
      view-transition-name: app-header;
      position: sticky;
      top: 0;
      z-index: 50;
      height: var(--header-h);
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 0 16px;
      background: linear-gradient(180deg, rgb(var(--deep-rgb) / 0.88), rgb(var(--deep-rgb) / 0.7));
      backdrop-filter: blur(16px) saturate(150%);
      -webkit-backdrop-filter: blur(16px) saturate(150%);
      border-bottom: 1px solid var(--color-border);

      @media (min-width: 768px) { padding: 0 28px; }
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      color: #fff;
      font-weight: 800;
      letter-spacing: -0.02em;
      font-size: 1.1rem;
      &:hover { color: #fff; }
      &:hover .brand__mark { transform: rotateY(25deg) scale(1.06); }
    }
    .brand__mark {
      width: 28px;
      height: 32px;
      filter: drop-shadow(0 4px 10px rgb(var(--accent-rgb) / 0.5));
      transition: transform var(--transition-base);
    }
    .brand__name span { color: var(--color-accent-bright); }

    .links {
      display: none;
      gap: 4px;
      margin-left: 12px;
      @media (min-width: 768px) { display: flex; }

      a {
        position: relative;
        padding: 8px 14px;
        border-radius: var(--radius-pill);
        color: var(--color-text-secondary);
        font-weight: 600;
        font-size: 0.92rem;
        transition: color var(--transition-fast), background var(--transition-fast);
        &:hover { color: #fff; background: rgba(255, 255, 255, 0.06); }
        &.is-active { color: #fff; background: rgb(var(--accent-rgb) / 0.18); }
      }
    }

    .right {
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .go-pro {
      padding: 6px 12px;
      border-radius: var(--radius-pill);
      font-size: 0.78rem;
      font-weight: 800;
      color: var(--color-primary);
      background: var(--grad-pro);
      box-shadow: 0 4px 14px rgb(var(--pro-rgb) / 0.35);
      transition: transform var(--transition-fast);
      &:hover { color: var(--color-primary); transform: translateY(-1px); }
    }

    .avatar {
      display: none;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      place-items: center;
      font-weight: 800;
      font-size: 0.9rem;
      background: var(--grad-accent);
      box-shadow: var(--inner-highlight);
      @media (min-width: 768px) { display: grid; }
    }

    /* ── phone bottom bar ── */
    .bottom {
      view-transition-name: app-bottom-nav;
      position: fixed;
      left: 12px;
      right: 12px;
      bottom: calc(10px + var(--safe-bottom));
      z-index: 50;
      height: var(--bottom-nav-h);
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      padding: 6px;
      border-radius: 22px;
      background: rgb(var(--deep-2-rgb) / 0.82);
      backdrop-filter: blur(18px) saturate(160%);
      -webkit-backdrop-filter: blur(18px) saturate(160%);
      border: 1px solid var(--color-border-strong);
      box-shadow: var(--shadow-lg);
      @media (min-width: 768px) { display: none; }
    }
    .tab {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      border-radius: 16px;
      color: var(--color-text-muted);
      font-size: 0.68rem;
      font-weight: 700;
      letter-spacing: 0.02em;
      transition: color var(--transition-fast), background var(--transition-base);
      svg {
        width: 22px;
        height: 22px;
        fill: none;
        stroke: currentColor;
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
        transition: transform var(--transition-base);
      }
      &:active svg { transform: scale(0.88); }
      &.is-active {
        color: #fff;
        background: rgb(var(--accent-rgb) / 0.22);
        svg { transform: translateY(-1px); filter: drop-shadow(0 2px 6px rgb(var(--accent-rgb) / 0.7)); }
      }
    }
  `],
})
export class AppHeaderComponent {
  private authService = inject(AuthService);

  isPro = computed(() => authUser()?.Userplan?.toUpperCase() === 'PRO');
  email = computed(() => authUser()?.email ?? '');
  initial = computed(() => (authUser()?.name || authUser()?.email || '?').trim().charAt(0).toUpperCase());

  logout(): void {
    this.authService.logout();
  }
}
