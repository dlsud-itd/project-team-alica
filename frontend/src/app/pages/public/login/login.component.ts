import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthUser, UserRole } from '../../../core/auth/auth.models';

@Component({
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  selector: 'app-login',
  styleUrl: './login.component.scss',
  templateUrl: './login.component.html',
})
export class Login implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);

  loginForm = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(6)],
    }),
    rememberMe: new FormControl(false, { nonNullable: true }),
  });

  showPassword = false;
  isLoading = false;
  errorMessage: string | null = null;
  successMessage: string | null = null;

  showForgotModal = false;
  forgotStep: 'request' | 'reset' = 'request';
  forgotResetToken = '';
  showForgotPassword = false;
  isForgotSubmitting = false;
  forgotError: string | null = null;
  forgotInfo: string | null = null;

  readonly forgotRequestForm = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
  });

  readonly forgotResetForm = new FormGroup({
    code: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^\d{6}$/)],
    }),
    newPassword: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8)],
    }),
    confirmPassword: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  ngOnInit(): void {
    const isRegistered = this.route.snapshot.queryParamMap.get('registered');
    if (isRegistered === 'true' || isRegistered === '') {
      this.successMessage = 'Account created successfully! Please sign in.';
    }
  }

  togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
  }

  fillDemo(role: 'attendee' | 'organizer' | 'staff' | 'admin'): void {
    const creds = {
      attendee: { email: 'amc.umandal@gmail.com', pass: 'SecurePassword123!' },
      organizer: { email: 'organizer@alica.ph', pass: 'SecurePassword123!' },
      staff: { email: 'staff@checkpoint.ph', pass: 'SecurePassword123!' },
      admin: { email: 'admin@dlsud.edu.ph', pass: 'SecurePassword123!' },
    }[role];

    this.loginForm.patchValue({
      email: creds.email,
      password: creds.pass,
    });
  }

  onSubmit(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.isLoading = true;
    this.errorMessage = null;
    this.successMessage = null;

    const { email, password, rememberMe } = this.loginForm.getRawValue();

    this.auth.login({ email, password }).subscribe({
      next: (res) => {
        const { user, token } = res.data;
        this.auth.setSession(user, token, rememberMe);

        if (user.mustChangePassword) {
          this.isLoading = false;
          this.router.navigate(['/change-password']);
          return;
        }

        this.successMessage = 'Authentication successful! Redirecting...';
        this.isLoading = false;
        this.router.navigate([this.auth.homeUrl()]);
      },
      error: (err) => {
        this.isLoading = false;
        const isNetworkFailure =
          err?.status === 0 || err?.error?.message === 'Failed to fetch';
        this.errorMessage = isNetworkFailure
          ? 'Unable to connect to the backend server. Make sure the backend is running on port 5000.'
          : (err?.error?.message ?? 'Invalid email or password');
        if (!isNetworkFailure) {
          this.loginForm.patchValue({ password: '' });
        }
      },
    });
  }

  signInWithGoogle(): void {
    console.log('Google Sign-In initiated');
  }

  openForgotPasswordModal(): void {
    const prefillEmail = String(this.loginForm.get('email')?.value ?? '').trim();
    this.showForgotModal = true;
    this.forgotStep = 'request';
    this.forgotResetToken = '';
    this.showForgotPassword = false;
    this.isForgotSubmitting = false;
    this.forgotError = null;
    this.forgotInfo = null;
    this.forgotRequestForm.reset({ email: prefillEmail });
    this.forgotResetForm.reset({
      code: '',
      newPassword: '',
      confirmPassword: '',
    });
  }

  closeForgotPasswordModal(): void {
    this.showForgotModal = false;
    this.isForgotSubmitting = false;
    this.forgotError = null;
    this.forgotInfo = null;
  }

  backToForgotRequestStep(): void {
    this.forgotStep = 'request';
    this.forgotError = null;
    this.forgotInfo = null;
  }

  submitForgotPasswordRequest(): void {
    if (this.isForgotSubmitting) {
      return;
    }

    if (this.forgotRequestForm.invalid) {
      this.forgotRequestForm.markAllAsTouched();
      this.forgotError = 'Please enter a valid email address.';
      return;
    }

    const email = this.forgotRequestForm.controls.email.value.trim().toLowerCase();
    this.isForgotSubmitting = true;
    this.forgotError = null;
    this.forgotInfo = null;

    this.auth.forgotPassword(email).subscribe({
      next: (result) => {
        this.isForgotSubmitting = false;
        this.forgotResetToken = result.resetToken;
        this.forgotStep = 'reset';
        this.forgotInfo = `If an account exists for ${email}, a 6-digit verification code has been sent. It expires in ${result.expiresInMinutes} minutes.`;
      },
      error: (err) => {
        this.isForgotSubmitting = false;
        this.forgotError =
          err?.error?.message ??
          'Unable to send password reset code. Please try again.';
      },
    });
  }

  submitResetPassword(): void {
    if (this.isForgotSubmitting) {
      return;
    }

    if (this.forgotResetForm.invalid) {
      this.forgotResetForm.markAllAsTouched();
      this.forgotError =
        'Enter the 6-digit verification code and a new password of at least 8 characters.';
      return;
    }

    const email = this.forgotRequestForm.controls.email.value.trim().toLowerCase();
    const { code, newPassword, confirmPassword } =
      this.forgotResetForm.getRawValue();

    if (newPassword !== confirmPassword) {
      this.forgotError = 'New password and confirmation do not match.';
      return;
    }

    this.isForgotSubmitting = true;
    this.forgotError = null;

    this.auth
      .resetPassword({
        email,
        code: code.trim(),
        resetToken: this.forgotResetToken,
        newPassword,
      })
      .subscribe({
        next: () => {
          this.isForgotSubmitting = false;
          this.showForgotModal = false;
          this.errorMessage = null;
          this.successMessage =
            'Password reset successfully. Sign in with your new password.';
          this.loginForm.patchValue({ email, password: '' });
        },
        error: (err) => {
          this.isForgotSubmitting = false;
          this.forgotError =
            err?.error?.message ??
            'Unable to reset password. Please check your code and try again.';
        },
      });
  }
}
