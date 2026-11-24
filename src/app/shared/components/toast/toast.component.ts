// ============================================================================
// EliteFiles | Toast Component — Signal-driven notification queue
// ============================================================================
import { Component, signal } from '@angular/core';

export interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'error' | 'info';
}

// ── Global toast signal + helper ─────────────────────────────────────────────
export const toasts = signal<ToastMessage[]>([]);

export function showToast(text: string, type: 'success' | 'error' | 'info' = 'info'): void {
  const id = Date.now();
  toasts.update(list => [...list, { id, text, type }]);
  setTimeout(() => {
    toasts.update(list => list.filter(t => t.id !== id));
  }, 3000);
}

@Component({
  selector: 'app-toast',
  standalone: true,
  template: `
    <div class="toast-container">
      @for (toast of toasts(); track toast.id) {
        <div class="toast toast--{{ toast.type }}">
          <span class="toast__icon">
            @switch (toast.type) {
              @case ('success') { ✓ }
              @case ('error') { ✕ }
              @case ('info') { ℹ }
            }
          </span>
          <span class="toast__text">{{ toast.text }}</span>
        </div>
      }
    </div>
  `,
  styleUrl: './toast.component.scss',
})
export class ToastComponent {
  toasts = toasts;
}
