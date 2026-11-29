import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectorRef,
  inject,
  viewChild,
  ElementRef,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { of, from, timer } from 'rxjs';
import { switchMap, catchError, map } from 'rxjs/operators';
import { UserProfileService } from './user_profile.service';
import { AuthService } from '../core/auth/auth.service';
import { TicketQrService } from '../core/tickets/ticket-qr.service';
import { FaceIdService } from '../core/face-id/face-id.service';
import { FaceIdStatus } from '../core/face-id/face-id.model';
import { CertificateService } from '../core/certificates/certificate.service';
import { IssuedCertificateSummary } from '../core/certificates/certificate.models';
import { formatRsvpAnswerValue } from '../core/models/rsvp-form.models';
import {
  UserProfile,
  UserRole,
  ProfileStatus,
} from './user_profile.model';

type SaveFilePickerWindow = Window & {
  showSaveFilePicker?: (options: unknown) => Promise<{
    createWritable: () => Promise<{
      write: (data: unknown) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
};

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './user_profile.component.html',
  styleUrl: './user_profile.component.scss',
})
export class UserProfileComponent implements OnInit, OnDestroy {
  userProfile: UserProfile | null = null;
  qrDataUrl = '';
  /** True on /profile/:ticketCode; the QR pass is only shown for a specific ticket. */
  isTicketView = false;
  isLoading = true;
  errorMessage = '';
  isCodeCopied = false;
  isLinkCopied = false;
  isEditing = false;
  editFirstName = '';
  editLastName = '';

  // Change Password state
  isChangePasswordOpen = false;
  currentPassword = '';
  newPassword = '';
  confirmPassword = '';
  passwordError = '';
  passwordSuccess = '';
  isChangingPassword = false;

  // Profile photo popup state
  isAvatarModalOpen = false;
  /** New photo chosen in the popup but not saved yet. */
  avatarPreviewUrl: string | null = null;
  isSavingAvatar = false;
  avatarError = '';

  // Face ID Biometric registration state
  readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  readonly status = signal<FaceIdStatus>('idle');
  readonly faceRegistered = signal<boolean>(false);
  readonly faceErrorMessage = signal<string>('');

  // Certificates
  readonly certificates = signal<IssuedCertificateSummary[]>([]);
  readonly certificatesLoading = signal(true);
  readonly certificatesError = signal('');
  readonly activeCertificate = signal<IssuedCertificateSummary | null>(null);
  readonly certDownloading = signal(false);
  readonly certLinkCopied = signal(false);
  readonly certActionError = signal('');
  private readonly certificateService = inject(CertificateService);

  readonly userRole = UserRole;
  readonly profileStatus = ProfileStatus;
  private readonly auth = inject(AuthService, { optional: true });
  private readonly ticketQr = inject(TicketQrService);
  private readonly faceIdService = inject(FaceIdService, { optional: true });

  constructor(
    private readonly userProfileService: UserProfileService,
    private readonly activatedRoute: ActivatedRoute,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadUserProfile();
    this.checkFaceIdStatus();
    this.loadCertificates();
  }

  ngOnDestroy(): void {
    if (this.faceIdService) {
      this.faceIdService.stopCamera(this.video()?.nativeElement);
    }
  }

  /**
   * Checks whether Face ID is registered for the logged in user.
   * If not registered and not dismissed this session, automatically prompts the user.
   */
  checkFaceIdStatus(): void {
    if (!this.faceIdService) {
      return;
    }

    this.faceIdService.getFaceStatus().subscribe({
      next: (res) => {
        this.faceRegistered.set(res.registered);
        if (!res.registered && !this.faceIdService?.isDismissedThisSession()) {
          this.status.set('prompting');
          this.cdr.markForCheck();
        }
      },
      error: () => {
        this.faceRegistered.set(false);
      },
    });
  }

  /** Opens the registration prompt modal. */
  promptFaceRegistration(): void {
    this.status.set('prompting');
    this.faceErrorMessage.set('');
    this.cdr.markForCheck();
  }

  /** Dismisses Face ID prompt for the rest of this session. */
  dismissFacePrompt(): void {
    if (this.faceIdService) {
      this.faceIdService.dismissThisSession();
    }
    this.status.set('idle');
    this.cdr.markForCheck();
  }

