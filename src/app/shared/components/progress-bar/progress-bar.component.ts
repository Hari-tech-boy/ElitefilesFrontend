// ============================================================================
// EliteFiles | Progress Bar — gradient fill with a soft glow and percentage
// ============================================================================
// What: shows how much of the file has been sent (0–100).
// Why:  people on slow mobile data need to see that something is happening.
// The fill turns green at 100%. A light shimmer moves inside the fill while
// it is still running (transform only, so it is cheap on old phones).
// ============================================================================
import { Component, input, computed } from '@angular/core';

@Component({
  selector: 'app-progress-bar',
  standalone: true,
  template: `
    <div class="progress">
      <div
        class="progress__track"
        role="progressbar"
        [attr.aria-label]="label()"
        aria-valuemin="0"
        aria-valuemax="100"
        [attr.aria-valuenow]="clamped()"
      >
        <div class="progress__fill" [class.progress__fill--done]="isDone()" [style.width.%]="clamped()"></div>
      </div>
      <span class="progress__text" aria-hidden="true">{{ clamped() }}%</span>
    </div>
  `,
  styleUrl: './progress-bar.component.scss',
})
export class ProgressBarComponent {
  progress = input.required<number>();
  // Screen-reader name for the bar
  label = input<string>('Upload progress');

  // Keep the value inside 0–100 so the bar never overflows
  clamped = computed(() => Math.max(0, Math.min(100, Math.round(this.progress() || 0))));
  isDone = computed(() => this.clamped() >= 100);
}
