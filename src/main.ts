// ============================================================================
// EliteFiles | Bootstrap — Application Entry Point
// ============================================================================
import { inject, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AuthService } from './app/core/services/auth.service';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideAnimations } from '@angular/platform-browser/animations';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { jwtInterceptor } from './app/core/interceptors/jwt.interceptor';
import { errorInterceptor } from './app/core/interceptors/error.interceptor';

import * as pdfjsLib from 'pdfjs-dist';
pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs';

bootstrapApplication(AppComponent, {
  providers: [
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(
      withFetch(),
      withInterceptors([jwtInterceptor, errorInterceptor])
    ),
    provideAnimations(),
    // Stay logged in after a page reload: before the first route loads, trade
    // the httpOnly refresh cookie for a new access token + user. Skipped on
    // the print shop's /share/:token page (no account, should open instantly).
    provideAppInitializer(() => {
      if (location.pathname.startsWith('/share/')) return;
      return inject(AuthService).restoreSession().then(() => undefined);
    }),
  ],
}).catch((err) => console.error(err));