  /** Initiates camera feed and transitions to capturing view. */
  async startFaceRegistration(): Promise<void> {
    if (!this.faceIdService) {
      return;
    }

    this.faceErrorMessage.set('');
    this.status.set('loading');
    this.cdr.markForCheck();

    try {
      this.status.set('capturing');
      this.cdr.detectChanges();

      const videoEl = this.video()?.nativeElement;
      if (!videoEl) {
        throw new Error('Video preview element is not ready. Please try again.');
      }

      await this.faceIdService.startCamera(videoEl);
      this.cdr.markForCheck();
    } catch (err: unknown) {
      this.status.set('error');
      this.faceErrorMessage.set(
        err instanceof Error ? err.message : 'Failed to initialize camera.',
      );
      this.cdr.markForCheck();
    }
  }

  /**
   * Captures the face from live video, generates 128-number descriptor,
   * stops camera tracks, and persists the descriptor to the backend.
   */
  async captureAndRegisterFace(): Promise<void> {
    if (!this.faceIdService) {
      return;
    }

    const videoEl = this.video()?.nativeElement;
    if (!videoEl) {
      this.status.set('error');
      this.faceErrorMessage.set('Camera stream is unavailable.');
      this.cdr.markForCheck();
      return;
    }

    this.status.set('loading');
    this.cdr.markForCheck();

    try {
      const descriptor = await this.faceIdService.detectFaceDescriptor(videoEl);
      this.faceIdService.stopCamera(videoEl);

      this.faceIdService.registerFace(descriptor).subscribe({
        next: () => {
          this.faceRegistered.set(true);
          this.status.set('success');
          this.faceIdService?.clearSessionDismissal();
          this.cdr.markForCheck();
        },
        error: (err: HttpErrorResponse) => {
          const msg = err.error?.message || 'Server failed to save Face ID.';
          this.status.set('error');
          this.faceErrorMessage.set(Array.isArray(msg) ? msg.join(', ') : msg);
          this.cdr.markForCheck();
        },
      });
    } catch (err: unknown) {
      this.faceIdService.stopCamera(videoEl);
      this.status.set('error');
      this.faceErrorMessage.set(
        err instanceof Error
          ? err.message
          : 'Could not detect face. Please try again.',
      );
      this.cdr.markForCheck();
    }
  }

  /** Cancels face registration and stops camera stream. */
  cancelFaceRegistration(): void {
    if (this.faceIdService) {
      this.faceIdService.stopCamera(this.video()?.nativeElement);
    }
    this.status.set('idle');
    this.faceErrorMessage.set('');
    this.cdr.markForCheck();
  }

  /** Closes any open Face ID modal dialog. */
  closeFaceModal(): void {
    this.cancelFaceRegistration();
  }

  /** Removes stored Face ID registration for the logged-in user. */
  removeFaceId(): void {
    if (!this.faceIdService) {
      return;
    }

    this.faceIdService.removeFace().subscribe({
      next: () => {
        this.faceRegistered.set(false);
        this.faceIdService?.clearSessionDismissal();
        this.cdr.markForCheck();
      },
      error: (err: HttpErrorResponse) => {
        const msg = err.error?.message || 'Failed to remove Face ID.';
        alert(Array.isArray(msg) ? msg.join(', ') : msg);
      },
    });
  }

  loadUserProfile(): void {
    this.isLoading = true;
    this.errorMessage = '';
    this.cdr.markForCheck();

    this.activatedRoute.paramMap
      .pipe(
        map((params) => params.get('ticketCode') || undefined),
        switchMap((ticketCode) => {
          this.isTicketView = !!ticketCode;
          this.qrDataUrl = '';
          return this.userProfileService.getProfile(ticketCode);
        }),
        switchMap((profile: UserProfile) => {
          this.userProfile = profile;
          return this.isTicketView ? this.ticketQr.render(profile) : of('');
        }),
        catchError((error: unknown) => {
          const response = error instanceof HttpErrorResponse ? error : null;
          this.errorMessage = this.describeLoadError(response);
          this.isLoading = false;
          this.cdr.markForCheck();
          return of('');
        })
      )
      .subscribe({
        next: (qrCodeUrl: string) => {
          if (qrCodeUrl) {
            this.qrDataUrl = qrCodeUrl;
          }
          this.isLoading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.isLoading = false;
          this.cdr.markForCheck();
        },
      });
  }

