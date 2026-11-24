// ============================================================================
// EliteFiles | Login Component — Standalone
// ============================================================================
import { Component, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { showToast } from '../../../shared/components/toast/toast.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, RouterLink, ButtonComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private authService = inject(AuthService);

  email = signal('');
  password = signal('');
  loading = signal(false);
  errorMessage = signal('');

  async onLogin(): Promise<void> {
    if (!this.email() || !this.password()) {
      this.errorMessage.set('Please fill in all fields');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      await this.authService.login({ email: this.email(), password: this.password() });
      showToast('Welcome back!', 'success');
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message || 'Login failed';
      this.errorMessage.set(msg);
    } finally {
      this.loading.set(false);
    }
  }
}
