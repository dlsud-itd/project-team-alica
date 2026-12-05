import { CommonModule, DatePipe } from '@angular/common';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { Subscription, interval, startWith, switchMap } from 'rxjs';
import { AttendeeProgressService } from '../../core/attendee/attendee-progress.service';
import { StampCardComponent } from '../../shared/stamp-card/stamp-card.component';
import { EventWizardComponent } from '../organizer/event-wizard/event-wizard.component';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TicketQrService } from '../../core/tickets/ticket-qr.service';
import { AttendeeRsvp } from '../../core/attendee/attendee-rsvp.models';
import { AttendeeRsvpService } from '../../core/attendee/attendee-rsvp.service';
import { OrganizerEventsService } from '../../core/organizer/organizer-events.service';
import { OrganizerEvent } from '../../core/organizer/organizer.models';
import { ScannerApi } from '../../core/staff/scanner-api';
import { StaffCheckpoint } from '../../core/staff/scanner.models';
import { AuthService } from '../../core/auth/auth.service';
import { CertificateService } from '../../core/certificates/certificate.service';

export type HubTab = 'attending' | 'organizing' | 'staffing';
export type StaffingSortOption = 'date-asc' | 'date-desc' | 'name-asc' | 'name-desc' | 'stations-desc';

export interface StaffingEventGroup {
  eventId: string;
  eventName: string;
  stations: StaffCheckpoint[];
  startsAt: string | null;
  endsAt: string | null;
  archivedAt: string | null;
}

function toDateTimeLocalInput(isoString: string): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return '';
  const pad = (n: number) => n.toString().padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

