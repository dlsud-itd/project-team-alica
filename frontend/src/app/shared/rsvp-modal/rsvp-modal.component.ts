import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { SavedProfile } from '../../core/auth/auth.models';
import {
  EventRsvpConfig,
  EventRsvpField,
  createDefaultRsvpConfig,
  resolveEventRsvpConfig,
} from '../../core/models/rsvp-form.models';
import { environment } from '../../../environments/environment';

export interface RsvpModalEvent {
  id: string;
  title: string;
  requireStudentId?: boolean;
  rsvpConfig?: EventRsvpConfig | null;
}

function requiredTrimmedValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const val = typeof control.value === 'string' ? control.value.trim() : '';
    return val.length > 0 ? null : { required: true };
  };
}

function finiteNumberValidator(required: boolean): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;
    if (raw === null || raw === undefined || String(raw).trim() === '') {
      return required ? { required: true } : null;
    }
    const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
    return Number.isFinite(parsed) ? null : { invalidNumber: true };
  };
}

function nonEmptyArrayValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    return Array.isArray(control.value) && control.value.length > 0
      ? null
      : { required: true };
  };
}

@Component({
  selector: 'app-rsvp-modal',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './rsvp-modal.component.html',
  styleUrl: './rsvp-modal.component.scss',
})
export class RsvpModalComponent {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  readonly auth = inject(AuthService);

  readonly event = input<RsvpModalEvent | null>(null);
  readonly closed = output<void>();
  readonly registered = output<{
    eventId: string;
    ticketCode: string;
    attendeeName: string;
    userId?: string;
  }>();

  readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('rsvpDialog');

  readonly isSubmitting = signal(false);
  readonly submitAttempted = signal(false);
  readonly rsvpError = signal('');
  readonly rsvpSuccess = signal<{ ticketCode: string; attendeeName: string } | null>(null);
  readonly copyFeedback = signal(false);
  readonly savedProfiles = signal<SavedProfile[]>([]);
  readonly selectedProfileId = signal('');

  readonly resolvedConfig = computed<EventRsvpConfig>(() =>
    resolveEventRsvpConfig(this.event()),
  );

  readonly activeCustomFields = computed<EventRsvpField[]>(() =>
    this.resolvedConfig().customFields.filter((f) => !f.archived),
  );

  rsvpForm: FormGroup = this.buildFormGroup(createDefaultRsvpConfig(false));

