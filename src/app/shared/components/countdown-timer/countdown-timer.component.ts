import { Component, input, computed } from '@angular/core';
import { formatClock } from '../../utils/format-duration';

@Component({
  selector: 'app-countdown-timer',
  standalone: true,
  template: `
    <div class="countdown" [class.countdown--danger]="isDanger()" [class.countdown--critical]="isCritical()">
      <span class="countdown__icon">⏱</span>
      <span class="countdown__time">{{ display() }}</span>
    </div>
  `,
  styleUrl: './countdown-timer.component.scss',
})
export class CountdownTimerComponent {
  secondsRemaining = input.required<number>();

  // "09:59" for short shares, "1d 23:59:59" for long PRO shares
  display = computed(() => formatClock(this.secondsRemaining()));

  isDanger = computed(() => this.secondsRemaining() < 60);
  isCritical = computed(() => this.secondsRemaining() < 30);
}
