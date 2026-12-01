import { Component, inject, signal, computed, effect, OnInit, DestroyRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { UploadService } from '../../core/services/upload.service';
import { ShareService } from '../../core/services/share.service';
import { authUser } from '../../state/auth/auth.state';
import { uploadStage, uploadProgress, selectedFile, uploadPassword, expiryMinutes, uploadError, resetUploadState, purposeOn, purposeText, uploadLayout, backFile, frontTurn, backTurn, UploadLayout, printCopies, printColour } from '../../state/upload/upload.state';
import { MAX_COPIES, printNoteText } from '../../shared/utils/print-note';
import { IdCardSheetComponent } from './components/id-card-sheet/id-card-sheet.component';
import { ScanEditorComponent } from '../../shared/scan/scan-editor.component';
import { ScanChoice } from '../../shared/scan/scan-image';
import { PURPOSE_MAX, PURPOSE_PRESETS, cleanPurpose, purposeProblem, stampLabel } from '../../shared/utils/purpose-stamp';
import { dailyUsage } from '../../state/share/share.state';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { DragDropZoneComponent } from '../../shared/components/drag-drop-zone/drag-drop-zone.component';
import { ProcessingStatusComponent, ProcessStep } from './components/processing-status/processing-status.component';
import { FilePreviewComponent } from './components/file-preview/file-preview.component';
import { formatDurationText } from '../../shared/utils/format-duration';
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
  imports: [FormsModule, RouterLink, ButtonComponent, DragDropZoneComponent, ProcessingStatusComponent, FilePreviewComponent, IdCardSheetComponent, ScanEditorComponent],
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

  // ── UI-only helpers for the redesigned page (no effect on the upload itself) ──

  // Show / hide the PRO custom password (hidden by default, like any password box)
  showPassword = signal(false);

  // Top 3-step indicator: 1 Choose file → 2 Settings → 3 Share (success page)
  currentStep = computed(() => (this.ready() ? 2 : 1));
  readonly wizardSteps = ['Choose file', 'Settings', 'Share'];

  // FREE usage bar: how full today's quota is (0–100) and whether it is used up
  usagePct = computed(() => {
    const u = this.usage();
    if (!u || !u.daily_limit) return 0;
    return Math.min(100, Math.round((u.daily_used / u.daily_limit) * 100));
  });
  limitReached = computed(() => !this.isPro() && (this.usage()?.remaining ?? 1) <= 0);

  // "Deleted from our server after 10 min" line under the expiry chips
  expiryText = computed(() => formatDurationText(this.expiry() * 60));

  // ── Purpose stamp ("Only for SIM card · 28 Nov 2026" on every page) ──
  // Free for every plan: it protects the user's ID copy from being reused.
  purposeOn = purposeOn;
  purposeText = purposeText;
  readonly purposePresets = PURPOSE_PRESETS;
  readonly purposeMax = PURPOSE_MAX;
  purposeClean = computed(() => cleanPurpose(this.purposeText()));
  purposeError = computed(() => (this.purposeOn() ? purposeProblem(this.purposeText()) : ''));
  // The exact stamp text for the live preview, or null (off / empty / invalid)
  stampPreview = computed(() =>
    this.purposeOn() && this.purposeClean() && !this.purposeError() ? stampLabel(this.purposeClean()) : null);

  /** Chip label without the repeated "Only for ", e.g. "SIM card". */
  presetLabel(p: string): string {
    return p.replace(/^Only for /, '');
  }

  /** The on/off switch of the purpose stamp. */
  onPurposeToggle(e: Event): void {
    purposeOn.set((e.target as HTMLInputElement).checked);
  }

  // ── "Aadhaar on one page" (ID card front + back on one A4) ──
  layout = uploadLayout;
  backFile = backFile;
  isIdCard = computed(() => this.layout() === 'id-card');
  /** Something to upload: one document, or both sides of the card. */
  ready = computed(() => (this.isIdCard() ? !!this.file() && !!this.backFile() : !!this.file()));

  /** Document / ID card switch. Switching clears the chosen photos/file. */
  setLayout(next: UploadLayout): void {
    if (next === this.layout()) return;
    uploadLayout.set(next);
    selectedFile.set(null);
    backFile.set(null);
    frontTurn.set(0);
    backTurn.set(0);
    this.previewProblem.set(null);
    this.lastScan.set(null);
  }

  // ── Print note for the shop: copies + colour ──
  copies = printCopies;
  colour = printColour;
  readonly maxCopies = MAX_COPIES;
  printNoteLabel = computed(() => printNoteText({ copies: this.copies(), colour: this.colour() }));

  /** − / + on the copies stepper (stays within 1..10). */
  changeCopies(step: number): void {
    printCopies.set(Math.min(MAX_COPIES, Math.max(1, this.copies() + step)));
  }

  // ── Scanner (Document mode): camera photo / "Crop & enhance" ──
  /** The photo open in the scan editor, and the earlier choice when reopened. */
  scanning = signal<{ file: File; initial: ScanChoice | null } | null>(null);
  /** The ORIGINAL photo behind the current scan, so a re-adjust starts from it. */
  private lastScan = signal<{ original: File; choice: ScanChoice } | null>(null);
  isScanned = computed(() => !!this.lastScan());

  /** "Take photo" → straight into the scan editor. */
  onPhotoTaken(file: File): void {
    this.lastScan.set(null);
    this.scanning.set({ file, initial: null });
  }

  /** "Crop & enhance" / "Adjust scan" on the print preview. */
  openScan(): void {
    const last = this.lastScan();
    const f = this.file();
    if (last) this.scanning.set({ file: last.original, initial: last.choice });
    else if (f) this.scanning.set({ file: f, initial: null });
  }

  /** The editor made the scan: it becomes the file to share. */
  onScanDone(result: { file: File; choice: ScanChoice }): void {
    const s = this.scanning();
    if (!s) return;
    selectedFile.set(result.file);
    this.previewProblem.set(null);
    this.lastScan.set({ original: s.file, choice: result.choice });
    this.scanning.set(null);
  }

  // A problem the print preview found that would make the upload fail anyway
  // (PDF with its own password, over 50 pages, damaged file). "Protect &
  // Share" stays disabled while it is set. Filled by <app-file-preview>.
  previewProblem = signal<string | null>(null);

  // While the server works (stage PROTECTING) we cannot see its exact step, so
  // a gentle timer lights up the next server step in the order the server
  // really runs them (convert → encrypt → create link). It only ever marks
  // them as "working" — never "done": a tick appears on a server step only
  // when the server answers (DONE). We never claim encryption has finished
  // before it actually has.
  private serverTick = signal(0);
  private tickWhileProtecting = effect((onCleanup) => {
    if (this.stage() !== 'PROTECTING') { this.serverTick.set(0); return; }
    const id = setInterval(() => this.serverTick.update(n => n + 1), 1100);
    onCleanup(() => clearInterval(id));
  });

  // Steps shown while uploading, each marked done / active / pending from stage()
  processSteps = computed((): ProcessStep[] => {
    const steps = [
      { key: 'upload', label: 'Uploading' },
      ...(this.isIdCard()
        ? [{ key: 'convert', label: 'Placing both sides on one page' }]
        : this.isImage() ? [{ key: 'convert', label: 'Converting to PDF' }] : []),
      { key: 'encrypt', label: 'Encrypting with AES-256' },
      { key: 'link', label: 'Creating your secure link' },
    ];
    const last = steps.length - 1;
    let active = 0;
    switch (this.stage()) {
      case 'UPLOADING': active = 0; break;
      case 'CONVERTING': active = 1; break;
      case 'PROTECTING': active = Math.min(1 + this.serverTick(), last); break;
      case 'DONE': active = steps.length; break;
    }
    const serverWorking = this.stage() === 'PROTECTING';
    return steps.map((s, i) => {
      let state: ProcessStep['state'];
      if (serverWorking && i > 0) {
        // upload is done; server steps up to the timer's position are "working"
        state = i <= active ? 'active' : 'pending';
      } else {
        state = i < active ? 'done' : i === active ? 'active' : 'pending';
      }
      return { ...s, state };
    });
  });

  // Big title above the shield while the upload runs
  processingTitle = computed(() => {
    switch (this.stage()) {
      case 'UPLOADING': return 'Uploading your file';
      case 'CONVERTING': return 'Turning your image into a PDF';
      case 'PROTECTING': return 'Locking your document';
      case 'DONE': return 'All set! Opening your link';
      default: return '';
    }
  });

  /** Eye button on the PRO password box. */
  togglePassword(): void {
    this.showPassword.update(v => !v);
  }

  ngOnInit(): void {
    resetUploadState();
    // Clear any usage left from an earlier visit (or another account), then
    // load fresh usage + DB plan for this user
    dailyUsage.set(null);
    this.shareService.getDailyUsage().catch(() => {});
    this.destroyRef.onDestroy(() => resetUploadState());
  }

  onFileSelected(file: File): void {
    this.lastScan.set(null);
    selectedFile.set(file);
  }

  removeFile(): void {
    selectedFile.set(null);
    this.previewProblem.set(null);
    this.lastScan.set(null);
  }

  onExpiryChange(value: number): void {
    expiryMinutes.set(value);
  }

  onUpload(): void {
    const f = this.file();
    if (this.isIdCard() && (!f || !this.backFile())) {
      showToast('Add a photo of the front and the back of the card', 'error');
      return;
    }
    if (!f) { showToast('Please select a file', 'error'); return; }

    const u = this.usage();
    if (u && u.remaining <= 0) {
      showToast('Daily share limit reached. Upgrade to Pro!', 'error');
      return;
    }

    if (this.passwordError()) { showToast(this.passwordError(), 'error'); return; }
    if (this.previewProblem()) { showToast(this.previewProblem()!, 'error'); return; }
    if (this.purposeOn() && !this.purposeClean()) {
      showToast('Pick or type a purpose, or turn the stamp off', 'error');
      return;
    }
    if (this.purposeError()) { showToast(`Purpose stamp: ${this.purposeError()}`, 'error'); return; }

    // FREE users never send a password; the server generates one
    const password = this.isPro() ? this.password().trim() : '';
    const purpose = this.purposeOn() ? this.purposeClean() : '';
    const back = this.backFile();
    const idCard = this.isIdCard() && back
      ? { back, frontTurn: frontTurn(), backTurn: backTurn() }
      : undefined;
    this.uploadService.uploadFile(f, password, this.expiry(), () => {
      this.shareService.getDailyUsage().catch(() => {});
    }, purpose, idCard, { copies: this.copies(), colour: this.colour() });
  }

  goToDashboard(): void {
    this.router.navigate(['/dashboard']);
  }

  // Not used by the page any more (the shared app header has Logout), kept so
  // nothing that may call it breaks.
  logout(): void {
    import('../../core/services/auth.service').then(m => {
      const authService = inject(m.AuthService);
      authService.logout();
    });
  }
}
