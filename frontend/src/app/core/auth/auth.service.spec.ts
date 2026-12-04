import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { AdminEventsService } from '../admin/admin-events.service';
import { AttendeeEventsService } from '../attendee/attendee-events.service';
import { AttendeeProgressService } from '../attendee/attendee-progress.service';
import { AttendeeRsvpService } from '../attendee/attendee-rsvp.service';
import { OrganizerEventsService } from '../organizer/organizer-events.service';
import { AuthService } from './auth.service';
import { AuthUser } from './auth.models';

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should post registration payload', () => {
    const payload = {
      fullName: 'Juan Dela Cruz',
      email: 'juan@example.com',
      password: 'password123',
    };

    service.register(payload).subscribe((res) => {
      expect(res).toBeTruthy();
    });

    const req = httpMock.expectOne(`${service['api']}/auth/register`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush({ success: true });
  });

  it('should post login payload', () => {
    const payload = {
      email: 'amc.umandal@gmail.com',
      password: 'SecurePassword123!',
    };

    service.login(payload).subscribe((res) => {
      expect(res.success).toBe(true);
      expect(res.data.token).toBe('token-xyz');
    });

    const req = httpMock.expectOne(`${service['api']}/auth/login`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush({
      success: true,
      data: {
        user: {
          id: 'usr-attendee-alen',
          email: 'amc.umandal@gmail.com',
          fullName: 'Alen Mikel Umandal',
          role: 'ATTENDEE',
        },
        token: 'token-xyz',
      },
    });
  });

  it('should clear session and storage on logout', () => {
    const user: AuthUser = {
      id: 'usr-1',
      email: 'user@example.com',
      fullName: 'Test User',
      role: 'ATTENDEE',
    };
    service.setSession(user, 'token-123');
    expect(service.isAuthenticated()).toBe(true);

    service.logout(null);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.user()).toBeNull();
  });

  it('should reset cached root services and client storage on logout and account switch', () => {
    const organizerEvents = TestBed.inject(OrganizerEventsService);
    const rsvps = TestBed.inject(AttendeeRsvpService);
    const progress = TestBed.inject(AttendeeProgressService);
    const adminEvents = TestBed.inject(AdminEventsService);
    const attendeeEvents = TestBed.inject(AttendeeEventsService);

    organizerEvents.loadEvents().subscribe();
    httpMock.expectOne(`${environment.apiUrl}/events/mine`).flush({
      success: true,
      data: [{ id: 'evt-1', organizer_id: 'usr-1', name: 'Summit' }],
    });
    rsvps.loadMyRsvps().subscribe();
    httpMock.expectOne(`${environment.apiUrl}/registrations/mine`).flush({
      success: true,
      data: [{ ticketCode: 'CHK-1' }],
    });
    progress.loadProgress('CHK-1').subscribe();
    httpMock.expectOne(`${environment.apiUrl}/registrations/CHK-1/progress`).flush({
      success: true,
      data: { ticketCode: 'CHK-1', totalCount: 1, visitedCount: 0, stamps: [] },
    });
    adminEvents.loadEvents().subscribe();
    httpMock.expectOne(`${environment.apiUrl}/events/admin`).flush({
      success: true,
      data: [{ id: 'evt-1', name: 'Summit' }],
    });
    attendeeEvents.loadSubmitted().subscribe();
    httpMock.expectOne(`${environment.apiUrl}/events/mine`).flush({
      success: true,
      data: [{ id: 'evt-1', name: 'Summit' }],
    });

    localStorage.setItem('checkpoint_events_cache', '[]');
    localStorage.setItem('checkpoint.scanner.station', 'chk-1');
    localStorage.setItem('checkpoint.organizer.scanner.station.evt-1', 'chk-1');
    sessionStorage.setItem('checkpoint_face_id_dismissed', 'true');

    service.setSession(
      { id: 'usr-1', email: 'a@example.com', fullName: 'User A', role: 'USER' },
      'tok-a',
    );
    // Refreshing the same user should preserve in-memory state
    service.setSession(
      { id: 'usr-1', email: 'a@example.com', fullName: 'User A Updated', role: 'USER' },
      'tok-a',
    );
    expect(organizerEvents.eventsLoaded()).toBe(true);
    expect(organizerEvents.events().length).toBe(1);

    // Switching to another account clears previous user's state
    service.setSession(
      { id: 'usr-2', email: 'b@example.com', fullName: 'User B', role: 'USER' },
      'tok-b',
    );
    expect(organizerEvents.eventsLoaded()).toBe(false);
    expect(organizerEvents.events()).toEqual([]);
    expect(rsvps.rsvps()).toEqual([]);
    expect(progress.byTicket()).toEqual({});
    expect(adminEvents.eventsLoaded()).toBe(false);
    expect(adminEvents.events()).toEqual([]);
    expect(attendeeEvents.submitted()).toEqual([]);
    expect(localStorage.getItem('checkpoint_events_cache')).toBeNull();
    expect(localStorage.getItem('checkpoint.scanner.station')).toBeNull();
    expect(localStorage.getItem('checkpoint.organizer.scanner.station.evt-1')).toBeNull();
    expect(sessionStorage.getItem('checkpoint_face_id_dismissed')).toBeNull();

    // Logout clears state as well
    organizerEvents.loadEvents().subscribe();
    httpMock.expectOne(`${environment.apiUrl}/events/mine`).flush({
      success: true,
      data: [{ id: 'evt-2', organizer_id: 'usr-2', name: 'Workshop' }],
    });
    service.logout(null);
    expect(organizerEvents.eventsLoaded()).toBe(false);
    expect(organizerEvents.events()).toEqual([]);
  });

  it('should discard expired JWT sessions on restore', () => {
    const expiredPayload = btoa(JSON.stringify({ sub: 'usr-1', exp: 1 }));
    localStorage.setItem(
      'checkpoint.session',
      JSON.stringify({
        user: { id: 'usr-1', email: 'user@example.com', fullName: 'Test User', role: 'STAFF' },
        token: `header.${expiredPayload}.sig`,
      }),
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const freshService = TestBed.inject(AuthService);

    expect(freshService.isAuthenticated()).toBe(false);
    expect(localStorage.getItem('checkpoint.session')).toBeNull();
  });

  it('should restore non-expired JWT sessions', () => {
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    const validPayload = btoa(JSON.stringify({ sub: 'usr-1', exp: futureExp }));
    localStorage.setItem(
      'checkpoint.session',
      JSON.stringify({
        user: { id: 'usr-1', email: 'user@example.com', fullName: 'Test User', role: 'STAFF' },
        token: `header.${validPayload}.sig`,
      }),
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const freshService = TestBed.inject(AuthService);

    expect(freshService.isAuthenticated()).toBe(true);
    freshService.logout(null);
  });

  it('should store session in sessionStorage when rememberMe is false and restore it', () => {
    const user: AuthUser = {
      id: 'usr-1',
      email: 'user@example.com',
      fullName: 'Test User',
      role: 'ATTENDEE',
    };
    service.setSession(user, 'token-session', false);

    expect(localStorage.getItem('checkpoint.session')).toBeNull();
    expect(sessionStorage.getItem('checkpoint.session')).toBeTruthy();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const freshService = TestBed.inject(AuthService);
    expect(freshService.isAuthenticated()).toBe(true);
    expect(freshService.token()).toBe('token-session');

    freshService.logout(null);
    expect(sessionStorage.getItem('checkpoint.session')).toBeNull();
  });
});
