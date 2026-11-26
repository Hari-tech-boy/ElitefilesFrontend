// ============================================================================
// EliteFiles | Processing Status — what Priya sees while her file is locked
// ============================================================================
// What: the 3D shield closing its padlock, a title, a list of steps
//       (done / in progress / waiting) and the upload progress bar.
// Why:  a separate, display-only piece so the upload page stays small. All
//       the logic (which step is active) lives in UploadComponent and is
//       passed in through the inputs below.
// ============================================================================
import { Component, input } from '@angular/core';
import { Shield3dComponent } from '../../../../shared/components/shield-3d/shield-3d.component';
import { ProgressBarComponent } from '../../../../shared/components/progress-bar/progress-bar.component';

export interface ProcessStep {
  key: string;
  label: string;
  state: 'done' | 'active' | 'pending';
}

@Component({
  selector: 'app-processing-status',
  standalone: true,
  imports: [Shield3dComponent, ProgressBarComponent],
  template: `
    <section class="work card rise" aria-labelledby="work-title">
      <app-shield-3d [size]="120" state="locking" />
      <h1 id="work-title" class="work__title">{{ heading() }}</h1>
      <p class="work__sub">Keep this page open. It only takes a few seconds.</p>
      <p class="sr-only" role="status">{{ status() }}</p>

      <ol class="work__steps">
        @for (s of steps(); track s.key) {
          <li [class]="'wstep wstep--' + s.state">
            <span class="wstep__mark" aria-hidden="true">
              @if (s.state === 'done') {
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              }
            </span>
            <span class="wstep__label">{{ s.label }}</span>
            <span class="sr-only">
              @switch (s.state) { @case ('done') { (done) } @case ('active') { (in progress) } @default { (waiting) } }
            </span>
          </li>
        }
      </ol>

      <app-progress-bar class="work__bar" [progress]="progress()" />
    </section>
  `,
  styleUrl: './processing-status.component.scss',
})
export class ProcessingStatusComponent {
  // Big heading, e.g. "Locking your document"
  heading = input<string>('');
  // Short text read out by screen readers when the stage changes
  status = input<string>('');
  steps = input<ProcessStep[]>([]);
  // Upload progress 0–100
  progress = input<number>(0);
}
