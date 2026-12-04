import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { EventDetailsComponent, EventDetail } from './event-details.component';
import { AuthService } from '../../../core/auth/auth.service';
import { CertificateService } from '../../../core/certificates/certificate.service';
import { environment } from '../../../../environments/environment';

const mockEvent: EventDetail = {
  id: 'evt-devcon-manila-2026',
  slug: 'devcon-manila-2026',
  title: 'DevCon Manila 2026',
  description: 'The largest developer conference connecting tech innovators.',
  category: 'CONFERENCE',
  categoryLabel: 'Conference',
  tags: ['Keynote', 'Cloud'],
  dateLabel: 'Sep 24, 2026',
  timeLabel: '09:00 AM - 06:00 PM',
  venue: 'SMX Convention Center, Mall of Asia',
  spotsTotal: 500,
  spotsTaken: 42,
  status: 'OPEN',
  statusLabel: 'Registration Open',
  organizerName: 'DevCon Philippines',
  organizerId: 'usr-org',
  staffIds: [],
  registeredUserIds: ['user-123'],
  durationDays: 3,
  durationLabel: '3 Days',
  checkpointMode: 'Multi-stop Checks',
  scheduleDateLabel: 'September 24',
  bannerImageUrl: 'https://example.com/banner.jpg',
  schedule: [
    {
      id: 'sch-1',
      time: '09:00 AM',
      title: 'Opening Plenary',
      description: 'Keynote on tech communities in the Philippines',
      type: 'KEYNOTE',
      location: 'Function Room 1-3',
    },
    {
      id: 'sch-2',
      time: '10:30 AM',
      title: 'AI/ML Breakout',
      description: 'Deploying production grade LLMs',
      type: 'SESSION',
      location: 'Function Room 4',
    },
  ],
  speakers: [
    {
      id: 'spk-1',
      name: 'John Doe',
      role: 'Head of Product',
      company: 'DevCon PH',
    },
    {
      id: 'spk-2',
      name: 'Jane Smith',
      role: 'UX Research Lead',
      company: 'Studio Craft',
    },
  ],
};

