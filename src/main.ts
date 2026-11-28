// ============================================================================
// EliteFiles | Bootstrap — Application Entry Point
// ============================================================================
// Performance notes (26 Nov 2026):
//  - pdf.js (~300 kB) is NOT imported here any more. Only the print shop's
//    page needs it, so it loads it on demand (see public-share.component).
//  - No @angular/animations: all motion is CSS + the browser's View
//    Transitions API (withViewTransitions), which costs no JavaScript.
// ============================================================================
import { inject, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling, withViewTransitions } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { AuthService } from './app/core/services/auth.service';
import { ThemeService, applySavedThemeEarly } from './app/core/services/theme.service';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { jwtInterceptor } from './app/core/interceptors/jwt.interceptor';
import { errorInterceptor } from './app/core/interceptors/error.interceptor';

// Pro themes: paint the saved theme before Angular starts (no dark flash
// for a Paper & Ink user). ThemeService corrects it once the plan is known.
applySavedThemeEarly();

bootstrapApplication(AppComponent, {
  providers: [
    provideRouter(
      routes,
      withComponentInputBinding(),
      // Every new page opens at the top (before, a page opened at the old
      // page's scroll position); Back still returns to where you were.
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
      // Smooth cross-fade between pages (browsers without support just swap
      // pages instantly; styles.scss turns it off for "reduce motion" users)
      withViewTransitions({ skipInitialTransition: true }),
    ),
    provideHttpClient(
      withFetch(),
      withInterceptors([jwtInterceptor, errorInterceptor])
    ),
    // Stay logged in after a page reload: before the first route loads, trade
    // the httpOnly refresh cookie for a new access token + user. Skipped on
    // the print shop's /share/:token page (no account, should open instantly).
    // Then the theme: once we know who is logged in (and whether they are
    // Pro), ThemeService shows their theme or the default.
    provideAppInitializer(() => {
      const theme = inject(ThemeService);
      if (location.pathname.startsWith('/share/')) { theme.markReady(); return; }
      return inject(AuthService).restoreSession().then(
        () => theme.markReady(),
        () => theme.markReady(),
      );
    }),
  ],
}).catch((err) => console.error(err));