  constructor() {
    effect(() => {
      const ev = this.event();
      const dialog = this.dialogRef()?.nativeElement;

      if (ev) {
        this.initializeForEvent(ev);
        if (dialog && !dialog.open) {
          if (typeof dialog.showModal === 'function') {
            dialog.showModal();
          } else {
            dialog.setAttribute('open', '');
          }
        }
      } else if (dialog?.open) {
        if (typeof dialog.close === 'function') {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      }
    });
  }

  private initializeForEvent(ev: RsvpModalEvent): void {
    const config = resolveEventRsvpConfig(ev);
    this.rsvpForm = this.buildFormGroup(config);
    this.rsvpSuccess.set(null);
    this.rsvpError.set('');
    this.submitAttempted.set(false);
    this.copyFeedback.set(false);
    this.selectedProfileId.set('');

    const user = this.auth.user();
    if (user) {
      this.rsvpForm.patchValue({
        fullName: user.fullName || '',
        email: user.email || '',
        studentId: user.studentId || '',
        affiliation: user.affiliation || '',
      });
      this.auth.getProfiles().subscribe({
        next: (profiles) => this.savedProfiles.set(profiles),
        error: () => this.savedProfiles.set([]),
      });
    } else {
      this.savedProfiles.set([]);
    }
  }

  private buildFormGroup(config: EventRsvpConfig): FormGroup {
    const customGroupControls: Record<string, AbstractControl> = {};

    for (const field of config.customFields) {
      if (field.archived) continue;
      switch (field.type) {
        case 'short_text':
        case 'long_text':
          customGroupControls[field.id] = new FormControl('', {
            nonNullable: true,
            validators: field.required ? [requiredTrimmedValidator()] : [],
          });
          break;
        case 'number':
          customGroupControls[field.id] = new FormControl('', {
            nonNullable: true,
            validators: [finiteNumberValidator(field.required)],
          });
          break;
        case 'select':
          customGroupControls[field.id] = new FormControl('', {
            nonNullable: true,
            validators: field.required ? [Validators.required] : [],
          });
          break;
        case 'multi_select':
          customGroupControls[field.id] = new FormControl<string[]>([], {
            nonNullable: true,
            validators: field.required ? [nonEmptyArrayValidator()] : [],
          });
          break;
        case 'checkbox':
          customGroupControls[field.id] = new FormControl<boolean>(false, {
            nonNullable: true,
            validators: field.required ? [Validators.requiredTrue] : [],
          });
          break;
      }
    }

    return this.fb.group({
      fullName: ['', [requiredTrimmedValidator(), Validators.minLength(2)]],
      email: ['', [Validators.required, Validators.email]],
      studentId: [
        '',
        config.builtInFields.studentId === 'required'
          ? [requiredTrimmedValidator()]
          : [],
      ],
      contactNumber: [
        '',
        config.builtInFields.contactNumber === 'required'
          ? [requiredTrimmedValidator()]
          : [],
      ],
      affiliation: [
        '',
        config.builtInFields.affiliation === 'required'
          ? [requiredTrimmedValidator()]
          : [],
      ],
      saveProfile: [false],
      profileName: [''],
      customResponses: new FormGroup(customGroupControls),
    });
  }

  get customResponsesGroup(): FormGroup {
    return this.rsvpForm.get('customResponses') as FormGroup;
  }

  customControl(fieldId: string): AbstractControl | null {
    return this.customResponsesGroup.get(fieldId);
  }

  isFieldInvalid(controlName: string): boolean {
    const control = this.rsvpForm.get(controlName);
    return Boolean(control && control.invalid && (control.touched || this.submitAttempted()));
  }

  isCustomFieldInvalid(fieldId: string): boolean {
    const control = this.customControl(fieldId);
    return Boolean(control && control.invalid && (control.touched || this.submitAttempted()));
  }

  fieldDescribedBy(controlName: string, errorId: string, helpId?: string): string | null {
    const ids: string[] = [];
    if (helpId) ids.push(helpId);
    if (this.isFieldInvalid(controlName)) ids.push(errorId);
    return ids.length > 0 ? ids.join(' ') : null;
  }

  customFieldDescribedBy(field: EventRsvpField): string | null {
    const ids: string[] = [];
    if (field.helpText) ids.push(`rsvp-help-${field.id}`);
    if (this.isCustomFieldInvalid(field.id)) ids.push(`rsvp-err-${field.id}`);
    return ids.length > 0 ? ids.join(' ') : null;
  }

  isMultiOptionSelected(fieldId: string, option: string): boolean {
    const val = this.customControl(fieldId)?.value;
    return Array.isArray(val) && val.includes(option);
  }

  toggleMultiOption(fieldId: string, option: string, checked: boolean): void {
    const control = this.customControl(fieldId);
    if (!control) return;
    const current = Array.isArray(control.value) ? [...control.value] : [];
    const next = checked
      ? current.includes(option)
        ? current
        : [...current, option]
      : current.filter((item) => item !== option);
    control.setValue(next);
    control.markAsTouched();
    control.updateValueAndValidity();
  }

  onSelectProfile(event: Event): void {
    const target = event.target as HTMLSelectElement;
    const profileId = target.value;
    this.selectedProfileId.set(profileId);

    if (!profileId) {
      const user = this.auth.user();
      if (user) {
        this.rsvpForm.patchValue({
          fullName: user.fullName || '',
          studentId: user.studentId || '',
          contactNumber: '',
          affiliation: user.affiliation || '',
        });
      }
      return;
    }

    const found = this.savedProfiles().find((p) => p.id === profileId);
    if (found) {
      this.rsvpForm.patchValue({
        fullName: found.fullName,
        studentId: found.studentId || '',
        contactNumber: found.contactNumber || '',
        affiliation: found.affiliation || '',
      });
    }
  }

  requestClose(): void {
    const dialog = this.dialogRef()?.nativeElement;
    if (dialog?.open && typeof dialog.close === 'function') {
      dialog.close();
      return;
    }
    this.closed.emit();
  }

  onNativeClose(): void {
    if (this.event()) {
      this.closed.emit();
    }
  }

  submitRsvp(): void {
    this.submitAttempted.set(true);
    if (this.rsvpForm.invalid) {
      this.rsvpForm.markAllAsTouched();
      this.focusFirstInvalidField();
      return;
    }

    const currentEvent = this.event();
    if (!currentEvent || this.isSubmitting()) return;

    this.isSubmitting.set(true);
    this.rsvpError.set('');

    const raw = this.rsvpForm.getRawValue() as {
      fullName: string;
      email: string;
      studentId: string;
      contactNumber: string;
      affiliation: string;
      saveProfile: boolean;
      profileName: string;
      customResponses: Record<string, unknown>;
    };
    const currentUser = this.auth.user();
    const config = this.resolvedConfig();

    const customPayload: Record<string, unknown> = {};
    for (const field of this.activeCustomFields()) {
      const val = raw.customResponses?.[field.id];
      if (field.type === 'number' && typeof val === 'string' && val.trim() !== '') {
        customPayload[field.id] = Number(val.trim());
      } else {
        customPayload[field.id] = val;
      }
    }

    const payload = {
      eventId: currentEvent.id,
      fullName: raw.fullName.trim(),
      email: raw.email.trim(),
      ...(config.builtInFields.studentId !== 'hidden' && raw.studentId?.trim()
        ? { studentId: raw.studentId.trim() }
        : {}),
      ...(config.builtInFields.contactNumber !== 'hidden' && raw.contactNumber?.trim()
        ? { contactNumber: raw.contactNumber.trim() }
        : {}),
      ...(config.builtInFields.affiliation !== 'hidden' && raw.affiliation?.trim()
        ? { affiliation: raw.affiliation.trim() }
        : {}),
      ...(this.activeCustomFields().length > 0
        ? { customResponses: customPayload }
        : {}),
      userId: currentUser?.id,
    };

    if (currentUser && raw.saveProfile && raw.profileName?.trim()) {
      this.auth
        .saveProfile({
          profileName: raw.profileName.trim(),
          fullName: raw.fullName.trim(),
          studentId: raw.studentId?.trim() || undefined,
          contactNumber: raw.contactNumber?.trim() || undefined,
          affiliation: raw.affiliation?.trim() || undefined,
        })
        .subscribe({
          next: (saved) => {
            this.savedProfiles.update((list) => [...list, saved]);
          },
          error: () => undefined,
        });
    }

    this.http
      .post<{
        success: boolean;
        data: {
          ticketCode: string;
          qrPayload: string;
          attendeeName: string;
          eventId: string;
        };
      }>(`${environment.apiUrl}/registrations`, payload)
      .subscribe({
        next: (res) => {
          this.isSubmitting.set(false);
          this.rsvpSuccess.set({
            ticketCode: res.data.ticketCode,
            attendeeName: res.data.attendeeName,
          });
          this.registered.emit({
            eventId: currentEvent.id,
            ticketCode: res.data.ticketCode,
            attendeeName: res.data.attendeeName,
            userId: currentUser?.id,
          });
        },
        error: (err: HttpErrorResponse) => {
          this.isSubmitting.set(false);
          const message = err.error?.message;
          this.rsvpError.set(
            Array.isArray(message)
              ? message.join(', ')
              : (message ?? 'Could not complete your RSVP. Please try again.'),
          );
        },
      });
  }

  copyTicketCode(code: string): void {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(code).then(() => {
        this.copyFeedback.set(true);
        setTimeout(() => this.copyFeedback.set(false), 2000);
      });
    }
  }

  private focusFirstInvalidField(): void {
    const dialog = this.dialogRef()?.nativeElement;
    if (!dialog) return;
    const firstInvalid = dialog.querySelector<HTMLElement>(
      '[aria-invalid="true"], .ng-invalid input, .ng-invalid select, .ng-invalid textarea',
    );
    firstInvalid?.focus();
  }
}