describe('EventDetailsComponent', () => {
  let component: EventDetailsComponent;
  let fixture: ComponentFixture<EventDetailsComponent>;
  let httpTesting: HttpTestingController;
  let authServiceSpy: any;
  let certificateServiceSpy: any;

  beforeEach(async () => {
    authServiceSpy = {
      user: () => null,
      isAuthenticated: () => false,
      getProfiles: () => of([]),
      saveProfile: () => of({ id: 'p1', profileName: 'Test', fullName: 'Test', studentId: '123' }),
    };
    certificateServiceSpy = {
      getMyCertificateForEvent: () =>
        of({
          state: 'IN_PROGRESS',
          eventId: 'evt-devcon-manila-2026',
          eventName: 'DevCon Manila 2026',
          templateActive: true,
          certification: {
            requiredVisitedCount: 1,
            requiredTotalCount: 2,
            requiredPercent: 50,
            hasRequiredBooths: true,
            eligible: false,
          },
          certificate: null,
          message: 'Complete all required certification booths.',
        }),
      retryMyCertificateForEvent: () =>
        of({
          state: 'READY',
          eventId: 'evt-devcon-manila-2026',
          eventName: 'DevCon Manila 2026',
          templateActive: true,
          certification: {
            requiredVisitedCount: 2,
            requiredTotalCount: 2,
            requiredPercent: 100,
            hasRequiredBooths: true,
            eligible: true,
          },
          certificate: {
            id: 'cert-1',
            certificateCode: 'CERT-2026-ABC123',
            eventId: 'evt-devcon-manila-2026',
            eventName: 'DevCon Manila 2026',
            eventDateText: 'Sep 24, 2026',
            attendeeName: 'Alex Martin',
            issuedAt: '2026-09-24T12:00:00Z',
            verificationUrl: 'http://localhost:4200/certificates/verify/CERT-2026-ABC123',
          },
          message: 'Your certificate is ready.',
        }),
      downloadCertificatePdf: () =>
        of(new Blob(['%PDF-1.4'], { type: 'application/pdf' })),
    };

    await TestBed.configureTestingModule({
      imports: [EventDetailsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of({
              get: (key: string) => (key === 'idOrSlug' ? 'devcon-manila-2026' : null),
            }),
            queryParamMap: of({
              get: (key: string) => null,
            }),
          },
        },
        { provide: AuthService, useValue: authServiceSpy },
        { provide: CertificateService, useValue: certificateServiceSpy },
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(EventDetailsComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('creates component and loads event details from API', () => {
    fixture.detectChanges();

    const req = httpTesting.expectOne(`${environment.apiUrl}/events/devcon-manila-2026`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: mockEvent });

    fixture.detectChanges();

    expect(component.isLoading()).toBe(false);
    expect(component.event()?.title).toBe('DevCon Manila 2026');
    expect(component.event()?.durationLabel).toBe('3 Days');
    expect(component.event()?.checkpointMode).toBe('Multi-stop Checks');

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.nav-event-title')?.textContent).toContain('DevCon Manila 2026');
    expect(compiled.querySelector('.hero-chips-bar')?.textContent).toContain('3 Days');
    expect(compiled.querySelector('.hero-chips-bar')?.textContent).toContain('Multi-stop Checks');
    expect(compiled.querySelector('.hero-chips-bar')?.textContent).toContain('500 Seats');
  });

  it('renders schedule timeline with time badges and session cards', () => {
    fixture.detectChanges();

    const req = httpTesting.expectOne(`${environment.apiUrl}/events/devcon-manila-2026`);
    req.flush({ success: true, data: mockEvent });

    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const timelineItems = compiled.querySelectorAll('.timeline-item');
    expect(timelineItems.length).toBe(2);

    expect(timelineItems[0].querySelector('.time-badge')?.textContent).toContain('09:00 AM');
    expect(timelineItems[0].querySelector('.timeline-card-title')?.textContent).toContain('Opening Plenary');
    expect(timelineItems[1].querySelector('.time-badge')?.textContent).toContain('10:30 AM');
    expect(timelineItems[1].querySelector('.timeline-card-title')?.textContent).toContain('AI/ML Breakout');
  });

  it('renders featured speakers with names and roles', () => {
    fixture.detectChanges();

    const req = httpTesting.expectOne(`${environment.apiUrl}/events/devcon-manila-2026`);
    req.flush({ success: true, data: mockEvent });

    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const speakerCards = compiled.querySelectorAll('.speaker-card');
    expect(speakerCards.length).toBe(2);

    expect(speakerCards[0].querySelector('.speaker-name')?.textContent).toContain('John Doe');
    expect(speakerCards[0].querySelector('.speaker-role')?.textContent).toContain('Head of Product · DevCon PH');
    expect(speakerCards[1].querySelector('.speaker-name')?.textContent).toContain('Jane Smith');
  });

  it('shows RSVP button when attendee is not registered', () => {
    fixture.detectChanges();

    const req = httpTesting.expectOne(`${environment.apiUrl}/events/devcon-manila-2026`);
    req.flush({ success: true, data: mockEvent });

    fixture.detectChanges();

    expect(component.isRegistered()).toBe(false);

    const compiled = fixture.nativeElement as HTMLElement;
    const ctaBtn = compiled.querySelector('.btn-primary-cta');
    expect(ctaBtn?.textContent).toContain('RSVP for Event / Claim Pass');

    component.openRsvpModal();
    fixture.detectChanges();
    expect(component.isRsvpOpen()).toBe(true);
  });

  it('shows View Ticket Pass button when authenticated user is registered', () => {
    authServiceSpy.user = () => ({ id: 'user-123', email: 'attendee@test.com', fullName: 'Alex Martin', role: 'USER' });

    fixture.detectChanges();

    const req = httpTesting.expectOne(`${environment.apiUrl}/events/devcon-manila-2026`);
    req.flush({ success: true, data: mockEvent });

    fixture.detectChanges();

    expect(component.isRegistered()).toBe(true);

    const compiled = fixture.nativeElement as HTMLElement;
    const ctaBtn = compiled.querySelector('.btn-already-registered');
    expect(ctaBtn).toBeTruthy();
    expect(ctaBtn?.textContent).toContain('View Ticket Pass');
  });

  it('renders per-user progress report when authenticated and progress is loaded', () => {
    authServiceSpy.user = () => ({ id: 'user-123', email: 'attendee@test.com', fullName: 'Alex Martin', role: 'USER' });
    authServiceSpy.isAuthenticated = () => true;

    fixture.detectChanges();

    httpTesting.expectOne(`${environment.apiUrl}/events/devcon-manila-2026`).flush({ success: true, data: mockEvent });

    const progressReq = httpTesting.expectOne(`${environment.apiUrl}/registrations/event/evt-devcon-manila-2026/progress`);
    progressReq.flush({
      success: true,
      data: {
        ticketCode: 'CHK-2026-9812A',
        eventId: 'evt-devcon-manila-2026',
        eventName: 'DevCon Manila 2026',
        visitedCount: 2,
        totalCount: 4,
        percent: 50,
        completed: false,
        stamps: [
          {
            checkpointId: 'chk-1',
            name: 'Booth 1',
            location: 'Hall A',
            type: 'BOOTH',
            parentId: null,
            visited: true,
            firstVisitedAt: '2026-09-24T10:00:00Z',
          },
          {
            checkpointId: 'chk-2',
            name: 'Booth 2',
            location: 'Hall B',
            type: 'BOOTH',
            parentId: null,
            visited: false,
            firstVisitedAt: null,
          },
        ],
      },
    });

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    // "YOUR ATTENDANCE PROGRESS" is removed in favor of only the Digital Stamp Card
    expect(el.querySelector('#user_progress_section')).toBeNull();

    const passportSection = el.querySelector('#event_passport_section');
    expect(passportSection).toBeTruthy();
    expect(passportSection?.textContent).toContain('DIGITAL STAMP CARD');
    expect(passportSection?.textContent).toContain('50%');
    expect(passportSection?.textContent).toContain('2 of 4 booths visited');
    // Registered attendees immediately see the full booth sections without ?passport=true
    expect(passportSection?.querySelector('.stamp-grid')).toBeTruthy();
    expect(passportSection?.textContent).toContain('Booth 1');
    expect(passportSection?.textContent).toContain('Booth 2');
  });

  it('shows all configured event booths separated into Required and Optional immediately after RSVP', () => {
    authServiceSpy.user = () => ({ id: 'user-123', email: 'attendee@test.com', fullName: 'Alex Martin', role: 'USER' });
    authServiceSpy.isAuthenticated = () => true;

    const eventWithBooths: EventDetail = {
      ...mockEvent,
      checkpoints: [
        {
          id: 'gate-1',
          name: 'Main Gate',
          location: 'Lobby',
          type: 'MAIN_ENTRY',
          parentId: null,
          allowMultipleScans: false,
          requireMainEntry: false,
          requiredForCertification: false,
        },
        {
          id: 'b-req',
          name: 'AI Lab Booth',
          location: 'Hall B',
          type: 'BOOTH',
          parentId: null,
          allowMultipleScans: true,
          requireMainEntry: false,
          requiredForCertification: true,
        },
        {
          id: 'b-opt',
          name: 'Photo Wall',
          location: 'Hall C',
          type: 'BOOTH',
          parentId: null,
          allowMultipleScans: true,
          requireMainEntry: false,
          requiredForCertification: false,
        },
      ],
    };

    fixture.detectChanges();
    httpTesting.expectOne(`${environment.apiUrl}/events/devcon-manila-2026`).flush({ success: true, data: eventWithBooths });
    httpTesting.expectOne(`${environment.apiUrl}/registrations/event/evt-devcon-manila-2026/progress`).flush({
      success: true,
      data: {
        ticketCode: 'CHK-2026-9812A',
        eventId: 'evt-devcon-manila-2026',
        eventName: 'DevCon Manila 2026',
        visitedCount: 0,
        totalCount: 2,
        percent: 0,
        completed: false,
        certification: {
          requiredVisitedCount: 0,
          requiredTotalCount: 1,
          requiredPercent: 0,
          hasRequiredBooths: true,
          eligible: false,
        },
        stamps: [],
      },
    });

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const reqSection = el.querySelector('.passport-group--required');
    const optSection = el.querySelector('.passport-group--optional');
    expect(reqSection?.textContent).toContain('AI Lab Booth');
    expect(reqSection?.textContent).toContain('Hall B');
    expect(reqSection?.textContent).toContain('Pending');
    expect(optSection?.textContent).toContain('Photo Wall');
    expect(optSection?.textContent).toContain('Hall C');
    // Main entry gate must not appear as a passport booth
    expect(el.querySelector('#event_passport_section')?.textContent).not.toContain('Main Gate');
  });

  it('shows clean empty state when an event has no configured booths, and error state on failure', () => {
    authServiceSpy.user = () => ({ id: 'user-123', email: 'attendee@test.com', fullName: 'Alex Martin', role: 'USER' });
    authServiceSpy.isAuthenticated = () => true;

    fixture.detectChanges();
    httpTesting.expectOne(`${environment.apiUrl}/events/devcon-manila-2026`).flush({
      success: true,
      data: { ...mockEvent, checkpoints: [] },
    });
    httpTesting.expectOne(`${environment.apiUrl}/registrations/event/evt-devcon-manila-2026/progress`).flush({
      success: true,
      data: {
        ticketCode: 'CHK-2026-9812A',
        eventId: 'evt-devcon-manila-2026',
        eventName: 'DevCon Manila 2026',
        visitedCount: 0,
        totalCount: 0,
        percent: 0,
        completed: false,
        certification: {
          requiredVisitedCount: 0,
          requiredTotalCount: 0,
          requiredPercent: 100,
          hasRequiredBooths: false,
          eligible: true,
        },
        stamps: [],
      },
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('#event_passport_section')?.textContent).toContain(
      'No booths or activity stations have been added to this event yet.',
    );

    // Trigger reload and simulate API error
    component.loadUserProgress('evt-devcon-manila-2026');
    fixture.detectChanges();
    httpTesting
      .expectOne(`${environment.apiUrl}/registrations/event/evt-devcon-manila-2026/progress`)
      .flush('Server error', { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();

    expect(el.querySelector('#event_passport_section')?.textContent).toContain(
      'Unable to load booth progress right now.',
    );
  });

  it('renders Event Passport section when showPassport input is true', () => {
    authServiceSpy.user = () => ({ id: 'user-123', email: 'attendee@test.com', fullName: 'Alex Martin', role: 'USER' });
    authServiceSpy.isAuthenticated = () => true;
    fixture.componentRef.setInput('showPassport', true);

    fixture.detectChanges();

    httpTesting.expectOne(`${environment.apiUrl}/events/devcon-manila-2026`).flush({ success: true, data: mockEvent });
    httpTesting.expectOne(`${environment.apiUrl}/registrations/event/evt-devcon-manila-2026/progress`).flush({
      success: true,
      data: {
        ticketCode: 'CHK-2026-9812A',
        eventId: 'evt-devcon-manila-2026',
        eventName: 'DevCon Manila 2026',
        visitedCount: 1,
        totalCount: 2,
        percent: 50,
        completed: false,
        stamps: [
          {
            checkpointId: 'chk-1',
            name: 'Booth 1',
            location: 'Hall A',
            type: 'BOOTH',
            parentId: null,
            visited: true,
            firstVisitedAt: '2026-09-24T10:00:00Z',
          },
        ],
      },
    });

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const passportSection = el.querySelector('#event_passport_section');
    expect(passportSection).toBeTruthy();
    expect(passportSection?.textContent).toContain('Event Passport');
    expect(passportSection?.textContent).toContain('Ticket #CHK-2026-9812A');
    expect(passportSection?.querySelector('.stamp-grid')).toBeTruthy();
    expect(passportSection?.textContent).toContain('Booth 1');
  });

  it('preview mode loads the given event and disables navigation and registration', () => {
    fixture.componentRef.setInput('previewEventId', 'evt-devcon-manila-2026');
    fixture.detectChanges();

    httpTesting
      .expectOne(`${environment.apiUrl}/events/evt-devcon-manila-2026`)
      .flush({ success: true, data: mockEvent });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.classList).toContain('is-preview');
    expect(el.querySelector('.event-breadcrumb-bar')).toBeNull();
    expect(el.querySelector('.mobile-fixed-bottom-bar')).toBeNull();
    expect(el.querySelector<HTMLButtonElement>('.sidebar-cta-wrap button')?.disabled).toBe(true);

    component.openRsvpModal();
    expect(component.isRsvpOpen()).toBe(false);
  });

  it('renders event tags in the About section and omits separator when speaker company is blank', () => {
    fixture.detectChanges();

    httpTesting
      .expectOne(`${environment.apiUrl}/events/devcon-manila-2026`)
      .flush({
        success: true,
        data: {
          ...mockEvent,
          speakers: [{ id: 'spk-solo', name: 'Solo Speaker', role: 'Organizer', company: '' }],
          checkpoints: [
            {
              id: 'chk-b1',
              name: 'Cloud Expo Booth',
              location: 'Hall A',
              type: 'BOOTH',
              allowMultipleScans: true,
              requireMainEntry: true,
              parentId: null,
            },
            {
              id: 'chk-b2',
              name: 'Demo Pod',
              location: 'Pod 1',
              type: 'BOOTH',
              allowMultipleScans: true,
              requireMainEntry: true,
              parentId: 'chk-b1',
            },
          ],
        },
      });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const tags = Array.from(el.querySelectorAll('.detail-tag-chip')).map((t) => t.textContent?.trim());
    expect(tags).toEqual(['#Keynote', '#Cloud']);
    expect(el.querySelector('.speaker-role')?.textContent?.trim()).toBe('Organizer');
    expect(el.textContent).toContain('Cloud Expo Booth');
    expect(el.textContent).toContain('Demo Pod');
    expect(el.textContent).toContain('Requires gate entry');
  });

  it('opens the certificate viewer on the event page from the celebration dialog and replays after IN_PROGRESS', async () => {
    const key = 'celebrated-cert-evt-devcon-manila-2026';
    localStorage.setItem(key, '1');

    authServiceSpy.user = () => ({
      id: 'user-123',
      email: 'attendee@test.com',
      fullName: 'Alex Martin',
      role: 'USER',
    });
    authServiceSpy.isAuthenticated = () => true;

    fixture.detectChanges();

    httpTesting
      .expectOne(`${environment.apiUrl}/events/devcon-manila-2026`)
      .flush({ success: true, data: mockEvent });
    httpTesting
      .expectOne(`${environment.apiUrl}/registrations/event/evt-devcon-manila-2026/progress`)
      .flush({
        success: true,
        data: {
          ticketCode: 'CHK-2026-9812A',
          eventId: 'evt-devcon-manila-2026',
          eventName: 'DevCon Manila 2026',
          visitedCount: 1,
          totalCount: 2,
          percent: 50,
          completed: false,
          stamps: [],
        },
      });
    fixture.detectChanges();

    // IN_PROGRESS clears the celebration flag so it replays once re-earned
    expect(localStorage.getItem(key)).toBeNull();
    expect(component.celebration()).toBe(false);

    // Re-earning the certificate opens the celebration dialog
    component.retryCertificate();
    fixture.detectChanges();
    expect(component.celebration()).toBe(true);
    expect(localStorage.getItem(key)).toBe('1');

    const el = fixture.nativeElement as HTMLElement;
    const passportEl = el.querySelector('#event_passport_section') as HTMLElement | null;
    expect(passportEl).toBeTruthy();
    const scrollSpy = vi.fn();
    if (passportEl) {
      passportEl.scrollIntoView = scrollSpy;
    }

    const viewBtn = el.querySelector<HTMLButtonElement>('app-celebration-dialog .btn-primary');
    expect(viewBtn?.textContent?.trim()).toBe('View my certificate');
    viewBtn?.click();
    fixture.detectChanges();

    expect(component.celebration()).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 10));
    fixture.detectChanges();

    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(el.querySelector('.cert-modal-backdrop')).toBeTruthy();
    expect(el.querySelector('#cert-viewer-title')?.textContent).toContain('DevCon Manila 2026');
    localStorage.removeItem(key);
  });

  it('links "View in My Tickets" to /hub after RSVP confirmation', () => {
    fixture.detectChanges();
    httpTesting
      .expectOne(`${environment.apiUrl}/events/devcon-manila-2026`)
      .flush({ success: true, data: mockEvent });

    component.openRsvpModal();
    component.rsvpSuccess.set({
      ticketCode: 'CHK-2026-NEW',
      attendeeName: 'Alex Martin',
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const ticketsLink = el.querySelector<HTMLAnchorElement>('.rsvp-success-view .success-actions a');
    expect(ticketsLink?.textContent).toContain('View in My Tickets');
    expect(ticketsLink?.getAttribute('href')).toBe('/hub');
  });
});
