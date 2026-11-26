// ============================================================================
// EliteFiles | Auth brand panel — shared by Login and Register
// ============================================================================
// What: the "hero" half of the sign-in pages: 3D shield, headline, one-line
//       promise, then trust chips (phone) or 3 benefit rows (desktop).
// Why one component: login and register show the exact same brand story, so
//       it lives in one place and both pages stay small.
// How it connects: <app-auth-brand /> is placed first inside the page grid of
//       login.component.html and register.component.html.
// ============================================================================
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Shield3dComponent } from '../../../shared/components/shield-3d/shield-3d.component';

@Component({
  selector: 'app-auth-brand',
  standalone: true,
  imports: [Shield3dComponent],
  template: `
    <div class="hero rise" style="--i: 0">
      <app-shield-3d [size]="shieldSize()" state="idle" />
    </div>

    <p class="brand rise" style="--i: 1">EliteFiles</p>
    <h1 class="title gradient-text rise" style="--i: 1">Share documents.<br />Leave no trace.</h1>
    <p class="sub rise" style="--i: 2">
      Send your Aadhaar, marksheet or bank papers to the print shop without leaving a copy behind.
    </p>

    <!-- Phone: 3 small trust chips in one row -->
    <ul class="chips rise" style="--i: 3" aria-label="How your file is protected">
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
        AES-256
      </li>
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M10 2h4" /></svg>
        Auto-delete
      </li>
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
        View-only
      </li>
    </ul>

    <!-- Desktop: the same 3 promises with one short line each -->
    <ul class="benefits">
      @for (b of benefits; track b.title; let i = $index) {
        <li class="rise" [style.--i]="3 + i">
          <span class="ico" [attr.data-tone]="b.tone">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="b.icon" /></svg>
          </span>
          <span>
            <strong>{{ b.title }}</strong>
            <small>{{ b.text }}</small>
          </span>
        </li>
      }
    </ul>
  `,
  styles: `
    :host { display: flex; flex-direction: column; align-items: center; text-align: center; }

    /* Soft halo behind the shield (static gradient, only opacity breathes) */
    .hero { position: relative; isolation: isolate; display: grid; place-items: center; margin-bottom: 14px; }
    .hero::before {
      content: ''; position: absolute; inset: -30%; border-radius: 50%; z-index: -1;
      background: radial-gradient(circle, rgb(var(--accent-rgb) / 0.38) 0%, transparent 62%);
      animation: halo 4s var(--ease-in-out) infinite alternate;
    }
    @keyframes halo { from { opacity: 0.55; } to { opacity: 1; } }

    .brand {
      font-size: 0.75rem; font-weight: 800; letter-spacing: 0.22em; text-transform: uppercase;
      color: var(--color-accent-bright); margin-bottom: 6px;
    }
    .title {
      font-size: clamp(1.9rem, 1.4rem + 2.4vw, 3.1rem); font-weight: 800;
      line-height: 1.08; letter-spacing: -0.035em; padding-bottom: 2px;
    }
    .sub { margin-top: 10px; max-width: 34ch; color: var(--color-text-secondary); font-size: 0.95rem; line-height: 1.5; }

    svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: none; }

    .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 16px; list-style: none; }
    .chips li {
      display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px;
      border-radius: var(--radius-pill); border: 1px solid var(--color-border-strong);
      background: rgba(255, 255, 255, 0.05); font-size: 0.75rem; font-weight: 600; color: var(--color-text-secondary);
    }
    .chips li svg { color: var(--color-accent-bright); }

    .benefits { display: none; list-style: none; margin-top: 28px; gap: 18px; }
    .benefits li { display: flex; gap: 14px; align-items: flex-start; }
    .benefits strong { display: block; font-size: 1rem; }
    .benefits small { display: block; color: var(--color-text-secondary); font-size: 0.88rem; line-height: 1.45; }
    .ico {
      display: grid; place-items: center; width: 40px; height: 40px; flex: none;
      border-radius: var(--radius-md); background: rgb(var(--accent-rgb) / 0.16); color: var(--color-accent-bright);
    }
    .ico[data-tone='success'] { background: rgb(var(--success-rgb) / 0.18); color: var(--color-success-bright); }
    .ico[data-tone='warning'] { background: rgb(var(--pro-rgb) / 0.16); color: var(--color-warning); }
    .ico svg { width: 20px; height: 20px; }

    /* Desktop: left-aligned brand column, benefit rows instead of chips */
    @media (min-width: 900px) {
      :host { align-items: flex-start; text-align: left; }
      .hero { margin-bottom: 22px; }
      .sub { font-size: 1.05rem; }
      .chips { display: none; }
      .benefits { display: grid; }
    }
  `,
})
export class AuthBrandComponent {
  private destroyRef = inject(DestroyRef);

  // True on screens 900px and wider (two-column layout). UI only.
  private wide = signal(false);

  // The shield is 110px on phones and 180px on desktop.
  shieldSize = computed(() => (this.wide() ? 180 : 110));

  // The three promises shown on desktop. Icons are simple SVG paths.
  benefits = [
    {
      title: 'Locked with a password',
      text: 'Every file is sealed with AES-256. Only someone with the password can open it.',
      icon: 'M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3',
      tone: 'accent',
    },
    {
      title: 'Deletes itself',
      text: 'You pick the timer. When it ends, the file is wiped from our server.',
      icon: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 9v4l2.5 2M10 2h4',
      tone: 'success',
    },
    {
      title: 'View and print only',
      text: 'The shop opens it in the browser. No download button, no copy on WhatsApp.',
      icon: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
      tone: 'warning',
    },
  ];

  // Watch the screen width so the shield size follows the layout.
  // The listener is removed when the page is left (DestroyRef).
  constructor() {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 900px)');
    this.wide.set(mq.matches);
    const onChange = (e: MediaQueryListEvent) => this.wide.set(e.matches);
    mq.addEventListener('change', onChange);
    this.destroyRef.onDestroy(() => mq.removeEventListener('change', onChange));
  }
}
