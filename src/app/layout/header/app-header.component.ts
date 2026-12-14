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
import { Component, ElementRef, HostListener, computed, inject, signal } from '@angular/core';
import { NavigationStart, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { ThemePickerComponent } from './theme-picker.component';
import { authUser } from '../../state/auth/auth.state';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, ThemePickerComponent],
  template: `
    <header class="top" [class.top--menu-open]="menuOpen()">
      <a routerLink="/upload" class="brand" aria-label="EliteFiles home">
        <svg class="brand__mark" viewBox="0 0 120 140" aria-hidden="true">
          <defs>
            <linearGradient id="hdr-face" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" class="brand__stop-top" /><stop offset="1" class="brand__stop-bottom" />
            </linearGradient>
          </defs>
          <path d="M60 4 L112 20 V62 C112 98 90 122 60 136 C30 122 8 98 8 62 V20 Z" fill="url(#hdr-face)" />
          <rect x="41" y="69" width="38" height="30" rx="7" class="brand__lock" />
          <path d="M47 70 V59 a13 13 0 0 1 26 0 V70" fill="none" class="brand__shackle" stroke-width="6" stroke-linecap="round" />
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
        <!-- Avatar = account menu: email, theme picker (Pro), log out -->
        <div class="menu-wrap" (focusout)="onMenuFocusOut($event)">
          <button type="button" class="avatar"
                  (click)="toggleMenu()"
                  [attr.aria-expanded]="menuOpen()"
                  aria-controls="account-menu"
                  [attr.aria-label]="'Account menu for ' + email()">{{ initial() }}</button>

          @if (menuOpen()) {
            <div id="account-menu" class="menu pop" role="group" aria-label="Account and theme">
              <p class="menu__email" [title]="email()">{{ email() }}</p>
              <app-theme-picker (closed)="menuOpen.set(false)" />
              @if (isAdmin()) {
                <a routerLink="/admin" class="menu__item">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" />
                  </svg>
                  Owner dashboard
                </a>
              }
              <button type="button" class="menu__logout" (click)="logout()">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" />
                </svg>
                Log out
              </button>
            </div>
          }
        </div>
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
      color: var(--color-text-primary);
      font-weight: 800;
      letter-spacing: -0.02em;
      font-size: 1.1rem;
      &:hover { color: var(--color-text-primary); }
      &:hover .brand__mark { transform: rotateY(25deg) scale(1.06); }
    }
    .brand__mark {
      width: 28px;
      height: 32px;
      filter: drop-shadow(0 4px 10px rgb(var(--accent-rgb) / 0.5));
      transition: transform var(--transition-base);
    }
    /* Shield colours come from the theme (CSS, not SVG attributes, so var() works).
       Bottom stop = the accent made a little darker (was #4F46E5 in Sapphire). */
    .brand__stop-top { stop-color: var(--color-accent-bright); }
    .brand__stop-bottom { stop-color: color-mix(in oklab, var(--color-accent) 87%, rgb(var(--shadow-rgb))); }
    .brand__lock { fill: var(--color-on-accent); }
    .brand__shackle { stroke: var(--color-on-accent); }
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
        &:hover { color: var(--color-text-primary); background: rgb(var(--fg-rgb) / 0.06); }
        &.is-active { color: var(--color-text-primary); background: rgb(var(--accent-rgb) / 0.18); }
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
      color: var(--color-on-pro);
      background: var(--grad-pro);
      box-shadow: 0 4px 14px rgb(var(--pro-rgb) / 0.35);
      transition: transform var(--transition-fast);
      &:hover { color: var(--color-on-pro); transform: translateY(-1px); }
    }

    .menu-wrap { position: relative; }
    /* While the menu is open the header sits above the phone bottom bar,
       so the bar never covers the menu's Log out button */
    .top--menu-open { z-index: 60; }
    .avatar {
      display: grid;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      place-items: center;
      font-weight: 800;
      font-size: 0.9rem;
      color: var(--color-on-accent);
      background: var(--grad-accent);
      box-shadow: var(--inner-highlight);
      transition: transform var(--transition-fast), box-shadow var(--transition-base);
      &:hover { box-shadow: var(--shadow-glow-accent), var(--inner-highlight); }
      &:active { transform: scale(0.94); }
      &:focus-visible { outline: 2px solid var(--color-accent-bright); outline-offset: 3px; }
    }

    /* Account menu panel (glass card under the avatar) */
    .menu {
      position: absolute;
      top: calc(100% + 10px);
      right: 0;
      z-index: 120;
      width: min(300px, calc(100vw - 24px));
      /* short phones: the panel scrolls instead of running off the screen */
      max-height: calc(100dvh - var(--header-h) - var(--safe-bottom) - 24px);
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 14px;
      border-radius: var(--radius-lg);
      /* Opaque on purpose: the header already uses backdrop-filter, and a
         blurred panel inside it cannot blur the page behind (the page would
         show through). Same colours as the glass cards, without alpha. */
      background: linear-gradient(160deg, rgb(var(--surface-3-rgb)) 0%, rgb(var(--surface-rgb)) 100%);
      border: 1px solid var(--color-border-strong);
      box-shadow: var(--shadow-lg);
      transform-origin: top right;
    }
    .menu__email {
      font-size: 0.82rem;
      color: var(--color-text-secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      padding-bottom: 12px;
      margin-bottom: 12px;
      border-bottom: 1px solid var(--color-border);
    }
    .menu__item,
    .menu__logout {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      min-height: 44px;
      margin-top: 12px;
      padding: 0 10px;
      border-radius: var(--radius-md);
      border-top: 1px solid var(--color-border);
      color: var(--color-text-secondary);
      font-weight: 600;
      transition: background var(--transition-fast), color var(--transition-fast);
      &:hover { background: rgb(var(--fg-rgb) / 0.06); color: var(--color-text-primary); }
    }
    /* Owner dashboard link (app owner only): no top line of its own,
       Log out under it keeps its line */
    .menu__item { border-top: none; }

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
        color: var(--color-text-primary);
        background: rgb(var(--accent-rgb) / 0.22);
        svg { transform: translateY(-1px); filter: drop-shadow(0 2px 6px rgb(var(--accent-rgb) / 0.7)); }
      }
    }
  `],
})
export class AppHeaderComponent {
  private authService = inject(AuthService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Account menu (avatar button) open or closed. */
  menuOpen = signal(false);

  constructor() {
    // Going to another page closes the menu
    inject(Router).events
      .pipe(filter(e => e instanceof NavigationStart), takeUntilDestroyed())
      .subscribe(() => this.menuOpen.set(false));
  }

  /**
   * What: opens/closes the account menu. On open, keyboard focus moves to the
   * chosen theme tile, so Tab and the arrow keys work inside the menu at once.
   */
  toggleMenu(): void {
    this.menuOpen.update(v => !v);
    if (this.menuOpen()) {
      setTimeout(() => this.host.nativeElement
        .querySelector<HTMLElement>('#account-menu [role=radio][aria-checked=true]')?.focus());
    }
  }

  /** Keyboard focus left the avatar + menu (Tab past Log out): close it. */
  onMenuFocusOut(e: FocusEvent): void {
    const next = e.relatedTarget as Node | null;
    if (!next) return; // clicks on empty space are handled by onDocumentClick
    if (!(e.currentTarget as HTMLElement).contains(next)) this.menuOpen.set(false);
  }

  /** Click anywhere outside the menu closes it. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(e: MouseEvent): void {
    if (!this.menuOpen()) return;
    const wrap = this.host.nativeElement.querySelector('.menu-wrap');
    if (wrap && !wrap.contains(e.target as Node)) this.menuOpen.set(false);
  }

  /** Escape closes the menu and puts focus back on the avatar. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.menuOpen()) return;
    const wrap = this.host.nativeElement.querySelector('.menu-wrap');
    const focusWasInside = !!wrap?.contains(document.activeElement);
    this.menuOpen.set(false);
    // give focus back to the avatar only if it was in the menu (not if the
    // user was typing somewhere else on the page)
    if (focusWasInside) this.host.nativeElement.querySelector<HTMLButtonElement>('.avatar')?.focus();
  }

  isPro = computed(() => authUser()?.userplan?.toUpperCase() === 'PRO');
  /** App owner: the account menu shows "Owner dashboard". */
  isAdmin = computed(() => authUser()?.isAdmin === true);
  email = computed(() => authUser()?.email ?? '');
  initial = computed(() => (authUser()?.name || authUser()?.email || '?').trim().charAt(0).toUpperCase());

  logout(): void {
    this.authService.logout();
  }
}
