import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { UserProfileComponent } from './user_profile.component';
import { UserProfileService } from './user_profile.service';
import { AuthService } from '../core/auth/auth.service';
import { TicketQrService } from '../core/tickets/ticket-qr.service';
import { FaceIdService } from '../core/face-id/face-id.service';
import {
  UserProfile,
  UserRole,
  ProfileStatus,
} from './user_profile.model';

describe('UserProfileComponent', () => {
  let component: UserProfileComponent;
  let fixture: ComponentFixture<UserProfileComponent>;
  let mockUserProfileService: {
    getProfile: ReturnType<typeof vi.fn>;
    saveProfile: ReturnType<typeof vi.fn>;
    saveAvatar: ReturnType<typeof vi.fn>;
  };
  let mockTicketQr: { render: ReturnType<typeof vi.fn> };
  let routeParams: BehaviorSubject<ParamMap>;
  let mockRouter: {
    navigate: ReturnType<typeof vi.fn>;
  };
  let mockAuthService: {
    user: ReturnType<typeof vi.fn>;
    changePassword: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };
  let mockFaceIdService: {
    getFaceStatus: ReturnType<typeof vi.fn>;
    registerFace: ReturnType<typeof vi.fn>;
    removeFace: ReturnType<typeof vi.fn>;
    isDismissedThisSession: ReturnType<typeof vi.fn>;
    dismissThisSession: ReturnType<typeof vi.fn>;
    clearSessionDismissal: ReturnType<typeof vi.fn>;
    startCamera: ReturnType<typeof vi.fn>;
    stopCamera: ReturnType<typeof vi.fn>;
    detectFaceDescriptor: ReturnType<typeof vi.fn>;
  };

  const mockProfile: UserProfile = {
    id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    ticketCode: 'CHK-2026-9812A',
    fullName: 'Alen Mikel Umandal',
    firstName: 'Alen Mikel',
    lastName: 'Umandal',
    email: 'amc.umandal@gmail.com',
    phoneNumber: '+63 917 123 4567',
    role: UserRole.ATTENDEE,
    status: ProfileStatus.ACTIVE,
    issuedAt: '2026-10-23T10:00:00.000Z',
    qrPayload: 'CHK-2026-9812A',
  };

  beforeEach(async () => {
    mockUserProfileService = {
      getProfile: vi.fn().mockReturnValue(of(mockProfile)),
      saveProfile: vi.fn().mockReturnValue(of(mockProfile)),
      saveAvatar: vi.fn().mockReturnValue(of('data:image/jpeg;base64,savedAvatar')),
    };
    mockTicketQr = {
      render: vi.fn().mockReturnValue(of('data:image/png;base64,mockQrCode')),
    };
    routeParams = new BehaviorSubject(convertToParamMap({ ticketCode: 'CHK-2026-9812A' }));
    mockRouter = {
      navigate: vi.fn().mockReturnValue(Promise.resolve(true)),
    };
    mockAuthService = {
      user: vi.fn().mockReturnValue({
        id: 'user-1',
        email: mockProfile.email,
        fullName: mockProfile.fullName,
        role: 'ATTENDEE',
      }),
      changePassword: vi.fn().mockReturnValue(of({
        id: 'user-1',
        email: mockProfile.email,
        fullName: mockProfile.fullName,
        role: 'ATTENDEE',
        mustChangePassword: false,
      })),
      logout: vi.fn(),
    };
    mockFaceIdService = {
      getFaceStatus: vi.fn().mockReturnValue(of({ registered: false })),
      registerFace: vi.fn().mockReturnValue(of({
        success: true,
        message: 'Face ID registered successfully',
        registeredAt: new Date().toISOString(),
      })),
      removeFace: vi.fn().mockReturnValue(of({ success: true, message: 'Face ID removed successfully' })),
      isDismissedThisSession: vi.fn().mockReturnValue(false),
      dismissThisSession: vi.fn(),
      clearSessionDismissal: vi.fn(),
      startCamera: vi.fn().mockResolvedValue({} as MediaStream),
      stopCamera: vi.fn(),
      detectFaceDescriptor: vi.fn().mockResolvedValue(Array.from({ length: 128 }, () => 0.05)),
    };

    await TestBed.configureTestingModule({
      imports: [UserProfileComponent],
      providers: [
        {
          provide: UserProfileService,
          useValue: mockUserProfileService,
        },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: routeParams.asObservable(),
          },
        },
        {
          provide: Router,
          useValue: mockRouter,
        },
        { provide: AuthService, useValue: mockAuthService },
        { provide: TicketQrService, useValue: mockTicketQr },
        { provide: FaceIdService, useValue: mockFaceIdService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UserProfileComponent);
    component = fixture.componentInstance;
  });

  it('should create the user profile component', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('should load user profile and generate QR code on init', () => {
    fixture.detectChanges();

    expect(mockUserProfileService.getProfile).toHaveBeenCalledWith(
      'CHK-2026-9812A'
    );
    expect(mockTicketQr.render).toHaveBeenCalledWith(mockProfile);
    expect(component.userProfile).toEqual(mockProfile);
    expect(component.qrDataUrl).toBe('data:image/png;base64,mockQrCode');
    expect(component.isLoading).toBe(false);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('#ticket_qr_image')).not.toBeNull();
    expect(compiled.querySelector('#tickets_hint')).toBeNull();
    expect(compiled.textContent).not.toContain('UNIQUE ID');
  });

  it('should not render a QR on /profile without a ticket code and point to My Hub', () => {
    routeParams.next(convertToParamMap({}));
    fixture.detectChanges();

    expect(mockUserProfileService.getProfile).toHaveBeenCalledWith(undefined);
    expect(mockTicketQr.render).not.toHaveBeenCalled();
    expect(component.isTicketView).toBe(false);
    expect(component.qrDataUrl).toBe('');

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('#ticket_qr_image')).toBeNull();
    expect(compiled.querySelector('#download_qr_pass_btn')).toBeNull();
    expect(compiled.querySelector('#tickets_hint')).not.toBeNull();
    expect(compiled.querySelector('#go_to_hub_link')?.textContent).toContain('My Hub');
  });

  it('should NOT render ATTENDEE role badge for standard accounts', () => {
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(component.shouldShowRoleBadge()).toBe(false);
    expect(compiled.querySelector('#hero_role_badge')).toBeNull();
  });

  it('should render role badge for organizer or staff accounts', () => {
    mockUserProfileService.getProfile.mockReturnValue(
      of({
        ...mockProfile,
        role: UserRole.ORGANIZER,
      })
    );
    component.loadUserProfile();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(component.shouldShowRoleBadge()).toBe(true);
    const badge = compiled.querySelector('#hero_role_badge');
    expect(badge?.textContent?.trim()).toBe('ORGANIZER');
  });

  it('should render email in hero subtext and not render student/employee ID', () => {
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const subtext = compiled.querySelector('#user_subtext_info');
    expect(subtext?.textContent?.trim()).toBe('amc.umandal@gmail.com');
    expect(compiled.querySelector('#info_id_number')).toBeNull();
  });

  it('should split full name into first and last name when editing and recombine on save', () => {
    fixture.detectChanges();

    component.toggleEdit();
    expect(component.isEditing).toBe(true);
    expect(component.editFirstName).toBe('Alen Mikel');
    expect(component.editLastName).toBe('Umandal');

    component.editFirstName = 'Alexander';
    component.editLastName = 'Smith';
    component.saveProfileChanges();

    expect(component.userProfile?.fullName).toBe('Alexander Smith');
    expect(component.isEditing).toBe(false);
  });

  it('should trigger QR download when downloadQrCode is called', () => {
    fixture.detectChanges();
    const clickSpy = vi.fn();
    const origCreateElement = document.createElement.bind(document);

    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName === 'a') {
        el.click = clickSpy;
      }
      return el;
    });

    component.downloadQrCode();
    expect(clickSpy).toHaveBeenCalled();
  });

  it('should trigger showSaveFilePicker if available', () => {
    fixture.detectChanges();
    const createWritableSpy = vi.fn().mockReturnValue(
      Promise.resolve({
        write: vi.fn().mockReturnValue(Promise.resolve()),
        close: vi.fn().mockReturnValue(Promise.resolve()),
      })
    );
    const showSaveFilePickerSpy = vi.fn().mockReturnValue(
      Promise.resolve({
        createWritable: createWritableSpy,
      })
    );

    (window as unknown as { showSaveFilePicker: typeof showSaveFilePickerSpy }).showSaveFilePicker =
      showSaveFilePickerSpy;

    component.downloadQrCode();
    expect(showSaveFilePickerSpy).toHaveBeenCalled();

    delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  });

  it('should handle profile loading error gracefully', () => {
    mockUserProfileService.getProfile.mockReturnValue(
      throwError(() => new Error('Network error'))
    );

    component.loadUserProfile();
    fixture.detectChanges();

    expect(component.errorMessage).toBe(
      'Failed to load user profile and QR code.'
    );
    expect(component.isLoading).toBe(false);
  });

  describe('Change Password & Sign Out', () => {
    it('should open and close the change password dialog', () => {
      fixture.detectChanges();

      component.openChangePassword();
      expect(component.isChangePasswordOpen).toBe(true);
      expect(component.currentPassword).toBe('');
      expect(component.newPassword).toBe('');
      expect(component.confirmPassword).toBe('');

      component.closeChangePassword();
      expect(component.isChangePasswordOpen).toBe(false);
    });

    it('should validate empty fields when submitting change password', () => {
      fixture.detectChanges();
      component.openChangePassword();

      component.currentPassword = '';
      component.newPassword = '';
      component.confirmPassword = '';
      component.submitChangePassword();

      expect(component.passwordError).toBe('Please fill in all password fields.');
      expect(component.passwordSuccess).toBe('');
    });

    it('should validate minimum password length', () => {
      fixture.detectChanges();
      component.openChangePassword();

      component.currentPassword = 'oldpassword123';
      component.newPassword = 'abc';
      component.confirmPassword = 'abc';
      component.submitChangePassword();

      expect(component.passwordError).toBe('New password must be at least 8 characters long.');
    });

    it('should validate password mismatch', () => {
      fixture.detectChanges();
      component.openChangePassword();

      component.currentPassword = 'oldpassword123';
      component.newPassword = 'newpassword123';
      component.confirmPassword = 'differentpassword';
      component.submitChangePassword();

      expect(component.passwordError).toBe('New passwords do not match.');
    });

    it('should succeed when valid passwords are provided', () => {
      fixture.detectChanges();
      component.openChangePassword();

      component.currentPassword = 'oldpassword123';
      component.newPassword = 'newpassword123';
      component.confirmPassword = 'newpassword123';
      component.submitChangePassword();

      expect(mockAuthService.changePassword).toHaveBeenCalledWith(
        'oldpassword123',
        'newpassword123',
      );
      expect(component.passwordError).toBe('');
      expect(component.passwordSuccess).toBe('Password updated successfully!');
    });

    it('should reject a new password that matches the current one', () => {
      fixture.detectChanges();
      component.openChangePassword();

      component.currentPassword = 'samepassword123';
      component.newPassword = 'samepassword123';
      component.confirmPassword = 'samepassword123';
      component.submitChangePassword();

      expect(component.passwordError).toBe(
        'New password must be different from your current password.',
      );
      expect(mockAuthService.changePassword).not.toHaveBeenCalled();
    });

    it('should ignore a second submit while a request is in flight', () => {
      const pending = new Subject();
      mockAuthService.changePassword.mockReturnValueOnce(pending);
      fixture.detectChanges();
      component.openChangePassword();

      component.currentPassword = 'oldpassword123';
      component.newPassword = 'newpassword123';
      component.confirmPassword = 'newpassword123';
      component.submitChangePassword();
      component.submitChangePassword();

      expect(mockAuthService.changePassword).toHaveBeenCalledTimes(1);
      expect(component.isChangingPassword).toBe(true);
    });

    it('should re-enable the form after a failed request', () => {
      mockAuthService.changePassword.mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { message: 'Current password is incorrect' },
            }),
        ),
      );
      fixture.detectChanges();
      component.openChangePassword();

      component.currentPassword = 'wrongpassword';
      component.newPassword = 'newpassword123';
      component.confirmPassword = 'newpassword123';
      component.submitChangePassword();

      expect(component.passwordError).toBe('Current password is incorrect');
      expect(component.isChangingPassword).toBe(false);
    });

    it('should clear the authenticated session and navigate home on signOut', () => {
      component.signOut();

      expect(mockAuthService.logout).toHaveBeenCalledWith(null);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/']);
    });
  });

  describe('Face ID Registration Feature', () => {
    it('prompts user on init if Face ID is not registered and not dismissed', () => {
      mockFaceIdService.getFaceStatus.mockReturnValue(of({ registered: false }));
      mockFaceIdService.isDismissedThisSession.mockReturnValue(false);

      fixture.detectChanges();

      expect(component.faceRegistered()).toBe(false);
      expect(component.status()).toBe('prompting');
    });

    it('does not prompt if Face ID is already registered', () => {
      mockFaceIdService.getFaceStatus.mockReturnValue(of({ registered: true }));

      fixture.detectChanges();

      expect(component.faceRegistered()).toBe(true);
      expect(component.status()).toBe('idle');
    });

    it('does not prompt if user chose Not now during the current session', () => {
      mockFaceIdService.getFaceStatus.mockReturnValue(of({ registered: false }));
      mockFaceIdService.isDismissedThisSession.mockReturnValue(true);

      fixture.detectChanges();

      expect(component.faceRegistered()).toBe(false);
      expect(component.status()).toBe('idle');
    });

    it('dismisses prompt and persists session flag when Not now is clicked', () => {
      fixture.detectChanges();
      component.dismissFacePrompt();

      expect(mockFaceIdService.dismissThisSession).toHaveBeenCalled();
      expect(component.status()).toBe('idle');
    });

    it('starts camera stream and enters capturing state when Yes, register is selected', async () => {
      fixture.detectChanges();

      await component.startFaceRegistration();

      expect(component.status()).toBe('capturing');
      expect(mockFaceIdService.startCamera).toHaveBeenCalled();
    });

    it('captures face, sends 128-number descriptor to backend, and marks registered on success', async () => {
      fixture.detectChanges();
      await component.startFaceRegistration();

      await component.captureAndRegisterFace();

      expect(mockFaceIdService.detectFaceDescriptor).toHaveBeenCalled();
      expect(mockFaceIdService.stopCamera).toHaveBeenCalled();
      expect(mockFaceIdService.registerFace).toHaveBeenCalledWith(
        expect.any(Array),
      );
      expect(component.faceRegistered()).toBe(true);
      expect(component.status()).toBe('success');
    });

    it('handles face detection failure gracefully and enters error state with retry option', async () => {
      fixture.detectChanges();
      await component.startFaceRegistration();

      mockFaceIdService.detectFaceDescriptor.mockRejectedValue(
        new Error('No face detected. Please try again.'),
      );

      await component.captureAndRegisterFace();

      expect(component.status()).toBe('error');
      expect(component.faceErrorMessage()).toContain('No face detected');
      expect(mockFaceIdService.stopCamera).toHaveBeenCalled();
    });

    it('removes Face ID when removeFaceId is invoked', () => {
      fixture.detectChanges();
      component.faceRegistered.set(true);

      component.removeFaceId();

      expect(mockFaceIdService.removeFace).toHaveBeenCalled();
      expect(component.faceRegistered()).toBe(false);
    });

    it('stops camera on ngOnDestroy', () => {
      fixture.detectChanges();
      component.ngOnDestroy();

      expect(mockFaceIdService.stopCamera).toHaveBeenCalled();
    });
  });

  describe('Profile Photo Management', () => {
    it('saves a resized avatar preview via UserProfileService and updates userProfile', () => {
      fixture.detectChanges();
      component.openAvatarModal();
      expect(component.isAvatarModalOpen).toBe(true);

      component.avatarPreviewUrl = 'data:image/jpeg;base64,preview';
      component.saveAvatar();

      expect(mockUserProfileService.saveAvatar).toHaveBeenCalledWith(
        'data:image/jpeg;base64,preview',
      );
      expect(component.userProfile?.avatarUrl).toBe('data:image/jpeg;base64,savedAvatar');
      expect(component.isAvatarModalOpen).toBe(false);
    });

    it('removes the avatar when removeAvatar is called', () => {
      mockUserProfileService.saveAvatar.mockReturnValueOnce(of(null));
      fixture.detectChanges();
      component.openAvatarModal();
      component.removeAvatar();

      expect(mockUserProfileService.saveAvatar).toHaveBeenCalledWith(null);
      expect(component.userProfile?.avatarUrl).toBeUndefined();
      expect(component.isAvatarModalOpen).toBe(false);
    });
  });

  it('renders submitted RSVP responses when viewing a specific ticket', () => {
    mockUserProfileService.getProfile.mockReturnValue(
      of({
        ...mockProfile,
        affiliation: 'CSCS',
        rsvpResponses: {
          'fld-shirt': {
            fieldId: 'fld-shirt',
            label: 'T-Shirt Size',
            type: 'select',
            value: 'L',
          },
          'fld-tracks': {
            fieldId: 'fld-tracks',
            label: 'Tracks',
            type: 'multi_select',
            value: ['AI', 'Cloud'],
          },
        },
      }),
    );

    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const section = compiled.querySelector('#ticket_rsvp_responses');
    expect(section).toBeTruthy();
    expect(section?.textContent).toContain('T-Shirt Size');
    expect(section?.textContent).toContain('L');
    expect(section?.textContent).toContain('AI, Cloud');
    expect(compiled.querySelector('#info_affiliation')?.textContent).toContain('CSCS');
  });
});
