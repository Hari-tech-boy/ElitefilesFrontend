// ============================================================================
// EliteFiles | 3D Shield — brand mark with real depth, pure CSS (no WebGL)
// ============================================================================
// What: a floating shield with a padlock, built from stacked layers moved
//       along the Z axis (that gives it real thickness when it turns).
// Why CSS and not three.js: a 3D engine adds ~600 kB and drains budget phones
//       and print-shop PCs. This is a few kB and runs on the GPU.
// States:
//   'idle'    — gentle float + sway (login, empty upload)
//   'locking' — padlock shackle closes, glow pulses (while encrypting)
//   'locked'  — closed lock + success glow (file sealed / share created)
//   'ended'   — dimmed, cracked-open lock (file deleted / revoked)
// Pointer: on mouse devices the shield tilts toward the cursor.
// Reduced motion: no float, no tilt, no glow pulse (styles.scss + below).
// ============================================================================
import { Component, ElementRef, NgZone, OnDestroy, OnInit, inject, input } from '@angular/core';

export type ShieldState = 'idle' | 'locking' | 'locked' | 'ended';

@Component({
  selector: 'app-shield-3d',
  standalone: true,
  template: `
    <div class="stage" [style.--size.px]="size()" [attr.data-state]="state()" aria-hidden="true">
      <div class="float">
        <div class="tilt">
          <!-- back face + extrusion layers (thickness) -->
          @for (z of depthLayers; track z) {
            <svg class="layer layer--depth" viewBox="0 0 120 140" [style.--z]="z">
              <path [attr.d]="shieldPath" />
            </svg>
          }
          <!-- front face -->
          <svg class="layer layer--front" viewBox="0 0 120 140">
            <defs>
              <!-- face follows the theme's accent (Sapphire: #A5B4FC -> #6366F1 -> deep indigo) -->
              <linearGradient id="sf-face" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" style="stop-color: var(--color-accent-soft)" />
                <stop offset="0.5" style="stop-color: var(--color-accent)" />
                <stop offset="1" style="stop-color: var(--shield-dark)" />
              </linearGradient>
              <!-- rim stays white on purpose: it is light reflecting off the coloured shield, in every theme -->
              <linearGradient id="sf-rim" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="rgba(255,255,255,0.7)" />
                <stop offset="1" stop-color="rgba(255,255,255,0.05)" />
              </linearGradient>
            </defs>
            <path [attr.d]="shieldPath" fill="url(#sf-face)" stroke="url(#sf-rim)" stroke-width="2.5" />
            <!-- padlock -->
            <g class="lock" transform="translate(60 76)">
              <path class="shackle" d="M-13 -6 V-17 a13 13 0 0 1 26 0 V-6"
                    fill="none" stroke-width="5.5" stroke-linecap="round" />
              <rect class="lock-body" x="-19" y="-7" width="38" height="30" rx="7" />
              <circle class="keyhole" cx="0" cy="6" r="4.2" />
              <rect class="keyhole" x="-1.6" y="7" width="3.2" height="8" rx="1.6" />
            </g>
          </svg>
          <!-- moving light sheen across the face -->
          <div class="sheen"></div>
        </div>
      </div>
      <div class="glow"></div>
      <div class="floor-shadow"></div>
    </div>
  `,
  styles: [`
    :host { display: inline-block; }

    .stage {
      --size: 120px;
      --rx: 0deg;   /* pointer tilt, set from TS */
      --ry: 0deg;
      position: relative;
      width: var(--size);
      height: calc(var(--size) * 1.25);
      perspective: 700px;
      /* Darker shades of the theme's accent for the 3D sides and keyhole.
         Mixed with black on purpose: it is physical shading of the shield's
         own colour, the same in every theme (Sapphire ~ #3730A3, #2E2A7A,
         #1E1B4B, #4F46E5 as before). */
      --shield-dark: color-mix(in srgb, var(--color-accent) 62%, black);
      --shield-side: color-mix(in srgb, var(--color-accent) 47%, black);
      --shield-edge: color-mix(in srgb, var(--color-accent) 30%, black);
      --shield-keyhole: color-mix(in srgb, var(--color-accent) 85%, black);
    }

    .float {
      position: absolute;
      inset: 0;
      transform-style: preserve-3d;
      animation: float 5.5s var(--ease-in-out) infinite;
    }

    .tilt {
      position: absolute;
      inset: 0;
      transform-style: preserve-3d;
      transform: rotateX(var(--rx)) rotateY(var(--ry));
      transition: transform 400ms var(--ease-out);
      animation: sway 9s var(--ease-in-out) infinite;
    }

    .layer {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .layer--depth {
      transform: translateZ(calc(var(--z) * 1px));
      path { fill: var(--shield-side); stroke: var(--shield-edge); stroke-width: 2; }
    }
    .layer--front {
      transform: translateZ(1px);
      filter: drop-shadow(0 10px 18px rgb(var(--shadow-rgb) / 0.35));
    }

    .lock { transform-box: fill-box; }
    .lock-body { fill: var(--color-on-accent); }
    .keyhole { fill: var(--shield-keyhole); }
    .shackle {
      stroke: var(--color-on-accent);
      transform-box: fill-box;
      transform-origin: 85% 100%;
      transition: transform 500ms var(--ease-spring);
    }

    .sheen {
      position: absolute;
      inset: 6% 10% 10%;
      transform: translateZ(2px);
      clip-path: polygon(50% 0, 100% 12%, 100% 55%, 50% 100%, 0 55%, 0 12%);
      /* stays white on purpose: a light reflection on the coloured shield, in every theme */
      background: linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.35) 45%, transparent 60%);
      background-size: 250% 100%;
      animation: sheen 4.5s var(--ease-in-out) infinite;
      pointer-events: none;
    }

    .glow {
      position: absolute;
      inset: 15%;
      border-radius: 50%;
      background: radial-gradient(circle, rgb(var(--accent-rgb) / 0.55), transparent 70%);
      filter: blur(18px);
      z-index: -1;
      transition: background var(--dur-slow) var(--ease-out);
    }

    .floor-shadow {
      position: absolute;
      left: 22%;
      right: 22%;
      bottom: -10%;
      height: 10%;
      border-radius: 50%;
      background: radial-gradient(closest-side, rgb(var(--shadow-rgb) / 0.45), transparent);
      animation: shadow 5.5s var(--ease-in-out) infinite;
    }

    /* ── states ── */
    [data-state='idle'] .shackle { transform: translateY(-2px) rotate(-28deg); }

    [data-state='locking'] .shackle { animation: shackle-close 1.2s var(--ease-in-out) infinite; }
    [data-state='locking'] .glow { animation: glow-pulse 1.2s var(--ease-in-out) infinite; }

    [data-state='locked'] .shackle { transform: none; }
    [data-state='locked'] .glow { background: radial-gradient(circle, rgb(var(--success-rgb) / 0.6), transparent 70%); }
    [data-state='locked'] .tilt { animation: seal 900ms var(--ease-spring) both, sway 9s var(--ease-in-out) 900ms infinite; }

    [data-state='ended'] { filter: grayscale(0.85) brightness(0.75); }
    [data-state='ended'] .shackle { transform: translateY(-4px) rotate(-38deg); }
    [data-state='ended'] .float, [data-state='ended'] .sheen { animation: none; }

    @keyframes float  { 50% { transform: translateY(-8%); } }
    @keyframes shadow { 50% { transform: scale(0.8); opacity: 0.6; } }
    @keyframes sway   { 0%, 100% { rotate: y -14deg; } 50% { rotate: y 14deg; } }
    @keyframes sheen  { 0% { background-position: 150% 0; } 60%, 100% { background-position: -50% 0; } }
    @keyframes shackle-close {
      0%, 100% { transform: translateY(-2px) rotate(-28deg); }
      45%, 60% { transform: none; }
    }
    @keyframes glow-pulse { 50% { transform: scale(1.25); opacity: 0.6; } }
    @keyframes seal {
      0%   { transform: rotateY(-180deg) scale(0.6); }
      100% { transform: rotateX(var(--rx)) rotateY(var(--ry)) scale(1); }
    }

    @media (prefers-reduced-motion: reduce) {
      .float, .tilt, .sheen, .floor-shadow, .glow { animation: none !important; }
    }
  `],
})
export class Shield3dComponent implements OnInit, OnDestroy {
  size = input<number>(120);
  state = input<ShieldState>('idle');

