import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { EventCertificateCardComponent } from './event-certificate-card.component';

describe('EventCertificateCardComponent', () => {
  let fixture: ComponentFixture<EventCertificateCardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EventCertificateCardComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(EventCertificateCardComponent);
  });

  it('shows progress and locked state before required booths are completed', () => {
    fixture.componentRef.setInput('status', {
      state: 'IN_PROGRESS',
      eventId: 'evt-1',
      eventName: 'Tech Expo',
      templateActive: true,
      certification: {
        requiredVisitedCount: 3,
        requiredTotalCount: 5,
        requiredPercent: 60,
        hasRequiredBooths: true,
        eligible: false,
      },
      certificate: null,
      message: 'Complete all required certification booths.',
    });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Not yet available');
    expect(text).toContain('3 of 5 required booths completed');
  });

  it('shows Certificate Unlocked and View/Download actions when ready', () => {
    fixture.componentRef.setInput('status', {
      state: 'READY',
      eventId: 'evt-1',
      eventName: 'Tech Expo',
      templateActive: true,
      certification: {
        requiredVisitedCount: 5,
        requiredTotalCount: 5,
        requiredPercent: 100,
        hasRequiredBooths: true,
        eligible: true,
      },
      certificate: {
        id: 'cert-1',
        certificateCode: 'CERT-2026-99999',
        eventId: 'evt-1',
        eventName: 'Tech Expo',
        eventDateText: 'December 15, 2026',
        attendeeName: 'Juan Dela Cruz',
        issuedAt: '2026-12-15T10:00:00Z',
        signatoryName: 'Dr. Maria Santos',
        signatoryPosition: 'Event Director',
        verificationUrl: 'http://localhost:4200/certificates/verify/CERT-2026-99999',
      },
      message: 'Your certificate is ready.',
    });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Certificate Unlocked!');
    expect(text).toContain('Juan Dela Cruz');
    expect(text).toContain('CERT-2026-99999');
    expect(text).toContain('View Certificate');
    expect(text).toContain('Download Certificate (PDF)');
  });

  it('emits retry when generation failed and Retry is clicked', () => {
    let retried = false;
    fixture.componentInstance.retry.subscribe(() => {
      retried = true;
    });
    fixture.componentRef.setInput('status', {
      state: 'GENERATION_FAILED',
      eventId: 'evt-1',
      eventName: 'Tech Expo',
      templateActive: true,
      certification: null,
      certificate: null,
      message: 'Temporary error generating PDF.',
    });
    fixture.detectChanges();

    const btn = (fixture.nativeElement as HTMLElement).querySelector(
      'button.btn-cert-primary',
    ) as HTMLButtonElement;
    btn.click();
    expect(retried).toBe(true);
  });
});
