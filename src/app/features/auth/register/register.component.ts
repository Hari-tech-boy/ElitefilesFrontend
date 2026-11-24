import { Component, signal, inject, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { showToast } from '../../../shared/components/toast/toast.component';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [FormsModule, RouterLink, ButtonComponent],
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

  passwordStrength = computed(() => {
    const p = this.password();
    if (p.length === 0) return { level: 0, label: '', color: '' };
    if (p.length < 6) return { level: 1, label: 'Weak', color: '#A32D2D' };
    if (p.length < 10) return { level: 2, label: 'Fair', color: '#EF9F27' };
    return { level: 3, label: 'Strong', color: '#1D9E75' };
  });

  async onRegister(): Promise<void> {
    if (!this.name() || !this.email() || !this.password()) {
      this.errorMessage.set('Please fill in all required fields');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      await this.authService.register({
        name: this.name(),
        email: this.email(),
        mobile: this.mobile(),
        password: this.password(),
      });
      showToast('Account created! Please sign in.', 'success');
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message || 'Registration failed';
      this.errorMessage.set(msg);
    } finally {
      this.loading.set(false);
    }
  }
}
