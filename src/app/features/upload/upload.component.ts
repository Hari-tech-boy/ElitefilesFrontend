import { Component, inject, signal, computed, OnInit, DestroyRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { UploadService } from '../../core/services/upload.service';
import { ShareService } from '../../core/services/share.service';
import { authUser } from '../../state/auth/auth.state';
import { uploadStage, uploadProgress, selectedFile, uploadPassword, expiryMinutes, resetUploadState } from '../../state/upload/upload.state';
import { dailyUsage } from '../../state/share/share.state';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { DragDropZoneComponent } from '../../shared/components/drag-drop-zone/drag-drop-zone.component';
import { ProgressBarComponent } from '../../shared/components/progress-bar/progress-bar.component';
import { showToast } from '../../shared/components/toast/toast.component';
import { DailyUsage } from '../../core/models/share.model';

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

  isPro = computed(() => this.user()?.Userplan?.toUpperCase() === 'PRO');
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

    this.uploadService.uploadFile(f, this.password(), this.expiry());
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
