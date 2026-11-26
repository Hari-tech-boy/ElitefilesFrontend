import { Component, inject, signal, computed, effect, OnInit, DestroyRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { UploadService } from '../../core/services/upload.service';
import { ShareService } from '../../core/services/share.service';
import { authUser } from '../../state/auth/auth.state';
import { uploadStage, uploadProgress, selectedFile, uploadPassword, expiryMinutes, uploadError, resetUploadState } from '../../state/upload/upload.state';
import { dailyUsage } from '../../state/share/share.state';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { DragDropZoneComponent } from '../../shared/components/drag-drop-zone/drag-drop-zone.component';
import { ProgressBarComponent } from '../../shared/components/progress-bar/progress-bar.component';
import { showToast } from '../../shared/components/toast/toast.component';
import { DailyUsage } from '../../core/models/share.model';
import {
  FREE_EXPIRY_OPTIONS,
  PRO_EXPIRY_OPTIONS,
  DEFAULT_EXPIRY_MINUTES,
  CUSTOM_PASSWORD_MIN_LENGTH,
  CUSTOM_PASSWORD_MAX_LENGTH,
} from '../../core/models/plan-rules';

@Component({
  selector: 'app-upload',
  standalone: true,
  imports: [FormsModule, RouterLink, ButtonComponent, DragDropZoneComponent, ProgressBarComponent],
  templateUrl: './upload.component.html',
  styleUrl: './upload.component.scss',
})
export class UploadComponent implements OnInit {
  private uploadService = inject(UploadService);
  private shareService = inject(ShareService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  user = authUser;
  stage = uploadStage;
  progress = uploadProgress;
  file = selectedFile;
  password = uploadPassword;
  expiry = expiryMinutes;
  usage = dailyUsage;

  error = uploadError;

  // Plan for this page: prefer the DB plan from /share/daily-usage (fresh on
  // every page load), fall back to the login data until it arrives. The login
  // token can be stale right after upgrading or after Pro ends.
  isPro = computed(() => {
    const plan = this.usage()?.userplan ?? this.user()?.Userplan;
    return plan?.toUpperCase() === 'PRO';
  });

  // Expiry buttons for this user's plan (server checks the same list)
  expiryOptions = computed(() => (this.isPro() ? PRO_EXPIRY_OPTIONS : FREE_EXPIRY_OPTIONS));
  passwordMin = CUSTOM_PASSWORD_MIN_LENGTH;
  passwordMax = CUSTOM_PASSWORD_MAX_LENGTH;

  // If the plan changes while the page is open (e.g. PRO -> FREE), a chosen
  // expiry like "7 days" is no longer allowed. Snap back to the default.
  private keepExpiryValid = effect(() => {
    const allowed = this.expiryOptions().map(o => o.minutes);
    if (!allowed.includes(expiryMinutes())) expiryMinutes.set(DEFAULT_EXPIRY_MINUTES);
  });

  // Empty is fine (auto-generate); otherwise it must be 8–64 characters
  passwordError = computed(() => {
    const p = this.password().trim();
    if (!p) return '';
    if (p.length < this.passwordMin) return `At least ${this.passwordMin} characters, or leave empty to auto-generate`;
    if (p.length > this.passwordMax) return `At most ${this.passwordMax} characters`;
    return '';
  });

  isImage = computed(() => {
    const f = this.file();
    return f ? ['image/jpeg', 'image/png', 'image/webp'].includes(f.type) : false;
  });
  fileSize = computed(() => {
    const f = this.file();
    if (!f) return '';
    const kb = f.size / 1024;
    return kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb.toFixed(0)} KB`;
  });

  stageText = computed(() => {
    switch (this.stage()) {
      case 'UPLOADING': return 'Uploading...';
      case 'CONVERTING': return 'Converting...';
      case 'PROTECTING': return 'Protecting...';
      case 'DONE': return 'Done ✓';
      case 'ERROR': return 'Upload failed';
      default: return '';
    }
  });

  ngOnInit(): void {
    resetUploadState();
    // Clear any usage left from an earlier visit (or another account), then
    // load fresh usage + DB plan for this user
    dailyUsage.set(null);
    this.shareService.getDailyUsage().catch(() => {});
    this.destroyRef.onDestroy(() => resetUploadState());
  }

  onFileSelected(file: File): void {
    selectedFile.set(file);
  }

  removeFile(): void {
    selectedFile.set(null);
  }

  onExpiryChange(value: number): void {
    expiryMinutes.set(value);
  }

  onUpload(): void {
    const f = this.file();
    if (!f) { showToast('Please select a file', 'error'); return; }

    const u = this.usage();
    if (u && u.remaining <= 0) {
      showToast('Daily share limit reached. Upgrade to Pro!', 'error');
      return;
    }

    if (this.passwordError()) { showToast(this.passwordError(), 'error'); return; }

    // FREE users never send a password; the server generates one
    const password = this.isPro() ? this.password().trim() : '';
    this.uploadService.uploadFile(f, password, this.expiry(), () => {
      this.shareService.getDailyUsage().catch(() => {});
    });
  }

  goToDashboard(): void {
    this.router.navigate(['/dashboard']);
  }

  logout(): void {
    import('../../core/services/auth.service').then(m => {
      const authService = inject(m.AuthService);
      authService.logout();
    });
  }
}
