// ============================================================================
// EliteFiles | Register Component — Standalone
// ============================================================================
// Full-screen sign-up page (no app header). Same brand panel as Login.
// The live checklist mirrors the backend password rules in
// backend/src/modules/auth/validators/auth.validators.ts
// (8+ characters, 1 uppercase letter, 1 number), so people see what is
// missing before the server says no.
// ============================================================================
import { Component, signal, inject, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { RegisterDto } from '../../../core/models/user.model';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { showToast } from '../../../shared/components/toast/toast.component';
import { AuthBrandComponent } from '../login/auth-brand.component';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [FormsModule, RouterLink, ButtonComponent, AuthBrandComponent],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent {
  private authService = inject(AuthService);

  name = signal('');
  email = signal('');
  mobile = signal('');
  password = signal('');
  loading = signal(false);
  errorMessage = signal('');

  // UI only: password shown as text? / has the mobile field been left once?
  showPassword = signal(false);
  mobileTouched = signal(false);

  // The three backend password rules, each with a live tick.
  passwordRules = computed(() => {
    const p = this.password();
    return [
      { label: '8 or more characters', ok: p.length >= 8 },
      { label: '1 capital letter (A–Z)', ok: /[A-Z]/.test(p) },
      { label: '1 number (0–9)', ok: /[0-9]/.test(p) },
    ];
  });

  // True when every rule above is met.
  passwordValid = computed(() => this.passwordRules().every((r) => r.ok));

  // Small meter above the checklist: level = how many rules are met (0–3).
  passwordStrength = computed(() => {
    const p = this.password();
    if (p.length === 0) return { level: 0, label: '', color: '' };
    const met = this.passwordRules().filter((r) => r.ok).length;
    if (met <= 1) return { level: 1, label: 'Weak', color: 'var(--color-danger-bright)' };
    if (met === 2) return { level: 2, label: 'Almost there', color: 'var(--color-warning)' };
    return { level: 3, label: 'Strong', color: 'var(--color-success-bright)' };
  });

  // Mobile as plain 10 digits: drops spaces, dashes, "+91" or a leading 0,
  // so "+91 98765 43210" and "098765 43210" both become "9876543210".
  mobileDigits = computed(() => {
    let d = this.mobile().replace(/\D/g, '');
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    return d;
  });

  // Mobile is optional. If typed, it must be a valid Indian number
  // (same rule as the backend: starts with 6–9, 10 digits).
  mobileError = computed(() => {
    const d = this.mobileDigits();
    if (!d) return '';
    return /^[6-9]\d{9}$/.test(d) ? '' : 'Enter a 10-digit Indian mobile number';
  });

  // Flip the password field between hidden dots and visible text.
  togglePassword(): void {
    this.showPassword.update((v) => !v);
  }

  // Check the form, then create the account. AuthService sends the user
  // to /login on success. Server errors appear in the red banner.
  async onRegister(): Promise<void> {
    if (!this.name() || !this.email() || !this.password()) {
      this.errorMessage.set('Please fill in all required fields');
      return;
    }
    if (!this.passwordValid()) {
      this.errorMessage.set('Your password needs 8+ characters, 1 capital letter and 1 number.');
      return;
    }
    if (this.mobileError()) {
      this.mobileTouched.set(true);
      this.errorMessage.set(this.mobileError());
      return;
    }
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      // Mobile is left out when empty: the backend accepts a missing mobile
      // but rejects an empty string.
      const dto = {
        name: this.name(),
        email: this.email(),
        password: this.password(),
        ...(this.mobileDigits() ? { mobile: this.mobileDigits() } : {}),
      } satisfies RegisterDto;
      await this.authService.register(dto);
      showToast('Account created! Please sign in.', 'success');
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message || 'Registration failed';
      this.errorMessage.set(msg);
    } finally {
      this.loading.set(false);
    }
  }
}
