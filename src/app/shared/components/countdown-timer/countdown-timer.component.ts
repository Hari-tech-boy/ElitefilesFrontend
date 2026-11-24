import { Component, input, computed } from '@angular/core';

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

  display = computed(() => {
    const total = this.secondsRemaining();
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  });

  isDanger = computed(() => this.secondsRemaining() < 60);
  isCritical = computed(() => this.secondsRemaining() < 30);
}
