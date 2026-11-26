import { Component, input } from '@angular/core';

@Component({
  selector: 'app-button',
  standalone: true,
  template: `
    <button
      [class]="'btn btn--' + variant()"
      [disabled]="disabled() || loading()"
      [type]="type()"
    >
      @if (loading()) {
        <span class="btn__spinner"></span>
      }
      <ng-content />
    </button>
  `,
  styleUrl: './button.component.scss',
})
export class ButtonComponent {
  variant = input<'primary' | 'success' | 'ghost' | 'danger'>('primary');
  loading = input<boolean>(false);
  disabled = input<boolean>(false);
  type = input<'button' | 'submit'>('button');
}
