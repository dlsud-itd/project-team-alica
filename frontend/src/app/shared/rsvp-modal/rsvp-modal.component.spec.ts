import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { RsvpModalComponent, RsvpModalEvent } from './rsvp-modal.component';
import { AuthService } from '../../core/auth/auth.service';
import { environment } from '../../../environments/environment';

describe('RsvpModalComponent', () => {
  let fixture: ComponentFixture<RsvpModalComponent>;
  let component: RsvpModalComponent;
  let httpTesting: HttpTestingController;
  let authStub: {
    user: ReturnType<typeof vi.fn>;
    isAuthenticated: ReturnType<typeof vi.fn>;
    getProfiles: ReturnType<typeof vi.fn>;
    saveProfile: ReturnType<typeof vi.fn>;
  };

  const customEvent: RsvpModalEvent = {
    id: 'evt-hack',
    title: 'AI Hackathon',
    requireStudentId: false,
    rsvpConfig: {
      builtInFields: {
        studentId: 'hidden',
        contactNumber: 'required',
        affiliation: 'optional',
      },
      customFields: [
        { id: 'fld-team', label: 'Team Name', type: 'short_text', required: true },
        { id: 'fld-shirt', label: 'Shirt Size', type: 'select', required: true, options: ['S', 'M', 'L'] },
        { id: 'fld-tracks', label: 'Tracks', type: 'multi_select', required: true, options: ['AI', 'Web'] },
        { id: 'fld-agree', label: 'Code of Conduct', type: 'checkbox', required: true },
      ],
    },
  };

  beforeEach(async () => {
    authStub = {
      user: vi.fn().mockReturnValue(null),
      isAuthenticated: vi.fn().mockReturnValue(false),
      getProfiles: vi.fn().mockReturnValue(of([])),
      saveProfile: vi.fn().mockReturnValue(of({})),
    };

    await TestBed.configureTestingModule({
      imports: [RsvpModalComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: authStub },
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RsvpModalComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('validates and submits guest RSVP with custom fields', () => {
    fixture.componentRef.setInput('event', customEvent);
    fixture.detectChanges();

    // Missing required fields blocks HTTP post
    component.submitRsvp();
    expect(component.submitAttempted()).toBe(true);
    expect(component.rsvpForm.invalid).toBe(true);
    httpTesting.expectNone(`${environment.apiUrl}/registrations`);

    component.rsvpForm.patchValue({
      fullName: 'Guest Builder',
      email: 'guest@example.com',
      contactNumber: '+63 917 111 2222',
      affiliation: 'Indie Lab',
    });
    component.customResponsesGroup.patchValue({
      'fld-team': 'Prompt Squad',
      'fld-shirt': 'M',
      'fld-agree': true,
    });
    component.toggleMultiOption('fld-tracks', 'AI', true);

    const registeredSpy = vi.fn();
    component.registered.subscribe(registeredSpy);

    component.submitRsvp();
    const req = httpTesting.expectOne(`${environment.apiUrl}/registrations`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      eventId: 'evt-hack',
      fullName: 'Guest Builder',
      email: 'guest@example.com',
      contactNumber: '+63 917 111 2222',
      affiliation: 'Indie Lab',
      customResponses: {
        'fld-team': 'Prompt Squad',
        'fld-shirt': 'M',
        'fld-tracks': ['AI'],
        'fld-agree': true,
      },
      userId: undefined,
    });

    req.flush({
      success: true,
      data: {
        ticketCode: 'CHK-HACK1',
        qrPayload: 'CHK-HACK1',
        attendeeName: 'Guest Builder',
        eventId: 'evt-hack',
      },
    });

    expect(component.rsvpSuccess()?.ticketCode).toBe('CHK-HACK1');
    expect(registeredSpy).toHaveBeenCalledWith({
      eventId: 'evt-hack',
      ticketCode: 'CHK-HACK1',
      attendeeName: 'Guest Builder',
      userId: undefined,
    });
  });

  it('autofills built-in fields including contactNumber and affiliation from SavedProfile', () => {
    authStub.user.mockReturnValue({
      id: 'usr-1',
      email: 'alen@example.com',
      fullName: 'Alen Umandal',
      role: 'ATTENDEE',
      studentId: '2023-0001',
      affiliation: 'CSCS',
    });
    authStub.isAuthenticated.mockReturnValue(true);
    authStub.getProfiles.mockReturnValue(
      of([
        {
          id: 'prf-1',
          profileName: 'Work',
          fullName: 'Alen M. Umandal',
          studentId: null,
          contactNumber: '+63 917 999 8888',
          affiliation: 'Project Alica',
          isDefault: false,
          createdAt: '2026-01-01T00:00:00Z',
        },
      ]),
    );

    fixture.componentRef.setInput('event', customEvent);
    fixture.detectChanges();

    expect(component.rsvpForm.get('fullName')?.value).toBe('Alen Umandal');
    expect(component.rsvpForm.get('affiliation')?.value).toBe('CSCS');

    component.onSelectProfile({ target: { value: 'prf-1' } } as unknown as Event);
    expect(component.rsvpForm.get('fullName')?.value).toBe('Alen M. Umandal');
    expect(component.rsvpForm.get('contactNumber')?.value).toBe('+63 917 999 8888');
    expect(component.rsvpForm.get('affiliation')?.value).toBe('Project Alica');
  });
});