@Component({
  selector: 'app-hub',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    StampCardComponent,
    EventWizardComponent,
  ],
  templateUrl: './hub.component.html',
  styleUrl: './hub.component.scss',
})
export class HubComponent implements OnInit {
  private readonly rsvpService = inject(AttendeeRsvpService);
  private readonly organizerService = inject(OrganizerEventsService);
  private readonly scannerApi = inject(ScannerApi);
  private readonly ticketQr = inject(TicketQrService);
  private readonly certificateService = inject(CertificateService);
  /** Events the attendee already holds a certificate for. */
  readonly certifiedEventIds = signal<Set<string>>(new Set());
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);

  readonly activeTab = signal<HubTab>('attending');

  // Attending state
  readonly rsvps = this.rsvpService.rsvps;
  readonly rsvpsLoading = this.rsvpService.loading;
  readonly rsvpsError = this.rsvpService.error;
  readonly activeQrRsvp = signal<AttendeeRsvp | null>(null);
  readonly qrDataUrl = signal<string>('');
  readonly qrLoading = signal<boolean>(false);
  readonly copiedCode = signal<string | null>(null);

  /** Current time, refreshed every minute so events move to Past once they end. */
  private readonly now = signal(Date.now());
  readonly showPast = signal(true);
  readonly showPastOrganized = signal(true);

  readonly hubPageSize = 6;

  readonly attendingSearch = signal('');
  readonly attendingCategory = signal<string>('ALL');
  readonly attendingStatus = signal<'ALL' | 'Registered' | 'Checked In'>('ALL');
  readonly attendingPage = signal(1);

  readonly organizingSearch = signal('');
  readonly organizingStatus = signal<'ALL' | 'Approved' | 'Pending' | 'Rejected'>('ALL');
  readonly organizingVisibility = signal<'ALL' | 'PUBLIC' | 'PRIVATE'>('ALL');
  readonly organizingPage = signal(1);

  readonly attendingCategories = computed(() => {
    const unique = new Set(
      this.rsvps()
        .filter((r) => r.status !== 'Cancelled')
        .map((r) => r.categoryLabel || r.category)
        .filter((c): c is string => Boolean(c && c.trim())),
    );
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  });

  readonly upcomingRsvps = computed(() =>
    this.rsvps()
      .filter((r) => r.status !== 'Cancelled' && !this.hasEnded(r))
      .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()),
  );
  readonly pastRsvps = computed(() =>
    this.rsvps()
      .filter((r) => r.status !== 'Cancelled' && this.hasEnded(r))
      .sort((a, b) => new Date(b.endsAt).getTime() - new Date(a.endsAt).getTime()),
  );

  readonly filteredUpcomingRsvps = computed(() =>
    this.upcomingRsvps().filter((r) => this.matchesAttendingFilters(r)),
  );
  readonly filteredPastRsvps = computed(() =>
    this.pastRsvps().filter((r) => this.matchesAttendingFilters(r)),
  );
  readonly attendingTotalPages = computed(() =>
    Math.max(Math.ceil(this.filteredUpcomingRsvps().length / this.hubPageSize), 1),
  );
  readonly paginatedUpcomingRsvps = computed(() => {
    const page = Math.min(this.attendingPage(), this.attendingTotalPages());
    const start = (page - 1) * this.hubPageSize;
    return this.filteredUpcomingRsvps().slice(start, start + this.hubPageSize);
  });
  readonly attendingStartIndex = computed(() =>
    this.filteredUpcomingRsvps().length === 0
      ? 0
      : (Math.min(this.attendingPage(), this.attendingTotalPages()) - 1) * this.hubPageSize + 1,
  );
  readonly attendingEndIndex = computed(() =>
    Math.min(
      Math.min(this.attendingPage(), this.attendingTotalPages()) * this.hubPageSize,
      this.filteredUpcomingRsvps().length,
    ),
  );

  readonly upcomingOrganized = computed(() =>
    this.organizedEvents().filter((e) => !this.hasOrganizedEnded(e)),
  );
  readonly pastOrganized = computed(() =>
    this.organizedEvents()
      .filter((e) => this.hasOrganizedEnded(e))
      .sort((a, b) => new Date(b.ends_at).getTime() - new Date(a.ends_at).getTime()),
  );

  readonly filteredUpcomingOrganized = computed(() =>
    this.upcomingOrganized().filter((e) => this.matchesOrganizingFilters(e)),
  );
  readonly filteredPastOrganized = computed(() =>
    this.pastOrganized().filter((e) => this.matchesOrganizingFilters(e)),
  );
  readonly organizingTotalPages = computed(() =>
    Math.max(Math.ceil(this.filteredUpcomingOrganized().length / this.hubPageSize), 1),
  );
  readonly paginatedUpcomingOrganized = computed(() => {
    const page = Math.min(this.organizingPage(), this.organizingTotalPages());
    const start = (page - 1) * this.hubPageSize;
    return this.filteredUpcomingOrganized().slice(start, start + this.hubPageSize);
  });
  readonly organizingStartIndex = computed(() =>
    this.filteredUpcomingOrganized().length === 0
      ? 0
      : (Math.min(this.organizingPage(), this.organizingTotalPages()) - 1) * this.hubPageSize + 1,
  );
  readonly organizingEndIndex = computed(() =>
    Math.min(
      Math.min(this.organizingPage(), this.organizingTotalPages()) * this.hubPageSize,
      this.filteredUpcomingOrganized().length,
    ),
  );

  private matchesAttendingFilters(rsvp: AttendeeRsvp): boolean {
    const query = this.attendingSearch().toLowerCase().trim();
    const category = this.attendingCategory();
    const status = this.attendingStatus();

    const matchesQuery =
      !query ||
      rsvp.eventName.toLowerCase().includes(query) ||
      rsvp.venue.toLowerCase().includes(query) ||
      rsvp.ticketCode.toLowerCase().includes(query) ||
      Boolean(rsvp.categoryLabel && rsvp.categoryLabel.toLowerCase().includes(query));

    const matchesCategory =
      category === 'ALL' ||
      Boolean(rsvp.categoryLabel && rsvp.categoryLabel.toLowerCase() === category.toLowerCase()) ||
      Boolean(rsvp.category && rsvp.category.toLowerCase() === category.toLowerCase());

    const matchesStatus = status === 'ALL' || rsvp.status === status;

    return matchesQuery && matchesCategory && matchesStatus;
  }

  private matchesOrganizingFilters(ev: OrganizerEvent): boolean {
    const query = this.organizingSearch().toLowerCase().trim();
    const status = this.organizingStatus();
    const visibility = this.organizingVisibility();

    const matchesQuery =
      !query ||
      ev.name.toLowerCase().includes(query) ||
      ev.venue.toLowerCase().includes(query) ||
      Boolean(ev.description && ev.description.toLowerCase().includes(query));

    const matchesStatus = status === 'ALL' || ev.approval_status === status;
    const matchesVisibility =
      visibility === 'ALL' ||
      (visibility === 'PRIVATE' && ev.is_private) ||
      (visibility === 'PUBLIC' && !ev.is_private);

    return matchesQuery && matchesStatus && matchesVisibility;
  }

  setAttendingSearch(value: string): void {
    this.attendingSearch.set(value);
    this.attendingPage.set(1);
  }

  setAttendingCategory(category: string): void {
    this.attendingCategory.set(category);
    this.attendingPage.set(1);
  }

  setAttendingStatus(status: 'ALL' | 'Registered' | 'Checked In'): void {
    this.attendingStatus.set(status);
    this.attendingPage.set(1);
  }

  setAttendingPage(page: number): void {
    this.attendingPage.set(Math.min(Math.max(page, 1), this.attendingTotalPages()));
  }

  prevAttendingPage(): void {
    this.setAttendingPage(this.attendingPage() - 1);
  }

  nextAttendingPage(): void {
    this.setAttendingPage(this.attendingPage() + 1);
  }

  setOrganizingSearch(value: string): void {
    this.organizingSearch.set(value);
    this.organizingPage.set(1);
  }

  setOrganizingStatus(status: 'ALL' | 'Approved' | 'Pending' | 'Rejected'): void {
    this.organizingStatus.set(status);
    this.organizingPage.set(1);
  }

  setOrganizingVisibility(visibility: 'ALL' | 'PUBLIC' | 'PRIVATE'): void {
    this.organizingVisibility.set(visibility);
    this.organizingPage.set(1);
  }

  setOrganizingPage(page: number): void {
    this.organizingPage.set(Math.min(Math.max(page, 1), this.organizingTotalPages()));
  }

  prevOrganizingPage(): void {
    this.setOrganizingPage(this.organizingPage() - 1);
  }

  nextOrganizingPage(): void {
    this.setOrganizingPage(this.organizingPage() + 1);
  }

  resetAttendingFilters(): void {
    this.attendingSearch.set('');
    this.attendingCategory.set('ALL');
    this.attendingStatus.set('ALL');
    this.attendingPage.set(1);
  }

  resetOrganizingFilters(): void {
    this.organizingSearch.set('');
    this.organizingStatus.set('ALL');
    this.organizingVisibility.set('ALL');
    this.organizingPage.set(1);
  }

  // Booth stamp-card progress (keyed by ticket code)
  private readonly progressService = inject(AttendeeProgressService);
  private readonly destroyRef = inject(DestroyRef);
  readonly progressByTicket = this.progressService.byTicket;
  /** Stamp earned while the QR pass was open, to animate it. */
  readonly newStampId = signal<string | null>(null);
  private progressPoll: Subscription | null = null;
  /** How often the open QR pass re-checks progress, so a staff scan shows up live. */
  static readonly PROGRESS_POLL_MS = 5000;

  /** Set when the attendee has just completed every required booth. */
  readonly celebration = signal<{ eventName: string } | null>(null);
  /** Set when a required booth is added after the attendee had completed them all. */
  readonly requirementsReopened = signal<number | null>(null);
  readonly confettiPieces = Array.from({ length: 30 }, (_, i) => ({
    left: (i * 37) % 100,
    delay: (i % 8) * 0.1,
    duration: 2.2 + (i % 5) * 0.35,
    color: ['#0d5c46', '#10b981', '#34d399', '#fbbf24', '#f59e0b'][i % 5],
    rotate: (i * 47) % 360,
  }));

  // Organizing state
  readonly organizedEvents = this.organizerService.events;
  readonly organizedLoading = this.organizerService.loading;
  readonly organizedError = this.organizerService.error;
  readonly isCreateModalOpen = signal(false);
  readonly isSubmittingEvent = signal(false);
  readonly createEventError = signal('');
  readonly coOrganizerEmails = signal<string[]>([]);
  readonly minStart = toDateTimeLocalInput(new Date().toISOString());

  // Staffing state
  readonly assignedCheckpoints = signal<StaffCheckpoint[]>([]);
  readonly staffingLoading = signal(false);
  readonly staffingError = signal('');

  // Cancel RSVP dialog state
  readonly cancellingRsvp = signal<AttendeeRsvp | null>(null);
  readonly isCancellingRsvp = signal(false);
  readonly cancelRsvpError = signal('');

  openCancelRsvp(rsvp: AttendeeRsvp): void {
    this.cancellingRsvp.set(rsvp);
    this.cancelRsvpError.set('');
  }

  closeCancelRsvp(): void {
    if (this.isCancellingRsvp()) return;
    this.cancellingRsvp.set(null);
    this.cancelRsvpError.set('');
  }

  confirmCancelRsvp(): void {
    const rsvp = this.cancellingRsvp();
    if (!rsvp || this.isCancellingRsvp()) return;

    this.isCancellingRsvp.set(true);
    this.cancelRsvpError.set('');
    this.rsvpService.cancelRsvp(rsvp.ticketCode).subscribe({
      next: () => {
        this.isCancellingRsvp.set(false);
        this.cancellingRsvp.set(null);
      },
      error: (err: { error?: { message?: string } }) => {
        this.isCancellingRsvp.set(false);
        this.cancelRsvpError.set(
          err.error?.message ?? 'Could not cancel your RSVP. Please try again.',
        );
      },
    });
  }

  // Organizing actions state (resubmit / delete rejected events)
  readonly resubmittingEventId = signal<string | null>(null);
  readonly resubmitError = signal<Record<string, string>>({});
  readonly deletingEvent = signal<OrganizerEvent | null>(null);
  readonly isDeletingEvent = signal(false);
  readonly deleteEventError = signal('');

  canDeleteOrganized(ev: OrganizerEvent): boolean {
    const user = this.auth.user();
    if (!user) return false;
    return user.role === 'ADMIN' || ev.organizer_id === user.id;
  }

  resubmitOrganizedEvent(ev: OrganizerEvent): void {
    if (this.resubmittingEventId()) return;
    this.resubmittingEventId.set(ev.id);
    this.resubmitError.update((errs) => {
      const next = { ...errs };
      delete next[ev.id];
      return next;
    });

    this.organizerService.resubmitEvent(ev.id).subscribe({
      next: () => {
        this.resubmittingEventId.set(null);
      },
      error: (err: { error?: { message?: string } }) => {
        this.resubmittingEventId.set(null);
        this.resubmitError.update((errs) => ({
          ...errs,
          [ev.id]: err.error?.message ?? 'Could not resubmit event. Please try again.',
        }));
      },
    });
  }

  openDeleteEvent(ev: OrganizerEvent): void {
    this.deletingEvent.set(ev);
    this.deleteEventError.set('');
  }

  closeDeleteEvent(): void {
    if (this.isDeletingEvent()) return;
    this.deletingEvent.set(null);
    this.deleteEventError.set('');
  }

  confirmDeleteEvent(): void {
    const ev = this.deletingEvent();
    if (!ev || this.isDeletingEvent()) return;

    this.isDeletingEvent.set(true);
    this.deleteEventError.set('');
    this.organizerService.deleteEvent(ev.id).subscribe({
      next: () => {
        this.isDeletingEvent.set(false);
        this.deletingEvent.set(null);
      },
      error: (err: { error?: { message?: string } }) => {
        this.isDeletingEvent.set(false);
        this.deleteEventError.set(
          err.error?.message ?? 'Could not delete the event. Please try again.',
        );
      },
    });
  }

  // Counts
  readonly attendingCount = computed(() => this.upcomingRsvps().length);
  readonly organizingCount = computed(() => this.upcomingOrganized().length);
  /** Assigned stations grouped into one entry per event, in the order the API returned them. */
  readonly staffingEvents = computed<StaffingEventGroup[]>(() => {
    const groups = new Map<string, StaffingEventGroup>();
    for (const chk of this.assignedCheckpoints()) {
      const existing = groups.get(chk.eventId);
      if (existing) {
        existing.stations.push(chk);
        if (!existing.startsAt && chk.eventStartsAt) existing.startsAt = chk.eventStartsAt;
        if (!existing.endsAt && chk.eventEndsAt) existing.endsAt = chk.eventEndsAt;
        if (!existing.archivedAt && chk.eventArchivedAt) existing.archivedAt = chk.eventArchivedAt;
      } else {
        groups.set(chk.eventId, {
          eventId: chk.eventId,
          eventName: chk.eventName,
          stations: [chk],
          startsAt: chk.eventStartsAt ?? null,
          endsAt: chk.eventEndsAt ?? null,
          archivedAt: chk.eventArchivedAt ?? null,
        });
      }
    }
    return [...groups.values()];
  });
  readonly staffingCount = computed(() => this.upcomingStaffing().length);

  readonly staffingSearch = signal('');
  readonly staffingSort = signal<StaffingSortOption>('date-asc');
  readonly staffingPage = signal(1);
  readonly staffingPageSize = 6;
  readonly showPastStaffing = signal(false);

  private hasStaffingEnded(ev: StaffingEventGroup): boolean {
    if (ev.archivedAt) return true;
    if (!ev.endsAt) return false;
    const end = new Date(ev.endsAt).getTime();
    return !isNaN(end) && end < this.now();
  }

  private matchesStaffingSearch(ev: StaffingEventGroup): boolean {
    const query = this.staffingSearch().toLowerCase().trim();
    if (!query) return true;
    return (
      ev.eventName.toLowerCase().includes(query) ||
      ev.stations.some(
        (s) =>
          s.name.toLowerCase().includes(query) ||
          Boolean(s.location && s.location.toLowerCase().includes(query)),
      )
    );
  }

  private sortStaffingList(list: StaffingEventGroup[]): StaffingEventGroup[] {
    const sort = this.staffingSort();
    return [...list].sort((a, b) => {
      switch (sort) {
        case 'name-asc':
          return a.eventName.localeCompare(b.eventName);
        case 'name-desc':
          return b.eventName.localeCompare(a.eventName);
        case 'stations-desc':
          return b.stations.length - a.stations.length || a.eventName.localeCompare(b.eventName);
        case 'date-desc': {
          const da = a.startsAt ? new Date(a.startsAt).getTime() : 0;
          const db = b.startsAt ? new Date(b.startsAt).getTime() : 0;
          return db - da || a.eventName.localeCompare(b.eventName);
        }
        case 'date-asc':
        default: {
          const da = a.startsAt ? new Date(a.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
          const db = b.startsAt ? new Date(b.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
          return da - db || a.eventName.localeCompare(b.eventName);
        }
      }
    });
  }

  readonly upcomingStaffing = computed(() =>
    this.staffingEvents().filter((ev) => !this.hasStaffingEnded(ev)),
  );

  readonly filteredUpcomingStaffing = computed(() =>
    this.sortStaffingList(
      this.upcomingStaffing().filter((ev) => this.matchesStaffingSearch(ev)),
    ),
  );

  readonly pastStaffing = computed(() =>
    this.sortStaffingList(
      this.staffingEvents().filter((ev) => this.hasStaffingEnded(ev) && this.matchesStaffingSearch(ev)),
    ),
  );

  readonly staffingTotalPages = computed(() =>
    Math.max(Math.ceil(this.filteredUpcomingStaffing().length / this.staffingPageSize), 1),
  );

  readonly paginatedStaffingEvents = computed(() => {
    const page = Math.min(this.staffingPage(), this.staffingTotalPages());
    const start = (page - 1) * this.staffingPageSize;
    return this.filteredUpcomingStaffing().slice(start, start + this.staffingPageSize);
  });

  readonly staffingStartIndex = computed(() =>
    this.filteredUpcomingStaffing().length === 0
      ? 0
      : (Math.min(this.staffingPage(), this.staffingTotalPages()) - 1) * this.staffingPageSize + 1,
  );

  readonly staffingEndIndex = computed(() =>
    Math.min(
      Math.min(this.staffingPage(), this.staffingTotalPages()) * this.staffingPageSize,
      this.filteredUpcomingStaffing().length,
    ),
  );

  setStaffingSearch(value: string): void {
    this.staffingSearch.set(value);
    this.staffingPage.set(1);
  }

  setStaffingSort(sort: StaffingSortOption): void {
    this.staffingSort.set(sort);
    this.staffingPage.set(1);
  }

  setStaffingPage(page: number): void {
    const bounded = Math.min(Math.max(page, 1), this.staffingTotalPages());
    this.staffingPage.set(bounded);
  }

  prevStaffingPage(): void {
    this.setStaffingPage(this.staffingPage() - 1);
  }

  nextStaffingPage(): void {
    this.setStaffingPage(this.staffingPage() + 1);
  }

  togglePastStaffing(): void {
    this.showPastStaffing.update((v) => !v);
  }

  // Create Event Form
  readonly eventForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    description: new FormControl('', { nonNullable: true }),
    venue: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    starts_at: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    ends_at: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    capacity: new FormControl(100, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1)],
    }),
    allow_walk_ins: new FormControl(false, { nonNullable: true }),
    is_private: new FormControl(false, { nonNullable: true }),
    require_student_id: new FormControl(false, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.stopProgressPoll());
    const tick = interval(60000).subscribe(() => this.now.set(Date.now()));
    this.destroyRef.onDestroy(() => tick.unsubscribe());
    this.loadAllData();

    // Keep card progress fresh (e.g. after an organizer adds booths).
    const refresh = interval(60000).subscribe(() => {
      if (document.visibilityState === 'visible' && this.activeTab() === 'attending' && !this.activeQrRsvp()) {
        this.refreshAllProgress();
      }
    });
    this.destroyRef.onDestroy(() => refresh.unsubscribe());
  }

  readonly retryRsvps = (): void => this.loadRsvps();
  readonly retryOrganized = (): void => this.loadOrganizedEvents();
  readonly retryStaffing = (): void => this.loadStaffingCheckpoints();

  loadAllData(): void {
    this.refreshCertificates();
    this.loadRsvps();
    this.loadOrganizedEvents();
    this.loadStaffingCheckpoints();
  }

  loadRsvps(): void {
    this.rsvpService.loadMyRsvps().subscribe({
      next: (items) => {
        for (const rsvp of items) {
          if (rsvp.status !== 'Cancelled') {
            this.progressService.loadProgress(rsvp.ticketCode).subscribe({ error: () => undefined });
          }
        }
        // If user has no RSVPs but organizes events, default to organizing tab
        if (items.length === 0 && this.organizedEvents().length > 0) {
          this.activeTab.set('organizing');
        }
      },
      error: () => undefined,
    });
  }

  loadOrganizedEvents(): void {
    this.organizerService.loadEvents().subscribe({
      next: (events) => {
        if (this.rsvps().length === 0 && events.length > 0) {
          this.activeTab.set('organizing');
        }
      },
      error: () => undefined,
    });
  }

  loadStaffingCheckpoints(): void {
    this.staffingLoading.set(true);
    this.staffingError.set('');
    this.scannerApi.getMyCheckpoints().subscribe({
      next: (checkpoints) => {
        this.assignedCheckpoints.set(checkpoints);
        this.staffingLoading.set(false);
        if (this.activeTab() === 'staffing' && checkpoints.length === 0 && !this.auth.hasRole('ADMIN')) {
          this.activeTab.set(this.rsvps().length > 0 ? 'attending' : (this.organizedEvents().length > 0 ? 'organizing' : 'attending'));
        }
      },
      error: () => {
        this.staffingError.set('Unable to load assigned checkpoints. Please try again.');
        this.staffingLoading.set(false);
      },
    });
  }

  private hasEnded(rsvp: AttendeeRsvp): boolean {
    if (rsvp.archivedAt) return true;
    const end = new Date(rsvp.endsAt).getTime();
    return !isNaN(end) && end < this.now();
  }

  togglePast(): void {
    this.showPast.update((v) => !v);
  }

  private hasOrganizedEnded(event: OrganizerEvent): boolean {
    const end = new Date(event.ends_at).getTime();
    return !isNaN(end) && end < this.now();
  }

  togglePastOrganized(): void {
    this.showPastOrganized.update((v) => !v);
  }

  setTab(tab: HubTab): void {
    this.activeTab.set(tab);
  }

  // QR Pass modal
  openQrPass(rsvp: AttendeeRsvp): void {
    this.activeQrRsvp.set(rsvp);
    this.qrLoading.set(true);
    this.qrDataUrl.set('');

    this.ticketQr
      .toDataUrl(rsvp)
      .then((url) => {
        this.qrDataUrl.set(url);
        this.qrLoading.set(false);
      })
      .catch(() => {
        this.qrLoading.set(false);
      });

    if (rsvp.status !== 'Cancelled') {
      this.startProgressPoll(rsvp.ticketCode);
    }
  }

  closeQrPass(): void {
    this.stopProgressPoll();
    this.activeQrRsvp.set(null);
    this.qrDataUrl.set('');
  }

  /** Re-checks progress while the pass is open so the attendee sees a new stamp right after a scan. */
    private startProgressPoll(ticketCode: string): void {
    this.stopProgressPoll();
    this.newStampId.set(null);
    this.requirementsReopened.set(null);
    // Stamps already known when the pass opened; null until the first load completes,
    // so nothing is animated on the initial fetch.
    let known: Set<string> | null = this.visitedIds(ticketCode);
    // Were all required booths done when the pass opened? null = unknown or none required.
    let wasEligible: boolean | null = this.eligibility(ticketCode);

    this.progressPoll = interval(HubComponent.PROGRESS_POLL_MS)
      .pipe(
        startWith(0),
        switchMap(() => this.progressService.loadProgress(ticketCode)),
      )
      .subscribe({
        next: (progress) => {
          const visited = progress.stamps.filter((s) => s.visited).map((s) => s.checkpointId);
          const fresh = known ? visited.find((id) => !known!.has(id)) : undefined;
          if (fresh) {
            this.newStampId.set(fresh);
          }
          known = new Set(visited);

          const cert = progress.certification;
          const isEligible = cert?.hasRequiredBooths ? cert.eligible : null;
          if (
            wasEligible === false &&
            isEligible === true &&
            !this.certifiedEventIds().has(this.activeQrRsvp()?.eventId ?? '')
          ) {
            this.requirementsReopened.set(null);
            this.celebrate();
           } else if (
            wasEligible === true &&
            isEligible === false &&
            cert &&
            !this.certifiedEventIds().has(this.activeQrRsvp()?.eventId ?? '')
          ) {
            this.requirementsReopened.set(cert.requiredTotalCount - cert.requiredVisitedCount);
          }
          wasEligible = isEligible;
        },
        error: () => this.stopProgressPoll(),
      });
  }

  private stopProgressPoll(): void {
    this.progressPoll?.unsubscribe();
    this.progressPoll = null;
  }

  private eligibility(ticketCode: string): boolean | null {
    const cert = this.progressByTicket()[ticketCode]?.certification;
    return cert?.hasRequiredBooths ? cert.eligible : null;
  }

  private celebrate(): void {
    this.celebration.set({ eventName: this.activeQrRsvp()?.eventName ?? 'this event' });
    navigator.vibrate?.([80, 60, 80, 60, 160]);
    // The certificate is issued right after the last scan; pick it up shortly after.
    setTimeout(() => this.refreshCertificates(), 2000);
  }

  private refreshCertificates(): void {
    this.certificateService.getMyCertificates().subscribe({
      next: (list) => this.certifiedEventIds.set(new Set(list.map((c) => c.eventId))),
      error: () => undefined,
    });
  }

  dismissCelebration(): void {
    this.celebration.set(null);
  }

  /** Re-checks every active pass so the cards stay correct after booths change. */
  private refreshAllProgress(): void {
    for (const rsvp of this.rsvps()) {
      if (rsvp.status !== 'Cancelled') {
        this.progressService.loadProgress(rsvp.ticketCode).subscribe({ error: () => undefined });
      }
    }
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.visibilityState === 'visible' && this.activeTab() === 'attending') {
      this.refreshAllProgress();
    }
  }

  private visitedIds(ticketCode: string): Set<string> | null {
    const progress = this.progressByTicket()[ticketCode];
    return progress
      ? new Set(progress.stamps.filter((s) => s.visited).map((s) => s.checkpointId))
      : null;
  }

  copyTicketCode(code: string): void {
    navigator.clipboard?.writeText(code).then(() => {
      this.copiedCode.set(code);
      setTimeout(() => this.copiedCode.set(null), 2000);
    });
  }

  // Event Creation
  openCreateModal(): void {
    this.createEventError.set('');
    this.coOrganizerEmails.set([]);
    const now = new Date();
    const start = new Date(now.getTime() + 60 * 60 * 1000);
    const end = new Date(now.getTime() + 4 * 60 * 60 * 1000);

    this.eventForm.reset({
      name: '',
      description: '',
      venue: '',
      starts_at: toDateTimeLocalInput(start.toISOString()),
      ends_at: toDateTimeLocalInput(end.toISOString()),
      capacity: 100,
      allow_walk_ins: false,
      is_private: false,
      require_student_id: false,
    });
    this.isCreateModalOpen.set(true);
  }

  addCoOrganizerEmail(input: HTMLInputElement): void {
    const email = (input.value || '').trim().toLowerCase();
    if (!email) return;
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(email)) {
      this.createEventError.set('Please enter a valid email address for the co-organizer.');
      return;
    }
    const current = this.coOrganizerEmails();
    if (!current.includes(email)) {
      this.coOrganizerEmails.set([...current, email]);
    }
    input.value = '';
    this.createEventError.set('');
  }

  removeCoOrganizerEmail(index: number): void {
    const list = [...this.coOrganizerEmails()];
    list.splice(index, 1);
    this.coOrganizerEmails.set(list);
  }

  closeCreateModal(): void {
    this.isCreateModalOpen.set(false);
  }

  onWizardSaved(created: OrganizerEvent): void {
    this.closeCreateModal();
    this.organizerService.loadEvents().subscribe({ error: () => undefined });
    this.router.navigate(['/organizer/events', created.id, 'overview']);
  }

  onSubmitCreateEvent(): void {
    if (this.eventForm.invalid) {
      this.eventForm.markAllAsTouched();
      return;
    }

    const val = this.eventForm.getRawValue();
    const startDate = new Date(val.starts_at);
    const endDate = new Date(val.ends_at);

    if (endDate <= startDate) {
      this.createEventError.set('End time must be after the start time.');
      return;
    }

    this.isSubmittingEvent.set(true);
    this.createEventError.set('');

    this.organizerService
      .createEvent({
        name: val.name.trim(),
        description: val.description.trim() || '',
        venue: val.venue.trim(),
        starts_at: startDate.toISOString(),
        ends_at: endDate.toISOString(),
        capacity: Number(val.capacity) || 100,
        allow_walk_ins: val.allow_walk_ins,
        is_private: val.is_private,
        require_student_id: val.require_student_id,
        organizerEmails: this.coOrganizerEmails(),
      })
      .subscribe({
        next: (created) => {
          this.isSubmittingEvent.set(false);
          this.closeCreateModal();
          this.router.navigate(['/organizer/events', created.id, 'overview']);
        },
        error: (err) => {
          this.isSubmittingEvent.set(false);
          this.createEventError.set(err?.error?.message || 'Failed to create event. Please try again.');
        },
      });
  }

  launchScanner(eventId: string): void {
    this.router.navigate(['/staff/scanner'], { queryParams: { eventId } });
  }
}
