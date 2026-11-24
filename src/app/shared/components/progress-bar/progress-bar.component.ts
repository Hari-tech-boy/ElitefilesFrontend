import { Component, input, computed } from '@angular/core';

@Component({
  selector: 'app-progress-bar',
  standalone: true,
  template: `
    <div class="progress">
      <div class="progress__track">
        <div class="progress__fill" [class.progress__fill--done]="isDone()" [style.width.%]="progress()"></div>
      </div>
      <span class="progress__text">{{ progress() }}%</span>
    </div>
  `,
  styleUrl: './progress-bar.component.scss',
})
export class ProgressBarComponent {
  progress = input.required<number>();
  isDone = computed(() => this.progress() >= 100);
}
