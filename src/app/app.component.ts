// ============================================================================
// EliteFiles | Root App Component — Standalone
// ============================================================================
// Shows the shared header (and phone bottom nav) only on signed-in pages.
// The print shop's /share/:token page and login/register stay full-screen.
// ============================================================================
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ToastComponent } from './shared/components/toast/toast.component';
import { AppHeaderComponent } from './layout/header/app-header.component';
import { isAuthenticated } from './state/auth/auth.state';

// Pages that never show the app header
const BARE_ROUTES = [/^\/login/, /^\/register/, /^\/share\//];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, ToastComponent, AppHeaderComponent],
  template: `
    <app-toast />
    @if (showHeader()) { <app-header /> }
    <main id="main"><router-outlet /></main>
  `,
  styles: [`
    :host {
      display: block;
      min-height: 100vh;
      min-height: 100dvh;
    }
  `],
})
export class AppComponent {
  private router = inject(Router);

  // Current URL as a signal (updates after every navigation)
  private url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(e => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  showHeader = computed(() =>
    isAuthenticated() && !BARE_ROUTES.some(r => r.test(this.url() ?? '')),
  );
}
