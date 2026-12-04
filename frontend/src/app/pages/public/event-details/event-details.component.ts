import { Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';
import { SavedProfile } from '../../../core/auth/auth.models';
import { AttendeeProgressService } from '../../../core/attendee/attendee-progress.service';
import { AttendeeRsvpService } from '../../../core/attendee/attendee-rsvp.service';
import {
  ProgressSummary,
  StampCheckpointType,
  TicketProgress,
  TicketStamp,
} from '../../../core/attendee/attendee-progress.models';
import { StampCardComponent } from '../../../shared/stamp-card/stamp-card.component';
import { EventCertificateCardComponent } from '../../../shared/event-certificate-card/event-certificate-card.component';
import { AttendeeCertificateStatus } from '../../../core/certificates/certificate.models';
import { CertificateService } from '../../../core/certificates/certificate.service';
import { splitLocationAddress } from '../../../shared/utils/location-address.util';
import { computeEventDays, normalizeScheduleDay } from '../../../shared/utils/schedule-days.util';
import { EventBoothsSectionComponent } from '../../../shared/event-booths-section/event-booths-section.component';
import { environment } from '../../../../environments/environment';
import { CelebrationDialogComponent } from '../../../shared/celebration-dialog/celebration-dialog.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval } from 'rxjs';

export interface EventScheduleItem {
  id: string;
  day?: number;
  time: string;
  title: string;
  description: string;
  type: string;
  location?: string;
  checkpointId?: string;
}

export interface EventSpeaker {
  id: string;
  name: string;
  role: string;
  company: string;
  avatarUrl?: string;
  topic?: string;
}

export interface EventDetailCheckpoint {
  id: string;
  name: string;
  location: string | null;
  type: StampCheckpointType | string;
  parentId?: string | null;
  allowMultipleScans: boolean;
  requireMainEntry: boolean;
  requiredForCertification?: boolean;
}

export interface EventDetail {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: 'CONFERENCE' | 'HACKATHON' | 'WORKSHOP' | 'EXPO' | string;
  categoryLabel: string;
  tags?: string[];
  dateLabel: string;
  timeLabel: string;
  venue: string;
  spotsTotal: number;
  spotsTaken: number;
  status: 'LIVE_TODAY' | 'OPEN' | 'CLOSING_SOON';
  statusLabel: string;
  organizerName: string;
  organizerId?: string;
  staffIds?: string[];
  registeredUserIds?: string[];
  durationDays: number;
  durationLabel: string;
  checkpointMode: string;
  scheduleDateLabel: string;
  startDateIso?: string;
  endDateIso?: string;
  archivedAt?: string | null;
  schedule: EventScheduleItem[];
  speakers: EventSpeaker[];
  bannerImageUrl: string;
  requireStudentId?: boolean;
  checkpoints?: EventDetailCheckpoint[];
}

@Component({
  selector: 'app-event-details',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    StampCardComponent,
    EventCertificateCardComponent,
    CelebrationDialogComponent,
    EventBoothsSectionComponent,
  ],
  templateUrl: './event-details.component.html',
  styleUrl: './event-details.component.scss',
  host: { '[class.is-preview]': 'preview()' },
})
export class EventDetailsComponent implements OnInit {

  readonly celebration = signal(false);

  private readonly certCard = viewChild(EventCertificateCardComponent);
  private readonly passportSection = viewChild<ElementRef<HTMLElement>>('passportSection');

  /** "View certificate" in the celebration dialog: open the viewer here, not the profile. */
  viewCertificateFromCelebration(): void {
    this.celebration.set(false);
    const cert = this.certificateStatus()?.certificate;
    if (!cert) return;
    setTimeout(() => {
      this.passportSection()?.nativeElement.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      void this.certCard()?.viewCertificate(cert);
    }, 0);
  }

