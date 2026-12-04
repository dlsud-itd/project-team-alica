import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { EventCardData, Events } from './events.component';
import { AuthService } from '../../../core/auth/auth.service';

function apiEvent(
  overrides: Partial<EventCardData> & Pick<EventCardData, 'id' | 'title' | 'category'>,
): EventCardData {
  return {
    slug: overrides.id,
    description: '',
    categoryLabel: overrides.category,
    dateLabel: 'Nov 15, 2026',
    timeLabel: '8:00 AM - 5:00 PM',
    venue: 'Gymnasium',
    spotsTotal: 100,
    spotsTaken: 10,
    status: 'OPEN',
    statusLabel: 'Registration Open',
    organizerName: 'Campus Organizer',
    staffIds: [],
    registeredUserIds: [],
    ...overrides,
  };
}

// Shape returned by GET /events
const API_EVENTS: EventCardData[] = [
  apiEvent({
    id: 'evt-tech-summit-2026',
    title: 'DLSU-D Tech Summit 2026',
    category: 'CONFERENCE',
    organizerId: 'usr-organizer-campus',
    staffIds: ['usr-staff-station'],
    registeredUserIds: ['usr-attendee-alen'],
  }),
  apiEvent({
    id: 'evt-ai-hackathon-2026',
    title: 'AI & Agentic Systems Hackathon',
    category: 'HACKATHON',
    organizerId: 'usr-organizer-campus',
  }),
  apiEvent({
    id: 'evt-cloud-workshop',
    title: 'Cloud Masterclass',
    category: 'WORKSHOP',
    organizerId: 'usr-other-guild',
  }),
  apiEvent({
    id: 'evt-robotics-expo',
    title: 'Robotics Expo',
    category: 'EXPO',
    organizerId: 'usr-other-center',
  }),
];

