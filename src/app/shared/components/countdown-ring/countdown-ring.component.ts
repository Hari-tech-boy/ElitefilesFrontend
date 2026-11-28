// ============================================================================
// EliteFiles | Countdown Ring — circular timer
// ============================================================================
// What: an SVG circle that empties as time runs out, with the time in the
//       middle ("9:58", "6d 23h"). Colour moves blue → amber (last 20%) →
//       red (last minute) so urgency is visible at a glance.
// How: stroke-dashoffset is a percentage of the circle's length; CSS
//       transitions it smoothly between the 1-second updates.
// Inputs:
//   seconds — time left (e.g. from timeRemaining())
//   total   — full length of the share in seconds (for the % filled);
//             if unknown, pass 0 and the ring stays full
//   size    — diameter in px
// ============================================================================
import { Component, computed, input } from '@angular/core';
import { formatClock } from '../../utils/format-duration';

@Component({
  selector: 'app-countdown-ring',
  standalone: true,
  template: `
    <div class="ring" [style.--size.px]="size()" [attr.data-level]="level()"
         role="timer" [attr.aria-label]="ariaLabel()">
      <svg viewBox="0 0 100 100">
        <circle class="track" cx="50" cy="50" r="44" />
        <circle class="bar" cx="50" cy="50" r="44" pathLength="100"
                [style.stroke-dashoffset]="100 - percent()" />
      </svg>
      <div class="label">
        <span class="time">{{ shortLabel() }}</span>
        @if (caption()) { <span class="caption">{{ caption() }}</span> }
      </div>
    </div>
  `,
  styles: [`
    :host { display: inline-block; }
    .ring {
      --size: 96px;
      --c: var(--color-accent-bright);
      position: relative;
      width: var(--size);
      height: var(--size);
    }
    .ring[data-level='warn'] { --c: var(--color-warning); }
    .ring[data-level='critical'] { --c: var(--color-danger-bright); }
    .ring[data-level='critical'] .bar { animation: beat 1s var(--ease-in-out) infinite; }

    svg { width: 100%; height: 100%; transform: rotate(-90deg); overflow: visible; }
    circle { fill: none; stroke-width: 8; stroke-linecap: round; }
    .track { stroke: rgb(var(--fg-rgb) / 0.08); }
    .bar {
      stroke: var(--c);
      stroke-dasharray: 100;
      filter: drop-shadow(0 0 6px color-mix(in srgb, var(--c) 55%, transparent));
      transition: stroke-dashoffset 1s linear, stroke 400ms var(--ease-out);
    }

    .label {
      position: absolute;
      inset: 0;
      display: grid;
      place-content: center;
      text-align: center;
      line-height: 1.1;
    }
    .time {
      font-weight: 800;
      font-size: calc(var(--size) * 0.2);
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
      color: var(--color-text-primary);
    }
    .caption {
      margin-top: 2px;
      font-size: calc(var(--size) * 0.095);
      color: var(--color-text-muted);
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-weight: 600;
    }
    @keyframes beat { 50% { opacity: 0.55; } }
  `],
})
export class CountdownRingComponent {
  seconds = input.required<number>();
  total = input<number>(0);
  size = input<number>(96);
  caption = input<string>('left');

  percent = computed(() => {
    const t = this.total();
    if (!t || t <= 0) return 100;
    return Math.max(0, Math.min(100, (this.seconds() / t) * 100));
  });

  level = computed(() => {
    const s = this.seconds();
    if (s <= 60) return 'critical';
    return this.percent() <= 20 ? 'warn' : 'ok';
  });

  // Short text that fits the circle: "9:58", "1:02:05", "6d 23h"
  shortLabel = computed(() => {
    const s = Math.max(0, Math.floor(this.seconds()));
    if (s >= 86400) {
      const d = Math.floor(s / 86400);
      const h = Math.floor((s % 86400) / 3600);
      return `${d}d ${h}h`;
    }
    return formatClock(s).replace(/^0(\d:)/, '$1');
  });

  ariaLabel = computed(() => `${this.shortLabel()} remaining`);
}