  loadCertificates(): void {
    this.certificatesLoading.set(true);
    this.certificatesError.set('');
    this.certificateService.getMyCertificates().subscribe({
      next: (list) => {
        this.certificates.set(list);
        this.certificatesLoading.set(false);
        this.scrollToCertificatesIfRequested();
      },
      error: () => {
        this.certificatesError.set('Could not load your certificates.');
        this.certificatesLoading.set(false);
      },
    });
  }

  private scrollToCertificatesIfRequested(): void {
    if (this.activatedRoute.snapshot.fragment === 'certificates') {
      setTimeout(
        () =>
          document
            .getElementById('certificates')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        400,
      );
    }
  }

  openCertificate(cert: IssuedCertificateSummary): void {
    this.certActionError.set('');
    this.certLinkCopied.set(false);
    this.activeCertificate.set(cert);
  }

  closeCertificate(): void {
    this.activeCertificate.set(null);
  }

  downloadCertificate(cert: IssuedCertificateSummary): void {
    if (this.certDownloading()) return;
    this.certDownloading.set(true);
    this.certActionError.set('');
    this.certificateService.downloadCertificatePdf(cert.id, true).subscribe({
      next: (blob) => {
        this.fallbackAnchorDownload(blob, `certificate-${cert.certificateCode}.pdf`);
        this.certDownloading.set(false);
      },
      error: () => {
        this.certDownloading.set(false);
        this.certActionError.set('Could not download the certificate. Please try again.');
      },
    });
  }

  copyCertificateLink(cert: IssuedCertificateSummary): void {
    if (!navigator?.clipboard?.writeText) return;
    navigator.clipboard
      .writeText(cert.verificationUrl)
      .then(() => {
        this.certLinkCopied.set(true);
        setTimeout(() => this.certLinkCopied.set(false), 2000);
      })
      .catch(() => undefined);
  }

  getAvatarInitials(): string {
    if (!this.userProfile?.fullName) {
      return 'CP';
    }

    const nameParts = this.userProfile.fullName.trim().split(' ');
    if (nameParts.length === 1) {
      return nameParts[0].substring(0, 2).toUpperCase();
    }

    const first = nameParts[0].charAt(0);
    const last = nameParts[nameParts.length - 1].charAt(0);
    return `${first}${last}`.toUpperCase();
  }

  shouldShowRoleBadge(): boolean {
    return !!this.userProfile && this.userProfile.role !== UserRole.ATTENDEE;
  }

  getRsvpResponseEntries(): { label: string; value: string }[] {
    const responses = this.userProfile?.rsvpResponses;
    if (!responses) return [];
    return Object.values(responses).map((entry) => ({
      label: entry.label,
      value: formatRsvpAnswerValue(entry),
    }));
  }

  copyTicketCode(): void {
    if (!this.userProfile?.ticketCode) {
      return;
    }

    if (navigator?.clipboard?.writeText) {
      this.isCodeCopied = true;
      this.cdr.markForCheck();

      from(navigator.clipboard.writeText(this.userProfile.ticketCode))
        .pipe(
          switchMap(() => timer(2000)),
          catchError(() => of(null))
        )
        .subscribe({
          next: () => {
            this.isCodeCopied = false;
            this.cdr.markForCheck();
          },
        });
    }
  }

  downloadQrCode(): void {
    if (!this.userProfile?.ticketCode || !this.qrDataUrl) {
      return;
    }

    const blob = this.convertDataUrlToBlob(this.qrDataUrl);
    const filename = `${this.userProfile.ticketCode}-checkpoint-qr.png`;
    const win = window as SaveFilePickerWindow;

    if (blob && typeof win.showSaveFilePicker === 'function') {
      from(
        win.showSaveFilePicker({
          suggestedName: filename,
          types: [
            {
              description: 'PNG Image',
              accept: { 'image/png': ['.png'] },
            },
          ],
        })
      )
        .pipe(
          switchMap((handle) => from(handle.createWritable())),
          switchMap((writable) =>
            from(writable.write(blob)).pipe(
              switchMap(() => from(writable.close()))
            )
          ),
          catchError((err: unknown) => {
            if ((err as Error)?.name !== 'AbortError') {
              this.fallbackAnchorDownload(blob, filename);
            }
            return of(null);
          })
        )
        .subscribe();
      return;
    }

    this.fallbackAnchorDownload(blob || this.qrDataUrl, filename);
  }

