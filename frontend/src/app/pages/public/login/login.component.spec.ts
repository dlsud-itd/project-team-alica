import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { Login } from './login.component';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let authService: AuthService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create the login component', () => {
    expect(component).toBeTruthy();
  });

  it('should have invalid form initially', () => {
    expect(component.loginForm.valid).toBe(false);
  });

  it('should toggle password visibility', () => {
    expect(component.showPassword).toBe(false);
    component.togglePasswordVisibility();
    expect(component.showPassword).toBe(true);
    component.togglePasswordVisibility();
    expect(component.showPassword).toBe(false);
  });

  it('should display error when submitting invalid credentials', () => {
    vi.spyOn(authService, 'login').mockReturnValue(
      throwError(() => ({
        error: { message: 'Invalid email or password' },
      })),
    );

    component.loginForm.patchValue({
      email: 'organizer@example.com',
      password: 'WrongPassword999!',
    });

    component.onSubmit();
    expect(component.errorMessage).toBe('Invalid email or password');
    expect(component.loginForm.controls.password.value).toBe('');
  });

  it('should show clear backend connection message when status is 0 or Failed to fetch', () => {
    vi.spyOn(authService, 'login').mockReturnValue(
      throwError(() => ({
        status: 0,
        error: { message: 'Failed to fetch' },
      })),
    );

    component.loginForm.patchValue({
      email: 'organizer@example.com',
      password: 'SecurePassword123!',
    });

    component.onSubmit();
    expect(component.errorMessage).toContain('Unable to connect to the backend server');
    expect(component.loginForm.controls.password.value).toBe('SecurePassword123!');
  });

  it('should succeed when submitting valid credentials', () => {
    vi.spyOn(authService, 'login').mockReturnValue(
      of({
        success: true,
        data: {
          user: {
            id: 'usr-organizer-campus',
            email: 'organizer@example.com',
            fullName: 'Campus Organizer',
            role: 'ORGANIZER',
          },
          token: 'jwt-token-xyz',
        },
      }),
    );

    component.loginForm.patchValue({
      email: 'organizer@example.com',
      password: 'SecurePassword123!',
    });

    component.onSubmit();
    expect(component.successMessage).toContain('Authentication successful');
    expect(router.navigate).toHaveBeenCalled();
  });

  it('should accept any valid role credentials in the single unified login', () => {
    vi.spyOn(authService, 'login').mockReturnValue(
      of({
        success: true,
        data: {
          user: {
            id: 'usr-staff-station',
            email: 'staff@checkpoint.ph',
            fullName: 'Station Operator',
            role: 'STAFF',
          },
          token: 'jwt-token-staff',
        },
      }),
    );

    component.loginForm.patchValue({
      email: 'staff@checkpoint.ph',
      password: 'SecurePassword123!',
    });

    component.onSubmit();
    expect(component.successMessage).toContain('Authentication successful');
    expect(router.navigate).toHaveBeenCalled();
  });

  it('should send guests with a temporary password to the required reset page', () => {
    vi.spyOn(authService, 'login').mockReturnValue(
      of({
        success: true,
        data: {
          user: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            email: 'guest@example.org',
            fullName: 'Alex Guest',
            role: 'ATTENDEE',
            mustChangePassword: true,
          },
          token: 'jwt-guest',
        },
      }),
    );

    component.loginForm.patchValue({
      email: 'guest@example.org',
      password: 'Temporary123',
    });
    component.onSubmit();

    expect(router.navigate).toHaveBeenCalledWith(['/change-password']);
  });

  it('should prefill forgot password email and move to code entry step after requesting reset', () => {
    const forgotSpy = vi.spyOn(authService, 'forgotPassword').mockReturnValue(
      of({
        sent: true,
        resetToken: 'reset-jwt-token',
        expiresInMinutes: 15,
      }),
    );

    component.loginForm.patchValue({ email: '  Alex@Example.com ' });
    component.openForgotPasswordModal();

    expect(component.showForgotModal).toBe(true);
    expect(component.forgotStep).toBe('request');
    expect(component.forgotRequestForm.controls.email.value).toBe('Alex@Example.com');

    component.submitForgotPasswordRequest();

    expect(forgotSpy).toHaveBeenCalledWith('alex@example.com');
    expect(component.forgotStep).toBe('reset');
    expect(component.forgotResetToken).toBe('reset-jwt-token');
    expect(component.forgotInfo).toContain('alex@example.com');
  });

  it('should reject mismatched confirmation password before calling resetPassword', () => {
    const resetSpy = vi.spyOn(authService, 'resetPassword');
    component.openForgotPasswordModal();
    component.forgotRequestForm.patchValue({ email: 'alex@example.com' });
    component.forgotStep = 'reset';
    component.forgotResetToken = 'reset-jwt-token';
    component.forgotResetForm.patchValue({
      code: '123456',
      newPassword: 'NewPassword123!',
      confirmPassword: 'DifferentPassword123!',
    });

    component.submitResetPassword();

    expect(resetSpy).not.toHaveBeenCalled();
    expect(component.forgotError).toBe(
      'New password and confirmation do not match.',
    );
  });

  it('should reset password with valid verification code and close modal', () => {
    const resetSpy = vi
      .spyOn(authService, 'resetPassword')
      .mockReturnValue(of('Password reset successfully.'));

    component.openForgotPasswordModal();
    component.forgotRequestForm.patchValue({ email: 'alex@example.com' });
    component.forgotStep = 'reset';
    component.forgotResetToken = 'reset-jwt-token';
    component.forgotResetForm.patchValue({
      code: '123456',
      newPassword: 'NewPassword123!',
      confirmPassword: 'NewPassword123!',
    });

    component.submitResetPassword();

    expect(resetSpy).toHaveBeenCalledWith({
      email: 'alex@example.com',
      code: '123456',
      resetToken: 'reset-jwt-token',
      newPassword: 'NewPassword123!',
    });
    expect(component.showForgotModal).toBe(false);
    expect(component.successMessage).toContain('Password reset successfully');
    expect(component.loginForm.controls.email.value).toBe('alex@example.com');
  });

  it('should display backend error when reset code fails', () => {
    vi.spyOn(authService, 'resetPassword').mockReturnValue(
      throwError(() => ({
        error: { message: 'Invalid or expired reset code' },
      })),
    );

    component.openForgotPasswordModal();
    component.forgotRequestForm.patchValue({ email: 'alex@example.com' });
    component.forgotStep = 'reset';
    component.forgotResetToken = 'reset-jwt-token';
    component.forgotResetForm.patchValue({
      code: '654321',
      newPassword: 'NewPassword123!',
      confirmPassword: 'NewPassword123!',
    });

    component.submitResetPassword();

    expect(component.showForgotModal).toBe(true);
    expect(component.forgotError).toBe('Invalid or expired reset code');
  });

  it('should pass rememberMe flag to setSession on login', () => {
    vi.spyOn(authService, 'login').mockReturnValue(
      of({
        success: true,
        data: {
          user: {
            id: 'usr-1',
            email: 'staff@checkpoint.ph',
            fullName: 'Station Operator',
            role: 'STAFF',
          },
          token: 'jwt-token-staff',
        },
      }),
    );
    const setSessionSpy = vi.spyOn(authService, 'setSession');

    component.loginForm.patchValue({
      email: 'staff@checkpoint.ph',
      password: 'SecurePassword123!',
      rememberMe: true,
    });
    component.onSubmit();

    expect(setSessionSpy).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'usr-1' }),
      'jwt-token-staff',
      true,
    );
  });

  it('updates DOM from Sending... to reset step when forgotPassword completes asynchronously', async () => {
    const response$ = new Subject<{
      sent: boolean;
      resetToken: string;
      expiresInMinutes: number;
    }>();
    vi.spyOn(authService, 'forgotPassword').mockReturnValue(response$.asObservable());

    const forgotButton = fixture.nativeElement.querySelector(
      '.link-forgot',
    ) as HTMLButtonElement;
    forgotButton.click();
    await fixture.whenStable();

    component.forgotRequestForm.patchValue({ email: 'alex@example.com' });
    const submitButton = fixture.nativeElement.querySelector(
      '.btn-forgot-primary',
    ) as HTMLButtonElement;
    submitButton.click();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Sending...');

    await new Promise((resolve) => setTimeout(resolve, 0));
    response$.next({
      sent: true,
      resetToken: 'async-reset-token',
      expiresInMinutes: 15,
    });
    response$.complete();
    await fixture.whenStable();

    expect(component.isForgotSubmitting).toBe(false);
    expect(component.forgotStep).toBe('reset');
    expect(fixture.nativeElement.textContent).not.toContain('Sending...');
    expect(fixture.nativeElement.textContent).toContain('Enter verification code');
  });
});