  private readonly celebrateOnReady = effect(() => {
    const ev = this.event();
    const state = this.certificateStatus()?.state;
    if (!ev || this.preview() || !state) return;

    const key = `celebrated-cert-${ev.id}`;
    try {
      if (state === 'IN_PROGRESS') {
        localStorage.removeItem(key); // locked again, so celebrate again when re-earned
        return;
      }
      if (state !== 'READY' || localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      if (state !== 'READY') return;
    }
    untracked(() => this.celebration.set(true));
  });

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly progressService = inject(AttendeeProgressService);
  private readonly rsvpService = inject(AttendeeRsvpService);
  private readonly certificateService = inject(CertificateService);
  private readonly destroyRef = inject(DestroyRef);

  /**
   * Preview mode (organizer Overview tab): render the page for this event id
   * exactly as attendees see it, minus navigation and registration actions.
   */
  readonly previewEventId = input<string>('');
  readonly preview = computed(() => !!this.previewEventId());

  /**
   * Controls rendering of the full Event Passport section.
   * Can be passed as an input prop or via ?passport=true query param.
   */
  readonly showPassport = input<boolean, unknown>(false, {
    transform: (v) => v === '' || v === true || v === 'true',
  });
  readonly passportFromRoute = signal(false);
  readonly isPassportVisible = computed(() => this.showPassport() || this.passportFromRoute());

  readonly event = signal<EventDetail | null>(null);
  readonly isLoading = signal(true);
  readonly loadError = signal('');

  // Per-user progress for this event
  readonly userProgress = signal<TicketProgress | null>(null);
  readonly progressLoading = signal(false);
  readonly progressError = signal('');

  // Per-user certificate status for this event
  readonly certificateStatus = signal<AttendeeCertificateStatus | null>(null);
  readonly certificateLoading = signal(false);
  readonly certificateError = signal('');

  /**
   * Configured stamp-eligible booths/sessions retrieved from event details,
   * merged with the attendee's recorded scan progress.
   * Ensures all booths appear immediately after RSVP regardless of scan history.
   */
  readonly passportStamps = computed<TicketStamp[]>(() => {
    const progress = this.userProgress();
    const scanMap = new Map((progress?.stamps ?? []).map((s) => [s.checkpointId, s] as const));
    const configured = (this.event()?.checkpoints ?? []).filter(
      (c) => c.type === 'BOOTH' || c.type === 'SESSION',
    );

    if (configured.length === 0) {
      return progress?.stamps ?? [];
    }

    const merged: TicketStamp[] = configured.map((c) => {
      const scan = scanMap.get(c.id);
      return {
        checkpointId: c.id,
        name: c.name,
        location: c.location ?? scan?.location ?? null,
        type: (c.type === 'SESSION' ? 'SESSION' : 'BOOTH') as StampCheckpointType,
        parentId: c.parentId ?? scan?.parentId ?? null,
        requiredForCertification: Boolean(
          c.requiredForCertification ?? scan?.requiredForCertification,
        ),
        visited: Boolean(scan?.visited),
        firstVisitedAt: scan?.firstVisitedAt ?? null,
      };
    });

    const seenIds = new Set(merged.map((m) => m.checkpointId));
    for (const s of progress?.stamps ?? []) {
      if (!seenIds.has(s.checkpointId)) {
        merged.push(s);
      }
    }
    return merged;
  });

  readonly passportProgress = computed<ProgressSummary | null>(() => this.userProgress());

  // RSVP Modal State
  readonly isRsvpOpen = signal(false);
  readonly isSubmitting = signal(false);
  readonly rsvpError = signal('');
  readonly rsvpSuccess = signal<{ ticketCode: string; attendeeName: string } | null>(null);
  readonly copyFeedback = signal(false);
  readonly savedProfiles = signal<SavedProfile[]>([]);
  readonly selectedProfileId = signal<string>('');

  readonly rsvpForm = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    studentId: ['', [Validators.required]],
    saveProfile: [false],
    profileName: [''],
  });

  readonly isRegistered = computed(() => {
    const ev = this.event();
    const user = this.auth.user();
    if (!ev || !user) return false;
    return (ev.registeredUserIds?.includes(user.id) ?? false) || !!this.userProgress();
  });

  readonly selectedScheduleDay = signal(1);

  readonly scheduleDays = computed(() => {
    const ev = this.event();
    if (!ev || ev.schedule.length === 0) return [];
    const daysFromDates = computeEventDays(ev.startDateIso, ev.endDateIso);
    const usedDays = Array.from(
      new Set(ev.schedule.map((item) => normalizeScheduleDay(item.day))),
    ).sort((a, b) => a - b);

    return usedDays.map((dayNum) => {
      const matched = daysFromDates.find((d) => d.day === dayNum);
      return matched ?? { day: dayNum, label: `Day ${dayNum}`, shortLabel: `Day ${dayNum}` };
    });
  });

  readonly activeScheduleDay = computed(() => {
    const days = this.scheduleDays();
    if (days.length === 0) return 1;
    const current = this.selectedScheduleDay();
    return days.some((d) => d.day === current) ? current : days[0].day;
  });

  readonly visibleSchedule = computed(() => {
    const ev = this.event();
    if (!ev) return [];
    if (this.scheduleDays().length <= 1) return ev.schedule;
    const active = this.activeScheduleDay();
    return ev.schedule.filter((item) => normalizeScheduleDay(item.day) === active);
  });

  venueParts(venue: string): { primary: string; shortAddress: string } {
    return splitLocationAddress(venue);
  }

  scheduleTypeLabel(type?: string): string {
    switch (type) {
      case 'KEYNOTE':
        return 'Keynote';
      case 'SESSION':
        return 'Session';
      case 'WORKSHOP':
        return 'Workshop';
      case 'PANEL':
        return 'Panel';
      case 'BREAK':
        return 'Break';
      case 'BOOTH':
        return 'Booth';
      case 'GATE':
        return 'Check-in';
      case 'OTHER':
        return 'Program';
      default:
        return type ? type.charAt(0).toUpperCase() + type.slice(1).toLowerCase() : '';
    }
  }

  readonly activeTicketCode = computed(
    () => this.userProgress()?.ticketCode || this.rsvpSuccess()?.ticketCode || null,
  );

  readonly isArchivedEvent = computed(() => {
    const ev = this.event();
    if (!ev) return false;
    if (ev.archivedAt) return true;
    const end = ev.endDateIso ? new Date(ev.endDateIso).getTime() : NaN;
    return !isNaN(end) && end < Date.now();
  });

  readonly isCancelRsvpOpen = signal(false);
  readonly isCancellingRsvp = signal(false);
  readonly cancelRsvpError = signal('');

  openCancelRsvp(): void {
    this.isCancelRsvpOpen.set(true);
    this.cancelRsvpError.set('');
  }

  closeCancelRsvp(): void {
    if (this.isCancellingRsvp()) return;
    this.isCancelRsvpOpen.set(false);
    this.cancelRsvpError.set('');
  }

  confirmCancelRsvp(): void {
    const ticketCode = this.activeTicketCode();
    if (!ticketCode || this.isCancellingRsvp()) return;

    this.isCancellingRsvp.set(true);
    this.cancelRsvpError.set('');
    this.rsvpService.cancelRsvp(ticketCode).subscribe({
      next: () => {
        this.isCancellingRsvp.set(false);
        this.isCancelRsvpOpen.set(false);
        this.userProgress.set(null);
        this.rsvpSuccess.set(null);
        const userId = this.auth.user()?.id;
        this.event.update((ev) => {
          if (!ev) return ev;
          return {
            ...ev,
            spotsTaken: Math.max(0, ev.spotsTaken - 1),
            registeredUserIds: userId
              ? (ev.registeredUserIds ?? []).filter((id) => id !== userId)
              : ev.registeredUserIds,
          };
        });
      },
      error: (err: HttpErrorResponse) => {
        this.isCancellingRsvp.set(false);
        this.cancelRsvpError.set(
          err.error?.message ?? 'Could not cancel your RSVP. Please try again.',
        );
      },
    });
  }

  ngOnInit(): void {
    this.startLiveRefresh();
    this.route.queryParamMap?.subscribe((params) => {
      const show = params.get('passport') === 'true' || params.get('showPassport') === 'true';
      this.passportFromRoute.set(show);
    });

    const previewId = this.previewEventId();
    if (previewId) {
      this.fetchEventDetails(previewId);
      return;
    }
    this.route.paramMap.subscribe((params) => {
      const idOrSlug = params.get('idOrSlug') || params.get('eventId');
      if (idOrSlug) {
        this.fetchEventDetails(idOrSlug);
      } else {
        this.loadError.set('No event specified');
        this.isLoading.set(false);
      }
    });
  }

    /** Re-checks progress and certificate status until the certificate is ready. */
  private startLiveRefresh(): void {
    interval(5000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshLive());
  }

  private refreshLive(): void {
    const ev = this.event();
    if (
      !ev ||
      this.preview() ||
      !this.auth.isAuthenticated() ||
      !this.isRegistered() ||
      document.visibilityState !== 'visible' ||
      this.certificateStatus()?.state === 'READY'
    ) {
      return;
    }

    this.progressService.loadMyProgressForEvent(ev.id).subscribe({
      next: (progress) => this.userProgress.set(progress),
      error: () => undefined,
    });
    this.certificateService.getMyCertificateForEvent(ev.id).subscribe({
      next: (status) => this.certificateStatus.set(status),
      error: () => undefined,
    });
  }

  fetchEventDetails(idOrSlug: string): void {
    this.isLoading.set(true);
    this.loadError.set('');

    this.http
      .get<{ success: boolean; data: EventDetail }>(
        `${environment.apiUrl}/events/${idOrSlug}`,
      )
      .subscribe({
        next: (res) => {
          this.isLoading.set(false);
          if (res?.success && res.data) {
            this.event.set(res.data);
            this.loadUserProgress(res.data.id || idOrSlug);
          } else {
            this.loadError.set('Event not found');
          }
        },
        error: (err: HttpErrorResponse) => {
          this.isLoading.set(false);
          this.loadError.set(
            err.status === 404
              ? 'Event not found'
              : 'Unable to load event details. Please check your connection.',
          );
        },
      });
  }

  loadUserProgress(idOrSlug: string): void {
    if (!this.auth.isAuthenticated() || this.preview()) {
      this.userProgress.set(null);
      this.progressLoading.set(false);
      this.progressError.set('');
      this.certificateStatus.set(null);
      this.certificateLoading.set(false);
      this.certificateError.set('');
      return;
    }

    this.progressLoading.set(true);
    this.progressError.set('');
    this.loadCertificateStatus(idOrSlug);
    this.progressService.loadMyProgressForEvent(idOrSlug).subscribe({
      next: (progress) => {
        this.userProgress.set(progress);
        this.progressLoading.set(false);
        if (!progress) {
          this.certificateStatus.set(null);
          this.certificateLoading.set(false);
          this.certificateError.set('');
        }
      },
      error: () => {
        this.userProgress.set(null);
        this.progressLoading.set(false);
        this.progressError.set('Unable to load booth progress right now. Please try again.');
      },
    });
  }

  loadCertificateStatus(idOrSlug: string): void {
    if (!this.auth.isAuthenticated() || this.preview()) return;
    this.certificateLoading.set(true);
    this.certificateError.set('');
    this.certificateService.getMyCertificateForEvent(idOrSlug).subscribe({
      next: (status) => {
        this.certificateStatus.set(status);
        this.certificateLoading.set(false);
      },
      error: () => {
        this.certificateLoading.set(false);
        this.certificateError.set('Unable to load certificate status right now.');
      },
    });
  }

  retryCertificate(): void {
    const idOrSlug = this.event()?.id || this.event()?.slug;
    if (!idOrSlug) return;
    this.certificateLoading.set(true);
    this.certificateError.set('');
    this.certificateService.retryMyCertificateForEvent(idOrSlug).subscribe({
      next: (status) => {
        this.certificateStatus.set(status);
        this.certificateLoading.set(false);
      },
      error: () => {
        this.certificateLoading.set(false);
        this.certificateError.set('Certificate generation could not be completed. Please try again.');
      },
    });
  }

  openRsvpModal(): void {
    const ev = this.event();
    if (!ev || this.preview()) return;

    // Student ID is only mandatory when the organizer requires it for this event.
    const studentIdControl = this.rsvpForm.controls.studentId;
    studentIdControl.setValidators(ev.requireStudentId ? [Validators.required] : []);
    studentIdControl.updateValueAndValidity();

    this.isRsvpOpen.set(true);
    this.rsvpSuccess.set(null);
    this.rsvpError.set('');
    this.copyFeedback.set(false);
    this.selectedProfileId.set('');

    const user = this.auth.user();
    if (user) {
      this.rsvpForm.patchValue({
        fullName: user.fullName,
        email: user.email,
        studentId: user.studentId || '',
        saveProfile: false,
        profileName: '',
      });
      this.auth.getProfiles().subscribe({
        next: (profiles) => {
          this.savedProfiles.set(profiles);
        },
        error: () => {
          this.savedProfiles.set([]);
        },
      });
    } else {
      this.savedProfiles.set([]);
      this.rsvpForm.reset({
        fullName: '',
        email: '',
        studentId: '',
        saveProfile: false,
        profileName: '',
      });
    }
  }

  closeRsvpModal(): void {
    this.isRsvpOpen.set(false);
  }

  onSelectProfile(event: Event): void {
    const target = event.target as HTMLSelectElement;
    const profileId = target.value;
    this.selectedProfileId.set(profileId);
    if (!profileId) {
      const user = this.auth.user();
      if (user) {
        this.rsvpForm.patchValue({
          fullName: user.fullName,
          studentId: user.studentId || '',
        });
      }
      return;
    }

    const found = this.savedProfiles().find((p) => p.id === profileId);
    if (found) {
      this.rsvpForm.patchValue({
        fullName: found.fullName,
        studentId: found.studentId || '',
      });
    }
  }

  submitRsvp(): void {
    if (this.rsvpForm.invalid) {
      this.rsvpForm.markAllAsTouched();
      return;
    }

    const currentEvent = this.event();
    if (!currentEvent) return;

    this.isSubmitting.set(true);
    this.rsvpError.set('');

    const formVal = this.rsvpForm.getRawValue();
    const currentUser = this.auth.user();

    const payload = {
      eventId: currentEvent.id,
      fullName: formVal.fullName,
      email: formVal.email,
      studentId: formVal.studentId,
      userId: currentUser?.id,
    };

    if (currentUser && formVal.saveProfile && formVal.profileName?.trim()) {
      this.auth
        .saveProfile({
          profileName: formVal.profileName.trim(),
          fullName: formVal.fullName.trim(),
          studentId: formVal.studentId.trim(),
        })
        .subscribe({
          next: (saved) => {
            this.savedProfiles.update((list) => [...list, saved]);
          },
          error: () => {},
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

          // Optimistically mark as registered in current event state
          if (currentUser?.id) {
            this.event.update((prev) => {
              if (!prev) return prev;
              const registered = prev.registeredUserIds ? [...prev.registeredUserIds] : [];
              if (!registered.includes(currentUser.id)) {
                registered.push(currentUser.id);
              }
              return {
                ...prev,
                registeredUserIds: registered,
                spotsTaken: prev.spotsTaken + 1,
              };
            });
          }
          this.loadUserProgress(currentEvent.id);
        },
        error: (err: HttpErrorResponse) => {
          this.isSubmitting.set(false);
          this.rsvpError.set(
            err.error?.message ?? 'Could not complete your RSVP. Please try again.',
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

  goBack(): void {
    this.router.navigate(['/events']);
  }
}
