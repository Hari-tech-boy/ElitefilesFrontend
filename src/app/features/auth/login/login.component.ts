// ============================================================================
// EliteFiles | Login Component — Standalone
// ============================================================================
// Full-screen sign-in page (no app header). Left/top: brand panel with the 3D
// shield (AuthBrandComponent). Right/bottom: the sign-in form card.
// AuthService.login() stores the access token in a Signal and navigates on.
// ============================================================================
import { Component, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { showToast } from '../../../shared/components/toast/toast.component';
import { AuthBrandComponent } from './auth-brand.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, RouterLink, ButtonComponent, AuthBrandComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private authService = inject(AuthService);

  email = signal('');
  password = signal('');
  loading = signal(false);
  errorMessage = signal('');

  // UI only: is the password shown as plain text? (eye button)
  showPassword = signal(false);

  // "Keep me signed in". Off by default: on a shared or shop computer the
  // sign-in must end when the browser is closed.
  remember = signal(false);

  // Flip the password field between hidden dots and visible text.
  togglePassword(): void {
    this.showPassword.update((v) => !v);
  }

  // Check both fields are filled, then ask the server to sign in.
  // Errors from the server are shown in the red banner (it shakes in).
  async onLogin(): Promise<void> {
    if (!this.email() || !this.password()) {
      this.errorMessage.set('Please fill in all fields');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      await this.authService.login({
        email: this.email(),
        password: this.password(),
        remember: this.remember(),
      });
      showToast('Welcome back!', 'success');
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message || 'Login failed';
      this.errorMessage.set(msg);
    } finally {
      this.loading.set(false);
    }
  }
}
