import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { OrganizerRegistrants } from './registrants.component';
import { OrganizerEventsService } from '../../../core/organizer/organizer-events.service';
import { EventRegistrant } from '../../../core/organizer/organizer.models';

const MOCK_REGISTRANT: EventRegistrant = {
  id: 'tkt-1',
  event_id: 'evt-1',
  attendee_id: 'usr-1',
  full_name: 'Alyssa Santos',
  email: 'alyssa@example.com',
  ticket_id: 'CHK-2026-1234A',
  registered_at: '2026-10-12T02:15:00.000Z',
  status: 'Registered',
};

const CANCELLED_REGISTRANT: EventRegistrant = {
  ...MOCK_REGISTRANT,
  id: 'tkt-2',
  ticket_id: 'CHK-2026-9999C',
  full_name: 'Carlos Ruiz',
  email: 'carlos@example.com',
  status: 'Cancelled',
};

describe('OrganizerRegistrants', () => {
  let component: OrganizerRegistrants;
  let fixture: ComponentFixture<OrganizerRegistrants>;
  let organizerEvents: OrganizerEventsService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OrganizerRegistrants],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(new Map([['eventId', 'evt-1']])),
          },
        },
      ],
    }).compileComponents();

    organizerEvents = TestBed.inject(OrganizerEventsService);
    // Seed registrants into service signal
    (organizerEvents as unknown as { registrantState: { set: (v: unknown[]) => void } }).registrantState.set([
      MOCK_REGISTRANT,
      CANCELLED_REGISTRANT,
    ]);

    fixture = TestBed.createComponent(OrganizerRegistrants);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render correct status CSS class', () => {
    expect(component.statusClass('Checked In')).toBe('status-checked-in');
    expect(component.statusClass('Cancelled')).toBe('status-cancelled');
    expect(component.statusClass('Registered')).toBe('status-registered');
  });

  it('should correctly filter attendees by status', () => {
    expect(component.attendees().length).toBe(2);

    component.setStatusFilter('Registered');
    expect(component.attendees().length).toBe(1);
    expect(component.attendees()[0].id).toBe('tkt-1');

    component.setStatusFilter('Cancelled');
    expect(component.attendees().length).toBe(1);
    expect(component.attendees()[0].id).toBe('tkt-2');

    component.setStatusFilter('ALL');
    expect(component.attendees().length).toBe(2);
  });

  it('should open and close QR pass dialog', () => {
    component.openQrPass(MOCK_REGISTRANT);
    expect(component.activeQrRegistrant()?.id).toBe('tkt-1');

    component.closeQrPass();
    expect(component.activeQrRegistrant()).toBeNull();
    expect(component.qrDataUrl()).toBe('');
  });

  it('should open and dismiss cancel confirmation modal', () => {
    component.confirmCancel(MOCK_REGISTRANT);
    expect(component.cancellingRegistrant()?.id).toBe('tkt-1');

    component.dismissCancelDialog();
    expect(component.cancellingRegistrant()).toBeNull();
  });

  it('should open and dismiss restore confirmation modal', () => {
    component.confirmRestore(CANCELLED_REGISTRANT);
    expect(component.restoringRegistrant()?.id).toBe('tkt-2');

    component.dismissRestoreDialog();
    expect(component.restoringRegistrant()).toBeNull();
  });

  describe('Customizable CSV/Excel Import', () => {
    beforeEach(() => {
      // Simulate file upload with test columns
      component.pendingFile.set(new File(['dummy'], 'test_students.csv', { type: 'text/csv' }));
      component.detectedHeaders.set([
        'first_name',
        'last_name',
        'email',
        'student_id',
        'course',
        'year_level',
        'section',
        'contact',
      ]);
      component.sampleRows.set([
        ['Maria', 'Santos', 'uac0255@dlsud.edu.ph', '202300255', 'BSIT', '4', 'A', '09171234567'],
      ]);
      component.totalFileRows.set(1);
    });

    it('should open modal to step 1 when no file is chosen, or step 2 when file exists', () => {
      component.pendingFile.set(null);
      component.openImportModal();
      expect(component.mappingModalOpen()).toBe(true);
      expect(component.importStep()).toBe(1);

      component.pendingFile.set(new File(['dummy'], 'test.csv'));
      component.openImportModal();
      expect(component.importStep()).toBe(2);
    });

    it('should set and get column roles and unmap duplicates', () => {
      component.setColumnRole('first_name', 'firstName');
      component.setColumnRole('last_name', 'lastName');
      component.setColumnRole('email', 'email');
      component.setColumnRole('student_id', 'studentId');
      component.setColumnRole('course', 'skip');

      expect(component.getColumnRole('first_name')).toBe('firstName');
      expect(component.getColumnRole('last_name')).toBe('lastName');
      expect(component.getColumnRole('email')).toBe('email');
      expect(component.getColumnRole('student_id')).toBe('studentId');
      expect(component.getColumnRole('course')).toBe('skip');

      // Reassigning email to another column should unmap the old email column
      component.setColumnRole('course', 'email');
      expect(component.getColumnRole('course')).toBe('email');
      expect(component.getColumnRole('email')).toBe('skip');
    });

    it('should validate mapping when email and split names are provided', () => {
      component.setColumnRole('first_name', 'firstName');
      component.setColumnRole('last_name', 'lastName');
      component.setColumnRole('email', 'email');

      expect(component.isMappingValid()).toBe(true);
      expect(component.nameMappingSummary()).toBe('first_name + last_name');
    });

    it('should validate mapping when email and single full name are provided', () => {
      component.setColumnRole('first_name', 'fullName');
      component.setColumnRole('email', 'email');

      expect(component.isMappingValid()).toBe(true);
      expect(component.nameMappingSummary()).toBe('first_name');
    });

    it('should invalidate mapping when required fields are missing', () => {
      component.setColumnRole('email', 'skip');
      component.setColumnRole('first_name', 'firstName');
      expect(component.isMappingValid()).toBe(false);

      component.setColumnRole('email', 'email');
      component.setColumnRole('last_name', 'skip');
      expect(component.isMappingValid()).toBe(false);
    });

    it('should handle stepper navigation across wizard steps', () => {
      component.importStep.set(2);
      component.setColumnRole('first_name', 'firstName');
      component.setColumnRole('last_name', 'lastName');
      component.setColumnRole('email', 'email');

      expect(component.canGoToStep(1)).toBe(true);
      expect(component.canGoToStep(2)).toBe(true);
      expect(component.canGoToStep(3)).toBe(true);
      expect(component.canGoToStep(4)).toBe(false); // No import result yet

      component.nextToReview();
      expect(component.importStep()).toBe(3);

      component.backToMapping();
      expect(component.importStep()).toBe(2);
    });

    it('should compute preview rows accurately with validation status', () => {
      component.setColumnRole('first_name', 'firstName');
      component.setColumnRole('last_name', 'lastName');
      component.setColumnRole('email', 'email');
      component.setColumnRole('student_id', 'studentId');
      component.setColumnRole('contact', 'contactNumber');

      const rows = component.previewRows();
      expect(rows.length).toBe(1);
      expect(rows[0].name).toBe('Maria Santos');
      expect(rows[0].email).toBe('uac0255@dlsud.edu.ph');
      expect(rows[0].studentId).toBe('202300255');
      expect(rows[0].contact).toBe('09171234567');
      expect(rows[0].isValid).toBe(true);
    });
  });
});