  private convertDataUrlToBlob(dataUrl: string): Blob | null {
    try {
      const parts = dataUrl.split(';base64,');
      const contentType = parts[0].replace('data:', '') || 'image/png';
      const binaryString = atob(parts[1]);
      const bytes = new Uint8Array(binaryString.length);

      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      return new Blob([bytes], { type: contentType });
    } catch {
      return null;
    }
  }

  private fallbackAnchorDownload(
    target: Blob | string,
    filename: string
  ): void {
    const isBlob = target instanceof Blob;
    const downloadUrl = isBlob ? URL.createObjectURL(target) : target;
    const link = document.createElement('a');

    link.href = downloadUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    if (isBlob) {
      setTimeout(() => {
        URL.revokeObjectURL(downloadUrl);
      }, 1500);
    }
  }

    /** Only your own profile can change the photo, not someone else's ticket page. */
  get canEditAvatar(): boolean {
    const me = this.auth?.user();
    return (
      !!me &&
      !!this.userProfile &&
      me.email.toLowerCase() === this.userProfile.email.toLowerCase()
    );
  }

  openAvatarModal(): void {
    if (!this.canEditAvatar) {
      return;
    }
    this.avatarPreviewUrl = null;
    this.avatarError = '';
    this.isAvatarModalOpen = true;
  }

  closeAvatarModal(): void {
    if (this.isSavingAvatar) {
      return;
    }
    this.isAvatarModalOpen = false;
    this.avatarPreviewUrl = null;
    this.avatarError = '';
  }

  async onAvatarSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // so choosing the same file again still triggers a change
    if (!file) {
      return;
    }

    if (!file.type.startsWith('image/')) {
      this.avatarError = 'Please choose an image file.';
      this.cdr.markForCheck();
      return;
    }