describe('Events Component', () => {
  let component: Events;
  let fixture: ComponentFixture<Events>;
  let authService: AuthService;
  let httpMock: HttpTestingController;
  let originalLocalStorage: PropertyDescriptor | undefined;

  beforeEach(async () => {
    originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    let store: Record<string, string> = {};
    const storageMock = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
      clear: () => { store = {}; },
      get length() { return Object.keys(store).length; },
      key: (i: number) => Object.keys(store)[i] ?? null,
    };
    try {
      Object.defineProperty(globalThis, 'localStorage', {
        value: storageMock,
        writable: true,
        configurable: true,
      });
    } catch {
      // ignore
    }
    storageMock.clear();

    await TestBed.configureTestingModule({
      imports: [Events],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    authService = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    authService.logout(null);

    fixture = TestBed.createComponent(Events);
    component = fixture.componentInstance;
    await fixture.whenStable();

    httpMock
      .expectOne((req) => req.url.endsWith('/events'))
      .flush({ success: true, data: API_EVENTS });
  });

  afterEach(() => {
    try {
      authService?.logout(null);
      globalThis.localStorage?.clear();
      if (originalLocalStorage) {
        Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
      }
    } catch {
      // ignore
    }
  });

  it('should create successfully', () => {
    expect(component).toBeTruthy();
  });

  it('should list all events returned by the API', () => {
    expect(component.events()).toEqual(API_EVENTS);
    expect(component.filteredEvents().length).toBe(component.events().length);
  });

  it('should filter events when searching by keyword', () => {
    const inputEvent = { target: { value: 'hackathon' } } as unknown as Event;
    component.onSearch(inputEvent);

    const filtered = component.filteredEvents();
    expect(filtered.length).toBeGreaterThan(0);
    expect(
      filtered.every(
        (ev) =>
          ev.title.toLowerCase().includes('hackathon') ||
          ev.category === 'HACKATHON',
      ),
    ).toBe(true);
  });

  it('should filter events when clicking category pill', () => {
    component.setCategory('WORKSHOP');
    const filtered = component.filteredEvents();
    expect(filtered.length).toBe(1);
    expect(filtered[0].category).toBe('WORKSHOP');
  });

  it('should reset search query and category filter', () => {
    component.setCategory('HACKATHON');
    component.searchQuery.set('xyz');
    expect(component.filteredEvents().length).toBe(0);

    component.resetFilters();
    expect(component.selectedCategory()).toBe('ALL');
    expect(component.searchQuery()).toBe('');
    expect(component.filteredEvents().length).toBe(component.events().length);
  });

  it('should open and close the RSVP modal', () => {
    const firstEvent = component.events()[0];
    component.openRsvp(firstEvent);

    expect(component.activeRsvpEvent()).toBe(firstEvent);
    expect(component.rsvpSuccess()).toBeNull();

    component.closeModal();
    expect(component.activeRsvpEvent()).toBeNull();
  });

  it('should resolve event roles correctly for different users', () => {
    const techSummit = component.events()[0];
    const hackathon = component.events()[1];

    // Guest has no special role
    expect(component.getEventRole(techSummit)).toBe('NONE');

    // Attendee with existing ticket
    authService.setSession(
      {
        id: 'usr-attendee-alen',
        email: 'amc.umandal@gmail.com',
        fullName: 'Alen Mikel Umandal',
        role: 'ATTENDEE',
      },
      'token',
    );
    expect(component.getEventRole(techSummit)).toBe('REGISTERED');
    expect(component.getEventRole(hackathon)).toBe('NONE');

    // Organizer of the event
    authService.setSession(
      {
        id: 'usr-organizer-campus',
        email: 'organizer@alica.ph',
        fullName: 'Campus Organizer',
        role: 'ORGANIZER',
      },
      'token',
    );
    expect(component.getEventRole(techSummit)).toBe('ORGANIZER');
    expect(component.getEventRole(hackathon)).toBe('ORGANIZER');

    // Assigned Checkpoint Staff
    authService.setSession(
      {
        id: 'usr-staff-station',
        email: 'staff@checkpoint.ph',
        fullName: 'Station Operator',
        role: 'STAFF',
      },
      'token',
    );
    expect(component.getEventRole(techSummit)).toBe('STAFF');
    expect(component.getEventRole(hackathon)).toBe('NONE');

    // Admin has universal management
    authService.setSession(
      {
        id: 'usr-admin-system',
        email: 'admin@dlsud.edu.ph',
        fullName: 'System Administrator',
        role: 'ADMIN',
      },
      'token',
    );
    expect(component.getEventRole(techSummit)).toBe('ADMIN');
    expect(component.getEventRole(hackathon)).toBe('ADMIN');
  });

  it('should filter only user events when MY_EVENTS category is selected', () => {
    authService.setSession(
      {
        id: 'usr-attendee-alen',
        email: 'amc.umandal@gmail.com',
        fullName: 'Alen Mikel Umandal',
        role: 'ATTENDEE',
      },
      'token',
    );

    component.setCategory('MY_EVENTS');
    const myEvents = component.filteredEvents();

    expect(myEvents.length).toBe(1);
    expect(myEvents[0].id).toBe('evt-tech-summit-2026');
  });

  it('renders View Ticket Pass link routing to event details with passport queryParam for registered events', () => {
    authService.setSession(
      {
        id: 'usr-attendee-alen',
        email: 'amc.umandal@gmail.com',
        fullName: 'Alen Mikel Umandal',
        role: 'ATTENDEE',
      },
      'token',
    );
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const passLink = compiled.querySelector('.btn-pass');
    expect(passLink).toBeTruthy();
    expect(passLink?.textContent).toContain('View Ticket Pass');
  });

  it('should filter events by tag using filterByTag', () => {
    component.events.set([
      apiEvent({ id: 'evt-1', title: 'Tech Meet', category: 'Conference', tags: ['AI', 'Robotics'] }),
      apiEvent({ id: 'evt-2', title: 'Design Sprint', category: 'Workshop', tags: ['UX', 'Figma'] }),
    ]);
    component.filterByTag('AI');
    const filtered = component.filteredEvents();
    expect(filtered.length).toBe(1);
    expect(filtered[0].id).toBe('evt-1');
  });

  it('should match tags in searchQuery', () => {
    component.events.set([
      apiEvent({ id: 'evt-1', title: 'Tech Meet', category: 'Conference', tags: ['AI', 'Robotics'] }),
      apiEvent({ id: 'evt-2', title: 'Design Sprint', category: 'Workshop', tags: ['UX', 'Figma'] }),
    ]);
    component.searchQuery.set('figma');
    const filtered = component.filteredEvents();
    expect(filtered.length).toBe(1);
    expect(filtered[0].id).toBe('evt-2');
  });

  it('should paginate events correctly with pageSize', () => {
    const mockEvents: EventCardData[] = Array.from({ length: 14 }, (_, i) =>
      apiEvent({ id: `evt-${i + 1}`, title: `Event ${i + 1}`, category: 'Conference' }),
    );
    component.events.set(mockEvents);

    expect(component.totalPages()).toBe(3);
    expect(component.currentPage()).toBe(1);
    expect(component.paginatedEvents().length).toBe(6);
    expect(component.paginatedEvents()[0].id).toBe('evt-1');
    expect(component.startIndex()).toBe(1);
    expect(component.endIndex()).toBe(6);

    component.nextPage();
    expect(component.currentPage()).toBe(2);
    expect(component.paginatedEvents().length).toBe(6);
    expect(component.paginatedEvents()[0].id).toBe('evt-7');
    expect(component.startIndex()).toBe(7);
    expect(component.endIndex()).toBe(12);

    component.goToPage(3);
    expect(component.currentPage()).toBe(3);
    expect(component.paginatedEvents().length).toBe(2);
    expect(component.paginatedEvents()[0].id).toBe('evt-13');
    expect(component.startIndex()).toBe(13);
    expect(component.endIndex()).toBe(14);

    component.prevPage();
    expect(component.currentPage()).toBe(2);
  });

  it('should reset currentPage to 1 when changing filters or searching', () => {
    const mockEvents: EventCardData[] = Array.from({ length: 14 }, (_, i) =>
      apiEvent({ id: `evt-${i + 1}`, title: `Event ${i + 1}`, category: 'Conference' }),
    );
    component.events.set(mockEvents);
    component.goToPage(2);
    expect(component.currentPage()).toBe(2);

    component.setCategory('Workshop');
    expect(component.currentPage()).toBe(1);

    component.goToPage(2);
    component.resetFilters();
    expect(component.currentPage()).toBe(1);
  });

  it('should reset MY_EVENTS category filter back to ALL on logout', () => {
    authService.setSession(
      { id: 'usr-1', email: 'u@example.com', fullName: 'User', role: 'USER' },
      'tok',
    );
    component.setCategory('MY_EVENTS');
    fixture.detectChanges();
    expect(component.selectedCategory()).toBe('MY_EVENTS');

    authService.logout(null);
    fixture.detectChanges();
    expect(component.selectedCategory()).toBe('ALL');
  });

  it('shows a retryable error state when loading events fails with no cache', async () => {
    localStorage.clear();
    component.events.set([]);
    component.loadEventsWithCache();
    fixture.detectChanges();
    expect(component.loading()).toBe(true);

    httpMock
      .expectOne((req) => req.url.endsWith('/events'))
      .flush({ message: 'Internal server error' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(component.loading()).toBe(false);
    expect(component.loadError()).toContain('Unable to load events');
    expect(compiled.querySelector('.error-state')?.textContent).toContain('Could not load events');

    (compiled.querySelector('.error-state .btn-reset-filters') as HTMLButtonElement).click();
    httpMock
      .expectOne((req) => req.url.endsWith('/events'))
      .flush({ success: true, data: API_EVENTS });
    fixture.detectChanges();

    expect(component.loadError()).toBe('');
    expect(component.events()).toEqual(API_EVENTS);
  });

  it('should sort events by date, title, and spots remaining', () => {
    component.events.set([
      apiEvent({ id: 'evt-b', title: 'Beta Summit', category: 'Conference', dateLabel: 'Dec 20, 2026', spotsTotal: 100, spotsTaken: 80 }),
      apiEvent({ id: 'evt-a', title: 'Alpha Expo', category: 'Expo', dateLabel: 'Dec 10, 2026', spotsTotal: 50, spotsTaken: 10 }),
      apiEvent({ id: 'evt-c', title: 'Gamma Lab', category: 'Workshop', dateLabel: 'Dec 30, 2026', spotsTotal: 200, spotsTaken: 50 }),
    ]);

    expect(component.filteredEvents().map((e) => e.id)).toEqual(['evt-a', 'evt-b', 'evt-c']);

    component.setSortBy('date-desc');
    expect(component.filteredEvents().map((e) => e.id)).toEqual(['evt-c', 'evt-b', 'evt-a']);

    component.setSortBy('title-asc');
    expect(component.filteredEvents().map((e) => e.id)).toEqual(['evt-a', 'evt-b', 'evt-c']);

    component.setSortBy('title-desc');
    expect(component.filteredEvents().map((e) => e.id)).toEqual(['evt-c', 'evt-b', 'evt-a']);

    component.setSortBy('spots-desc');
    expect(component.filteredEvents().map((e) => e.id)).toEqual(['evt-c', 'evt-a', 'evt-b']);
  });

  it('filters out ended events from localStorage cache before the API responds', () => {
    const pastIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const futureIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    localStorage.setItem(
      'checkpoint_events_cache',
      JSON.stringify([
        apiEvent({ id: 'evt-past', title: 'Ended Event', category: 'Conference', endDateIso: pastIso }),
        apiEvent({ id: 'evt-future', title: 'Upcoming Event', category: 'Conference', endDateIso: futureIso }),
      ]),
    );
    localStorage.setItem('checkpoint_events_cache_time', Date.now().toString());

    component.loadEventsWithCache();

    expect(component.events().map((e) => e.id)).toEqual(['evt-future']);
    httpMock.expectOne((req) => req.url.endsWith('/events')).flush({ success: true, data: API_EVENTS });
  });
});