  // 10 layers 1.2px apart = ~12px of solid thickness when the shield turns
  depthLayers = Array.from({ length: 10 }, (_, i) => -(i + 1) * 1.2);
  shieldPath = 'M60 4 L112 20 V62 C112 98 90 122 60 136 C30 122 8 98 8 62 V20 Z';

  private host = inject(ElementRef<HTMLElement>);
  private zone = inject(NgZone);
  private cleanup: (() => void) | null = null;

  /**
   * What: tilts the shield toward the mouse pointer (desktop only).
   * Runs outside Angular's change detection and at most once per frame,
   * so moving the mouse costs almost nothing.
   */
  ngOnInit(): void {
    const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!canHover || reduced) return;

    this.zone.runOutsideAngular(() => {
      let frame = 0;
      const onMove = (e: PointerEvent) => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const stage = this.host.nativeElement.querySelector('.stage') as HTMLElement | null;
          if (!stage) return;
          const r = stage.getBoundingClientRect();
          const dx = (e.clientX - (r.left + r.width / 2)) / window.innerWidth;
          const dy = (e.clientY - (r.top + r.height / 2)) / window.innerHeight;
          stage.style.setProperty('--ry', `${Math.max(-1, Math.min(1, dx)) * 28}deg`);
          stage.style.setProperty('--rx', `${Math.max(-1, Math.min(1, -dy)) * 18}deg`);
        });
      };
      window.addEventListener('pointermove', onMove, { passive: true });
      this.cleanup = () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(frame); };
    });
  }

  ngOnDestroy(): void {
    this.cleanup?.();
  }
}