    try {
      this.avatarPreviewUrl = await this.resizeImage(file, 256);
      this.avatarError = '';
    } catch {
      this.avatarError = 'Could not read that image. Please try another one.';
    }
    this.cdr.markForCheck();
  }

  saveAvatar(): void {
    if (!this.avatarPreviewUrl || this.isSavingAvatar) {
      return;
    }
    this.applyAvatar(this.avatarPreviewUrl);
  }

  removeAvatar(): void {
    if (this.isSavingAvatar) {
      return;
    }
    this.applyAvatar(null);
  }

  private applyAvatar(avatarUrl: string | null): void {
    this.isSavingAvatar = true;
    this.avatarError = '';
    this.cdr.markForCheck();

    this.userProfileService.saveAvatar(avatarUrl).subscribe({
      next: (savedUrl) => {
        if (this.userProfile) {
          this.userProfile.avatarUrl = savedUrl ?? undefined;
        }
        this.isSavingAvatar = false;
        this.isAvatarModalOpen = false;
        this.avatarPreviewUrl = null;
        this.cdr.markForCheck();
      },
      error: (error: HttpErrorResponse) => {
        this.isSavingAvatar = false;
        const message = error.error?.message;
        this.avatarError = Array.isArray(message)
          ? message.join(', ')
          : message ?? 'Could not save your photo. Please try again.';
        this.cdr.markForCheck();
      },
    });
  }

  /** Crops to a centered square and scales down, so the saved photo stays small. */
  private resizeImage(file: File, size: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const image = new Image();

      image.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const side = Math.min(image.width, image.height);
        const sourceX = (image.width - side) / 2;
        const sourceY = (image.height - side) / 2;

        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('Canvas is not supported'));
          return;
        }

        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, size, size);
        context.drawImage(image, sourceX, sourceY, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };

      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Invalid image'));
      };

      image.src = objectUrl;
    });
  }   

  copyProfileLink(): void {
    if (typeof window === 'undefined' || !navigator?.clipboard?.writeText) {
      return;
    }

    const url = window.location.href;
    this.isLinkCopied = true;
    this.cdr.markForCheck();

    from(navigator.clipboard.writeText(url))
      .pipe(
        switchMap(() => timer(2500)),
        catchError(() => of(null))
      )
      .subscribe({
        next: () => {
          this.isLinkCopied = false;
          this.cdr.markForCheck();
        },
      });
  }

  toggleEdit(): void {
    this.isEditing = !this.isEditing;
    if (this.isEditing && this.userProfile) {
      if (this.userProfile.firstName && this.userProfile.lastName) {
        this.editFirstName = this.userProfile.firstName;
        this.editLastName = this.userProfile.lastName;
      } else {
        const parts = this.userProfile.fullName.trim().split(' ');
        this.editFirstName = parts[0] || '';
        this.editLastName = parts.slice(1).join(' ') || '';
      }
    }
    this.cdr.markForCheck();
  }

  saveProfileChanges(): void {
    if (!this.userProfile) {
      return;
    }

    this.userProfile.firstName = this.editFirstName.trim();
    this.userProfile.lastName = this.editLastName.trim();
    this.userProfile.fullName =
      `${this.userProfile.firstName} ${this.userProfile.lastName}`.trim();

    // The QR encodes the ticket's payload, not the name, so it doesn't need re-rendering.
    this.userProfileService.saveProfile(this.userProfile).subscribe({
      next: () => {
        this.isEditing = false;
        this.cdr.markForCheck();
      },
    });
  }

  // Password Management
  openChangePassword(): void {
    this.isChangePasswordOpen = true;
    this.currentPassword = '';
    this.newPassword = '';
    this.confirmPassword = '';
    this.passwordError = '';
    this.passwordSuccess = '';
    this.cdr.markForCheck();
  }

  closeChangePassword(): void {
    this.isChangePasswordOpen = false;
    this.passwordError = '';
    this.passwordSuccess = '';
    this.cdr.markForCheck();
  }

    submitChangePassword(): void {
    if (this.isChangingPassword) {
      return;
    }

    this.passwordError = '';
    this.passwordSuccess = '';

    if (!this.currentPassword || !this.newPassword || !this.confirmPassword) {
      this.passwordError = 'Please fill in all password fields.';
      this.cdr.markForCheck();
      return;
    }

    if (this.newPassword.length < 8) {
      this.passwordError = 'New password must be at least 8 characters long.';
      this.cdr.markForCheck();
      return;
    }

    if (this.currentPassword === this.newPassword) {
      this.passwordError = 'New password must be different from your current password.';
      this.cdr.markForCheck();
      return;
    }

    if (this.newPassword !== this.confirmPassword) {
      this.passwordError = 'New passwords do not match.';
      this.cdr.markForCheck();
      return;
    }

    if (!this.auth) {
      this.passwordError = 'Sign in before changing your password.';
      this.cdr.markForCheck();
      return;
    }

    this.isChangingPassword = true;
    this.cdr.markForCheck();

    this.auth.changePassword(this.currentPassword, this.newPassword).subscribe({
      next: () => {
        this.isChangingPassword = false;
        this.passwordSuccess = 'Password updated successfully!';
        this.currentPassword = '';
        this.newPassword = '';
        this.confirmPassword = '';
        this.cdr.markForCheck();
        from(timer(1500)).subscribe(() => this.closeChangePassword());
      },
      error: (error: HttpErrorResponse) => {
        this.isChangingPassword = false;
        const message = error.error?.message;
        this.passwordError = Array.isArray(message)
          ? message.join(', ')
          : message ?? 'Could not change your password. Please try again.';
        this.cdr.markForCheck();
      },
    });
  }

  // Session Sign Out
  signOut(): void {
    try {
      localStorage.removeItem('checkpoint_user');
      localStorage.removeItem('registered_attendee');
      localStorage.removeItem('checkpoint.session');
      sessionStorage.clear();
    } catch {
      // Storage unavailable fallback
    }

    if (this.auth) {
      this.auth.logout(null);
    }
    this.router.navigate(['/']);
  }

  getRoleBadgeClass(): string {
    if (!this.userProfile) {
      return 'badge-default';
    }

    switch (this.userProfile.role) {
      case UserRole.ORGANIZER:
        return 'badge-organizer';
      case UserRole.STAFF:
        return 'badge-staff';
      case UserRole.VIP:
        return 'badge-vip';
      case UserRole.SPEAKER:
        return 'badge-speaker';
      default:
        return 'badge-attendee';
    }
  }

  private describeLoadError(response: HttpErrorResponse | null): string {
    switch (response?.status) {
      case 401:
        return 'Sign in to load your profile.';
      case 403:
        return /change your password/i.test(String(response.error?.message ?? ''))
          ? 'Change your temporary password before opening your profile.'
          : 'You do not have access to this ticket.';
      case 404:
        return 'This ticket could not be found.';
      default:
        return 'Failed to load user profile and QR code.';
    }
  }
}
