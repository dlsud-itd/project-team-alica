import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HubComponent } from './hub.component';
import { AttendeeRsvpService } from '../../core/attendee/attendee-rsvp.service';
import { OrganizerEventsService } from '../../core/organizer/organizer-events.service';
import { OrganizerEvent } from '../../core/organizer/organizer.models';
import { ScannerApi } from '../../core/staff/scanner-api';
import { AuthService } from '../../core/auth/auth.service';
import { AttendeeRsvp } from '../../core/attendee/attendee-rsvp.models';
import { TicketQrService } from '../../core/tickets/ticket-qr.service';

describe('HubComponent', () => {
  let component: HubComponent;
  let fixture: ComponentFixture<HubComponent>;
  let rsvpService: AttendeeRsvpService;
  let organizerService: OrganizerEventsService;
  let scannerApi: ScannerApi;
  let authService: AuthService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HubComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    rsvpService = TestBed.inject(AttendeeRsvpService);
    organizerService = TestBed.inject(OrganizerEventsService);
    scannerApi = TestBed.inject(ScannerApi);
    authService = TestBed.inject(AuthService);

    authService.setSession(
      {
        id: 'u-1',
        email: 'user@dlsud.edu.ph',
        fullName: 'Juan Dela Cruz',
        role: 'USER',
      },
      'token',
    );

    vi.spyOn(rsvpService, 'loadMyRsvps').mockReturnValue(of([]));
    vi.spyOn(organizerService, 'loadEvents').mockReturnValue(of([]));
    vi.spyOn(scannerApi, 'getMyCheckpoints').mockReturnValue(of([]));

    fixture = TestBed.createComponent(HubComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the hub component', () => {
    expect(component).toBeTruthy();
  });

  it('defaults to the attending tab', () => {
    expect(component.activeTab()).toBe('attending');
  });

  it('switches tabs cleanly', () => {
    component.setTab('organizing');
    expect(component.activeTab()).toBe('organizing');

    component.setTab('staffing');
    expect(component.activeTab()).toBe('staffing');

    component.setTab('attending');
    expect(component.activeTab()).toBe('attending');
  });

  it('opens and closes the create event modal', () => {
    expect(component.isCreateModalOpen()).toBe(false);
    component.openCreateModal();
    expect(component.isCreateModalOpen()).toBe(true);
    component.closeCreateModal();
    expect(component.isCreateModalOpen()).toBe(false);
  });

  it('handles wizard saved event and navigates to event overview', () => {
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component.openCreateModal();
    expect(component.isCreateModalOpen()).toBe(true);

    component.onWizardSaved({ id: 'evt-created' } as OrganizerEvent);
    expect(component.isCreateModalOpen()).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(['/organizer/events', 'evt-created', 'overview']);
  });

  it('does not display the staffing tab button for normal users with no assignments', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const tabButtons = compiled.querySelectorAll('.tab-btn');
    const tabTexts = Array.from(tabButtons).map((btn) => btn.textContent);
    expect(tabTexts.some((text) => text?.includes('Staffing'))).toBe(false);
  });

  it('displays the staffing tab button when user has assigned checkpoints', () => {
    component.assignedCheckpoints.set([
      {
        id: 'chk-1',
        name: 'Gate 1',
        location: 'North',
        type: 'MAIN_ENTRY',
        allowMultipleScans: false,
        requireMainEntry: false,
        eventId: 'evt-1',
        eventName: 'Tech Summit',
      },
    ]);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const tabButtons = compiled.querySelectorAll('.tab-btn');
    const tabTexts = Array.from(tabButtons).map((btn) => btn.textContent);
    expect(tabTexts.some((text) => text?.includes('Staffing'))).toBe(true);
  });

  it('groups assigned stations by event and launches the scanner for that event', () => {
    const base = { location: null, type: 'BOOTH' as const, allowMultipleScans: false, requireMainEntry: false };
    component.assignedCheckpoints.set([
      { ...base, id: 'a', name: 'Gate', eventId: 'evt-1', eventName: 'Tech Summit' },
      { ...base, id: 'b', name: 'Booth', eventId: 'evt-2', eventName: 'Art Fair' },
      { ...base, id: 'c', name: 'Desk', eventId: 'evt-1', eventName: 'Tech Summit' },
    ]);
    expect(component.staffingEvents().map((e) => [e.eventName, e.stations.map((s) => s.id)])).toEqual([
      ['Tech Summit', ['a', 'c']],
      ['Art Fair', ['b']],
    ]);
    expect(component.staffingCount()).toBe(2);

    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component.launchScanner('evt-1');
    expect(nav).toHaveBeenCalledWith(['/staff/scanner'], { queryParams: { eventId: 'evt-1' } });
  });

  describe('organized event review notes', () => {
    const baseEvent: OrganizerEvent = {
      id: 'evt-1',
      organizer_id: 'u-1',
      name: 'Org Fair',
      starts_at: '2099-12-01T09:00:00Z',
      ends_at: '2099-12-01T17:00:00Z',
      venue: 'Gym',
      registrations_count: 0,
      capacity: 100,
      status: 'Upcoming',
      description: '',
      allow_walk_ins: false,
      approval_status: 'Pending',
      reviewed_at: null,
      submitted_at: '2026-11-14T00:00:00Z',
      is_private: false,
    };

    const renderOrganizing = (event: OrganizerEvent): HTMLElement | null => {
      (organizerService as unknown as { eventState: { set(v: OrganizerEvent[]): void } }).eventState.set([event]);
      component.setTab('organizing');
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('.review-note');
    };

    it('tells the organizer a public event is waiting for review', () => {
      const note = renderOrganizing(baseEvent);
      expect(note?.textContent).toContain('Waiting for admin review');
    });

    it('shows the admin rejection status', () => {
      const note = renderOrganizing({
        ...baseEvent,
        approval_status: 'Rejected',
        reviewed_at: '2026-11-14T08:00:00Z',
      });
      expect(note?.getAttribute('data-status')).toBe('Rejected');
      expect(note?.textContent).toContain('Rejected by admin');
    });

    it('renders Resubmit and Delete actions (and hides Guests/Scanner) for rejected events', () => {
      const rejectedEvent: OrganizerEvent = {
        ...baseEvent,
        approval_status: 'Rejected',
        reviewed_at: '2026-11-14T08:00:00Z',
      };
      renderOrganizing(rejectedEvent);
      const compiled = fixture.nativeElement as HTMLElement;
      const actionsText = compiled.querySelector('.organizer-card .card-actions')?.textContent ?? '';
      expect(actionsText).toContain('Workspace');
      expect(actionsText).toContain('Resubmit');
      expect(actionsText).toContain('Delete');
      expect(actionsText).not.toContain('Guests');
      expect(actionsText).not.toContain('Scanner');

      const resubmitSpy = vi
        .spyOn(organizerService, 'resubmitEvent')
        .mockReturnValue(of({ ...rejectedEvent, approval_status: 'Pending' }));
      (compiled.querySelector('.btn-resubmit') as HTMLButtonElement).click();
      expect(resubmitSpy).toHaveBeenCalledWith('evt-1');

      const deleteSpy = vi.spyOn(organizerService, 'deleteEvent').mockReturnValue(of(undefined));
      component.openDeleteEvent(rejectedEvent);
      fixture.detectChanges();
      expect(compiled.querySelector('#delete-event-title')?.textContent).toContain('Delete Event');
      component.confirmDeleteEvent();
      expect(deleteSpy).toHaveBeenCalledWith('evt-1');
    });

    it('shows nothing for an approved event without notes', () => {
      const note = renderOrganizing({ ...baseEvent, approval_status: 'Approved' });
      expect(note).toBeNull();
    });
  });

  it('manages co-organizers during event creation', () => {
    component.openCreateModal();
    const mockInput = { value: 'coorg@dlsud.edu.ph' } as HTMLInputElement;

    component.addCoOrganizerEmail(mockInput);
    expect(component.coOrganizerEmails()).toEqual(['coorg@dlsud.edu.ph']);
    expect(mockInput.value).toBe('');

    // reject duplicate
    mockInput.value = 'coorg@dlsud.edu.ph';
    component.addCoOrganizerEmail(mockInput);
    expect(component.coOrganizerEmails().length).toBe(1);

    // reject invalid
    mockInput.value = 'invalid-email';
    component.addCoOrganizerEmail(mockInput);
    expect(component.createEventError()).toContain('valid email');
    expect(component.coOrganizerEmails().length).toBe(1);

    // remove
    component.removeCoOrganizerEmail(0);
    expect(component.coOrganizerEmails().length).toBe(0);
  });

  it('renders the pass QR with the shared ticket renderer, matching Full Details', async () => {
    const rsvp = {
      ticketCode: 'CHK-0F3A9C2E-1B7D-4E2A-9C1F-6D8E2A4B7C90',
      qrPayload: 'CHK-0F3A9C2E-1B7D-4E2A-9C1F-6D8E2A4B7C90',
      status: 'Registered',
      eventName: 'Tech Summit',
    } as AttendeeRsvp;

    component.openQrPass(rsvp);
    await vi.waitFor(() => expect(component.qrLoading()).toBe(false));

    // /profile/:ticketCode renders through the same service from the same payload.
    const expected = await TestBed.inject(TicketQrService).toDataUrl({
      ticketCode: rsvp.ticketCode,
      qrPayload: rsvp.qrPayload,
    });
    expect(component.qrDataUrl()).toBe(expected);
  });

  it('does not render any git merge conflict markers in the template', () => {
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toContain('<<<<<<<');
    expect(text).not.toContain('>>>>>>>');
  });

  it('shows error alerts with retry actions instead of empty states when requests fail', () => {
    const rsvpErrSpy = (rsvpService as unknown as { error: { set(v: string): void } }).error;
    rsvpErrSpy.set('Unable to load reservations.');
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.error-state')?.textContent).toContain('Could not load your reservations');
    expect(compiled.textContent).not.toContain('No event reservations yet');

    const orgErrSpy = (organizerService as unknown as { error: { set(v: string): void } }).error;
    orgErrSpy.set('Unable to load organizer events.');
    component.setTab('organizing');
    fixture.detectChanges();
    expect(compiled.querySelector('.error-state')?.textContent).toContain('Could not load your organized events');
    expect(compiled.textContent).not.toContain('You have not created any events');

    const loadOrgSpy = vi.spyOn(organizerService, 'loadEvents').mockReturnValue(of([]));
    (compiled.querySelector('.error-state button') as HTMLButtonElement).click();
    expect(loadOrgSpy).toHaveBeenCalled();

    vi.spyOn(scannerApi, 'getMyCheckpoints').mockReturnValue(throwError(() => new Error('fail')));
    authService.setSession(
      { id: 'admin-1', email: 'admin@dlsud.edu.ph', fullName: 'Admin', role: 'ADMIN' },
      'token',
    );
    component.loadStaffingCheckpoints();
    component.setTab('staffing');
    fixture.detectChanges();
    expect(compiled.querySelector('.error-state')?.textContent).toContain('Could not load your assigned stations');
  });

  it('filters attending RSVPs by search, category, and status', () => {
    const rsvpState = (rsvpService as unknown as { rsvpState: { set(v: unknown[]): void } }).rsvpState;
    rsvpState.set([
      {
        ticketId: 't1',
        ticketCode: 'CHK-111',
        qrPayload: 'CHK-111',
        ticketType: 'STUDENT',
        status: 'Registered',
        registeredAt: '2026-10-01T00:00:00Z',
        firstScannedAt: null,
        eventId: 'e1',
        eventName: 'AI Summit',
        eventSlug: 'ai-summit',
        venue: 'Hall A',
        startsAt: '2027-05-01T09:00:00Z',
        endsAt: '2027-05-01T17:00:00Z',
        category: 'CONFERENCE',
        categoryLabel: 'Conference',
        description: '',
      },
      {
        ticketId: 't2',
        ticketCode: 'CHK-222',
        qrPayload: 'CHK-222',
        ticketType: 'STUDENT',
        status: 'Checked In',
        registeredAt: '2026-10-01T00:00:00Z',
        firstScannedAt: '2027-05-02T09:00:00Z',
        eventId: 'e2',
        eventName: 'Design Workshop',
        eventSlug: 'design-workshop',
        venue: 'Lab B',
        startsAt: '2027-05-02T09:00:00Z',
        endsAt: '2027-05-02T17:00:00Z',
        category: 'WORKSHOP',
        categoryLabel: 'Workshop',
        description: '',
      },
    ]);

    expect(component.filteredUpcomingRsvps().length).toBe(2);

    component.attendingSearch.set('CHK-222');
    expect(component.filteredUpcomingRsvps().map((r) => r.ticketCode)).toEqual(['CHK-222']);

    component.resetAttendingFilters();
    component.attendingCategory.set('Conference');
    expect(component.filteredUpcomingRsvps().map((r) => r.eventId)).toEqual(['e1']);

    component.resetAttendingFilters();
    component.attendingStatus.set('Checked In');
    expect(component.filteredUpcomingRsvps().map((r) => r.eventId)).toEqual(['e2']);
  });

  it('filters organized events by search, approval status, and visibility', () => {
    const orgState = (organizerService as unknown as { eventState: { set(v: unknown[]): void } }).eventState;
    orgState.set([
      {
        id: 'org-1',
        name: 'Public Hackathon',
        description: 'Build apps',
        venue: 'Gym',
        starts_at: '2027-06-01T09:00:00Z',
        ends_at: '2027-06-01T17:00:00Z',
        capacity: 100,
        registrations_count: 10,
        allow_walk_ins: false,
        is_private: false,
        approval_status: 'Approved',
      },
      {
        id: 'org-2',
        name: 'Private Meetup',
        description: 'Team sync',
        venue: 'Room 202',
        starts_at: '2027-06-02T09:00:00Z',
        ends_at: '2027-06-02T17:00:00Z',
        capacity: 30,
        registrations_count: 5,
        allow_walk_ins: false,
        is_private: true,
        approval_status: 'Pending',
      },
    ]);

    expect(component.filteredUpcomingOrganized().length).toBe(2);

    component.organizingSearch.set('Room 202');
    expect(component.filteredUpcomingOrganized().map((e) => e.id)).toEqual(['org-2']);

    component.resetOrganizingFilters();
    component.organizingStatus.set('Approved');
    expect(component.filteredUpcomingOrganized().map((e) => e.id)).toEqual(['org-1']);

    component.resetOrganizingFilters();
    component.organizingVisibility.set('PRIVATE');
    expect(component.filteredUpcomingOrganized().map((e) => e.id)).toEqual(['org-2']);
  });

  it('sorts, paginates, and separates archived staffing events', () => {
    const stations = Array.from({ length: 7 }, (_, i) => ({
      id: `chk-${i + 1}`,
      name: `Station ${i + 1}`,
      location: `Hall ${i + 1}`,
      type: 'BOOTH' as const,
      allowMultipleScans: false,
      requireMainEntry: false,
      eventId: `evt-staff-${i + 1}`,
      eventName: `Event ${String.fromCharCode(71 - i)}`, // G, F, E, D, C, B, A
      eventStartsAt: `2027-07-0${i + 1}T09:00:00Z`,
      eventEndsAt: `2027-07-0${i + 1}T17:00:00Z`,
      eventArchivedAt: null as string | null,
    }));

    // Add an archived event and an extra station on Event G
    stations.push(
      {
        id: 'chk-extra',
        name: 'Extra Booth',
        location: 'Hall 1',
        type: 'BOOTH' as const,
        allowMultipleScans: false,
        requireMainEntry: false,
        eventId: 'evt-staff-1',
        eventName: 'Event G',
        eventStartsAt: '2027-07-01T09:00:00Z',
        eventEndsAt: '2027-07-01T17:00:00Z',
        eventArchivedAt: null,
      },
      {
        id: 'chk-arch',
        name: 'Old Booth',
        location: 'Old Hall',
        type: 'BOOTH' as const,
        allowMultipleScans: false,
        requireMainEntry: false,
        eventId: 'evt-staff-archived',
        eventName: 'Archived Expo',
        eventStartsAt: '2025-01-01T09:00:00Z',
        eventEndsAt: '2025-01-01T17:00:00Z',
        eventArchivedAt: '2025-01-02T00:00:00Z',
      },
    );

    component.assignedCheckpoints.set(stations);

    // 7 active events, 1 archived
    expect(component.upcomingStaffing().length).toBe(7);
    expect(component.pastStaffing().map((e) => e.eventId)).toEqual(['evt-staff-archived']);

    // Pagination (pageSize = 6)
    expect(component.staffingTotalPages()).toBe(2);
    expect(component.paginatedStaffingEvents().length).toBe(6);
    component.nextStaffingPage();
    expect(component.staffingPage()).toBe(2);
    expect(component.paginatedStaffingEvents().length).toBe(1);

    // Sorting resets to page 1
    component.setStaffingSort('name-asc');
    expect(component.staffingPage()).toBe(1);
    expect(component.paginatedStaffingEvents()[0].eventName).toBe('Event A');

    component.setStaffingSort('stations-desc');
    expect(component.paginatedStaffingEvents()[0].eventId).toBe('evt-staff-1');
  });

  it('paginates attending and organizing lists and resets page on filter change', () => {
    const rsvpState = (rsvpService as unknown as { rsvpState: { set(v: unknown[]): void } }).rsvpState;
    rsvpState.set(
      Array.from({ length: 7 }, (_, i) => ({
        ticketId: `t-${i + 1}`,
        ticketCode: `CHK-${i + 1}`,
        qrPayload: `CHK-${i + 1}`,
        ticketType: 'STUDENT',
        status: 'Registered',
        registeredAt: '2026-10-01T00:00:00Z',
        firstScannedAt: null,
        eventId: `e-${i + 1}`,
        eventName: `Event ${i + 1}`,
        eventSlug: `event-${i + 1}`,
        venue: 'Hall',
        startsAt: `2027-08-0${i + 1}T09:00:00Z`,
        endsAt: `2027-08-0${i + 1}T17:00:00Z`,
        category: 'CONFERENCE',
        categoryLabel: 'Conference',
        description: '',
      })),
    );

    expect(component.attendingTotalPages()).toBe(2);
    expect(component.paginatedUpcomingRsvps().length).toBe(6);
    component.nextAttendingPage();
    expect(component.attendingPage()).toBe(2);
    expect(component.paginatedUpcomingRsvps().length).toBe(1);
    component.setAttendingSearch('Event 1');
    expect(component.attendingPage()).toBe(1);

    const orgState = (organizerService as unknown as { eventState: { set(v: unknown[]): void } }).eventState;
    orgState.set(
      Array.from({ length: 7 }, (_, i) => ({
        id: `org-${i + 1}`,
        name: `Organized ${i + 1}`,
        description: '',
        venue: 'Gym',
        starts_at: `2027-09-0${i + 1}T09:00:00Z`,
        ends_at: `2027-09-0${i + 1}T17:00:00Z`,
        capacity: 100,
        registrations_count: 0,
        allow_walk_ins: false,
        is_private: false,
        approval_status: 'Approved',
      })),
    );

    expect(component.organizingTotalPages()).toBe(2);
    expect(component.paginatedUpcomingOrganized().length).toBe(6);
    component.nextOrganizingPage();
    expect(component.organizingPage()).toBe(2);
    expect(component.paginatedUpcomingOrganized().length).toBe(1);
    component.setOrganizingStatus('Pending');
    expect(component.organizingPage()).toBe(1);
  });
});
