// ============================================================================
// EliteFiles | Theme Service — Pro users pick the app's colours
// ============================================================================
// What: four colour themes. Royal Sapphire is the default for everyone;
//       Pro users can switch to Paper & Ink, Vault Teal or Ruby Seal in the
//       header menu.
// How: the colours themselves are CSS variables (styles.scss = Sapphire,
//       themes.scss = the other three). This service only sets
//       data-theme="paper" | "vault" | "ruby" on <html>; the browser does
//       the rest, with no page reload and no JavaScript per component.
// Where the choice lives: this browser's localStorage ("ef-theme"). It is a
//       colour name, not personal data or a secret, so storing it there is
//       fine (the access token never goes there). It is per device for now;
//       saving it on the account needs a users.theme column (Hari's SQL).
// Pro only: the theme shown is computed from the choice AND the plan. If Pro
//       ends, the app quietly goes back to Sapphire; the choice is kept, so
//       it comes back when Pro is bought again.
// ============================================================================
import { Injectable, computed, effect, signal } from '@angular/core';
import { isProUser } from '../../state/auth/auth.state';

export type ThemeId = 'sapphire' | 'paper' | 'vault' | 'ruby';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  hint: string;
  /** Swatch colours for the picker: page, card, action, highlight.
   *  Fixed on purpose: a swatch shows ANOTHER theme's colours. */
  swatch: [string, string, string, string];
  /** Colour of the phone's status bar (<meta name="theme-color">). */
  browserBar: string;
}

export const THEMES: readonly ThemeOption[] = [
  { id: 'sapphire', name: 'Royal Sapphire', hint: 'Night navy and indigo', swatch: ['#0A1030', '#151C47', '#6366F1', '#F5B544'], browserBar: '#0A1030' },
  { id: 'paper', name: 'Paper and Ink', hint: 'Light paper, navy ink', swatch: ['#FAF7F0', '#FFFFFF', '#1B2A4A', '#C2621F'], browserBar: '#FAF7F0' },
  { id: 'vault', name: 'Vault Teal', hint: 'Deep teal and gold', swatch: ['#06191A', '#0C2A2A', '#14B8A6', '#F5B544'], browserBar: '#06191A' },
  { id: 'ruby', name: 'Ruby Seal', hint: 'Wine night, ruby red', swatch: ['#1A0A10', '#2A0F1A', '#E11D48', '#F5B544'], browserBar: '#1A0A10' },
];

const STORAGE_KEY = 'ef-theme';         // what the Pro user picked
const SHOWN_KEY = 'ef-theme-shown';     // what was actually shown last (for the early paint)
const DEFAULT_THEME: ThemeId = 'sapphire';

/** true for one of our four theme ids (anything else in storage is ignored). */
function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && THEMES.some(t => t.id === value);
}

/** Reads a saved theme id; storage can be blocked (private mode), so be careful. */
function readSaved(key: string): ThemeId {
  try {
    const v = localStorage.getItem(key);
    return isThemeId(v) ? v : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Saves a theme id; ignores blocked storage. */
function save(key: string, id: ThemeId): void {
  try {
    localStorage.setItem(key, id);
  } catch {
    // storage blocked: the theme still applies until the page is closed
  }
}

/**
 * What: puts a theme on the page: the data-theme attribute on <html> and
 * the phone's status-bar colour. Sapphire = no attribute (the :root default).
 */
function paintTheme(id: ThemeId): void {
  const root = document.documentElement;
  if (id === DEFAULT_THEME) root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', id);
  const bar = THEMES.find(t => t.id === id)?.browserBar;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar ?? '#0A1030');
}

/**
 * What: called by main.ts BEFORE Angular starts, so a Pro user's page does
 * not flash dark-blue first and then turn light. It trusts the saved choice;
 * a moment later ThemeService checks the plan and corrects it if needed.
 */
export function applySavedThemeEarly(): void {
  // The print shop's page (/share/:token) always uses the default theme:
  // the shop has no account, and it must look the same on every PC.
  if (location.pathname.startsWith('/share/')) return;
  // The theme that was really SHOWN last, not the Pro user's pick: after a
  // logout (or a Free user on the same phone) that is Sapphire, so nobody
  // sees a flash of someone else's theme.
  paintTheme(readSaved(SHOWN_KEY));
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly themes = THEMES;

  /** What the user picked (kept even while they are not Pro). */
  readonly chosen = signal<ThemeId>(readSaved(STORAGE_KEY));

  /** What is actually shown: the pick for Pro users, Sapphire for everyone else. */
  readonly active = computed<ThemeId>(() => (isProUser() ? this.chosen() : DEFAULT_THEME));

  /** Pro users may change the theme; the picker shows a lock for others. */
  readonly canChoose = isProUser;

  private firstPaint = true;

  // false until the app knows who is logged in (main.ts calls markReady()
  // after restoring the session). Before that, isProUser() is always false,
  // and painting then would undo applySavedThemeEarly() (dark flash).
  private ready = signal(false);

  constructor() {
    // Repaint whenever the shown theme changes (pick, login, logout, Pro ends)
    effect(() => {
      if (!this.ready()) return;
      const id = this.active();
      save(SHOWN_KEY, id);
      if (this.firstPaint) {
        this.firstPaint = false;
        paintTheme(id);
        return;
      }
      // Soft colour fade (themes.scss .theme-fading; off for reduced motion)
      const root = document.documentElement;
      root.classList.add('theme-fading');
      paintTheme(id);
      setTimeout(() => root.classList.remove('theme-fading'), 320);
    });
  }

  /** main.ts: the session check is finished, the plan is known now. */
  markReady(): void {
    this.ready.set(true);
  }

  /**
   * What: the picker calls this. Non-Pro users cannot switch (the picker
   * sends them to the Plans page instead), so the call is ignored for them.
   */
  choose(id: ThemeId): void {
    if (!isThemeId(id) || !isProUser()) return;
    this.chosen.set(id);
    save(STORAGE_KEY, id);
  }
}
