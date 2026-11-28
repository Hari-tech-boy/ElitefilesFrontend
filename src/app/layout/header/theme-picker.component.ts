// ============================================================================
// EliteFiles | Theme picker — the "Theme" section of the header menu
// ============================================================================
// What: four tiles, one per theme, each a tiny live preview (page, card,
//       action button, highlight) in that theme's own colours.
//   - Pro: tap a tile → the whole app changes colour at once (ThemeService).
//   - Free: the same tiles with a Pro lock; tapping one goes to Plans, so the
//     user sees what they would get.
// Accessibility: a radiogroup; each tile is a radio with its name and hint,
//   arrow keys move between tiles, the chosen one is announced as checked.
// How it connects: app-header.component.ts shows it in the avatar menu.
// ============================================================================
import { Component, ElementRef, inject, output } from '@angular/core';
import { Router } from '@angular/router';
import { ThemeService, ThemeId, ThemeOption } from '../../core/services/theme.service';
import { showToast } from '../../shared/components/toast/toast.component';

@Component({
  selector: 'app-theme-picker',
  standalone: true,
  template: `
    <div class="head">
      <span class="head__title" id="theme-title">Theme</span>
      @if (!theme.canChoose()) {
        <span class="badge badge--pro">Pro</span>
      }
    </div>

    <div class="grid" role="radiogroup" aria-labelledby="theme-title" (keydown)="onKey($event)">
      @for (t of theme.themes; track t.id; let i = $index) {
        <button type="button"
                class="tile"
                role="radio"
                [attr.aria-checked]="theme.active() === t.id"
                [attr.tabindex]="theme.active() === t.id ? 0 : -1"
                [attr.aria-label]="t.name + ', ' + t.hint + (theme.canChoose() ? '' : ', Pro feature')"
                [class.tile--on]="theme.active() === t.id"
                [class.tile--locked]="!theme.canChoose() && t.id !== 'sapphire'"
                (click)="pick(t)">
          <!-- Mini preview in the theme's own colours (fixed on purpose) -->
          <span class="mini" aria-hidden="true" [style.background]="t.swatch[0]">
            <span class="mini__card" [style.background]="t.swatch[1]">
              <span class="mini__line" [style.background]="t.swatch[3]"></span>
              <span class="mini__btn" [style.background]="t.swatch[2]"></span>
            </span>
            @if (theme.active() === t.id) {
              <span class="mini__check">
                <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </span>
            } @else if (!theme.canChoose() && t.id !== 'sapphire') {
              <span class="mini__lock">
                <svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
              </span>
            }
          </span>
          <span class="tile__name">{{ t.name }}</span>
          <span class="tile__hint">{{ t.hint }}</span>
        </button>
      }
    </div>

    @if (!theme.canChoose()) {
      <p class="upsell">Pick any theme with Pro.</p>
    }
  `,
  styles: [`
    :host { display: block; }
    svg { fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }

    .head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .head__title { font-size: 0.75rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--color-text-muted); }

    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

    .tile {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 6px 6px 8px;
      border-radius: var(--radius-md);
      border: 1px solid var(--color-border);
      background: rgb(var(--fg-rgb) / 0.03);
      text-align: left;
      color: var(--color-text-primary);
      transition: border-color var(--transition-fast), transform var(--transition-fast), background var(--transition-fast);
    }
    .tile:hover { border-color: var(--color-border-strong); background: rgb(var(--fg-rgb) / 0.06); }
    .tile:active { transform: scale(0.97); }
    .tile:focus-visible { outline: 2px solid var(--color-accent-bright); outline-offset: 2px; }
    .tile--on { border-color: var(--color-border-accent); background: rgb(var(--accent-rgb) / 0.1); }

    .mini {
      position: relative;
      display: block;
      width: 100%;
      aspect-ratio: 16 / 10;
      border-radius: 8px;
      overflow: hidden;
      margin-bottom: 6px;
      box-shadow: inset 0 0 0 1px rgb(var(--fg-rgb) / 0.12);
    }
    .mini__card {
      position: absolute;
      inset: 18% 14% 18% 14%;
      border-radius: 5px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 6px;
    }
    .mini__line { display: block; width: 55%; height: 4px; border-radius: 2px; }
    .mini__btn { display: block; height: 9px; border-radius: 3px; }
    .mini__check, .mini__lock {
      position: absolute;
      top: 4px;
      right: 4px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      display: grid;
      place-items: center;
    }
    .mini__check { background: var(--color-success); color: var(--color-on-success); }
    .mini__lock { background: rgb(var(--shadow-rgb) / 0.55); color: var(--color-pro-light); }
    .mini__check svg, .mini__lock svg { width: 11px; height: 11px; }
    .mini__lock svg { stroke-width: 2.4; }
    .tile--locked .mini { filter: saturate(0.7); }

    .tile__name { font-size: 0.8rem; font-weight: 700; }
    .tile__hint { font-size: 0.7rem; color: var(--color-text-muted); }

    .upsell { margin-top: 10px; font-size: 0.78rem; color: var(--color-text-secondary); }
  `],
})
export class ThemePickerComponent {
  readonly theme = inject(ThemeService);
  private router = inject(Router);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Tells the header menu to close (e.g. after going to Plans). */
  closed = output<void>();

  /**
   * What: a tile was tapped. Pro → switch theme. Free → explain and go to
   * Plans (the default theme is always "chosen", so tapping it does nothing).
   */
  pick(t: ThemeOption): void {
    if (this.theme.canChoose()) {
      this.theme.choose(t.id);
      return;
    }
    if (t.id === 'sapphire') return;
    showToast(`${t.name} is a Pro theme`, 'info');
    this.closed.emit();
    this.router.navigate(['/pricing']);
  }

  /**
   * What: arrow keys move between tiles, like any radio group. For Pro users
   * the theme follows the focus (standard radio behaviour).
   */
  onKey(e: KeyboardEvent): void {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const ids: ThemeId[] = this.theme.themes.map(t => t.id);
    const tiles = Array.from(this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.tile'));
    // Start from the tile that has focus (for Free users the active theme
    // never changes, so starting from it would never reach the last tiles)
    let current = tiles.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) current = Math.max(0, ids.indexOf(this.theme.active()));
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    const next = (current + step + ids.length) % ids.length;
    tiles[next]?.focus();
    if (this.theme.canChoose()) this.theme.choose(ids[next]);
  }
}
