import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { EventCertificateComponent } from './event-certificate.component';
import { environment } from '../../../../environments/environment';

describe('EventCertificateComponent', () => {
  let component: EventCertificateComponent;
  let fixture: ComponentFixture<EventCertificateComponent>;
  let httpTesting: HttpTestingController;

  const baseTemplate = {
    eventId: 'evt-1',
    eventName: 'Tech Expo 2026',
    eventDateText: 'December 15, 2026',
    configurationStatus: 'NOT_CONFIGURED',
    hasRequiredBooths: true,
    requiredBoothsCount: 2,
    issuedCount: 0,
    hasBackground: false,
    backgroundFileName: null,
    backgroundMimeType: null,
    backgroundDataUrl: null,
    backgroundPreviewUrl: null,
    backgroundWidth: null,
    backgroundHeight: null,
    hasSignature: false,
    signatureFileName: null,
    signatureMimeType: null,
    signatureDataUrl: null,
    signatureWidth: null,
    signatureHeight: null,
    signatoryName: '',
    signatoryPosition: '',
    config: {
      fields: [
        {
          key: 'attendeeName',
          label: 'Attendee Full Name',
          description: 'Attendee name',
          required: true,
          enabled: true,
          x: 15,
          y: 42,
          width: 70,
          fontFamily: 'serif',
          fontSize: 42,
          color: '#1a1a1a',
          bold: true,
          align: 'center',
        },
        {
          key: 'eventName',
          label: 'Event Name',
          description: 'Event title',
          required: false,
          enabled: false,
          x: 15,
          y: 55,
          width: 70,
          fontFamily: 'sans',
          fontSize: 20,
          color: '#1f2937',
          bold: true,
          align: 'center',
        },
      ],
      signature: { enabled: false, x: 62, y: 66, width: 20, height: 11 },
      qrCode: { enabled: false, x: 84, y: 78, size: 10 },
    },
    activatedAt: null,
    updatedAt: null,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EventCertificateComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              paramMap: of({
                get: (key: string) => (key === 'eventId' ? 'evt-1' : null),
              }),
            },
            snapshot: { paramMap: { get: () => 'evt-1' } },
          },
        },
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(EventCertificateComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('loads configuration and shows guided Step 1 instructions', () => {
    fixture.detectChanges();
    httpTesting
      .expectOne(`${environment.apiUrl}/events/evt-1/certificate-template`)
      .flush({ success: true, data: baseTemplate });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Upload Certificate Background');
    expect(el.textContent).toContain('What should I upload?');
    expect(el.textContent).toContain('Not Configured');
  });

  it('shows clear error when an invalid file type is selected', async () => {
    fixture.detectChanges();
    httpTesting
      .expectOne(`${environment.apiUrl}/events/evt-1/certificate-template`)
      .flush({ success: true, data: baseTemplate });
    fixture.detectChanges();

    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await component.handleBackgroundFile(badFile);
    fixture.detectChanges();

    expect(component.backgroundError()).toContain('Unsupported file type');
  });

  it('allows navigating through steps, customizing fields, and activating when background is present', () => {
    fixture.detectChanges();
    httpTesting
      .expectOne(`${environment.apiUrl}/events/evt-1/certificate-template`)
      .flush({
        success: true,
        data: {
          ...baseTemplate,
          configurationStatus: 'DRAFT',
          hasBackground: true,
          backgroundFileName: 'cert.png',
          backgroundMimeType: 'image/png',
          backgroundDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
          backgroundWidth: 1122,
          backgroundHeight: 794,
        },
      });
    fixture.detectChanges();

    component.goToStep(3);
    fixture.detectChanges();

    component.toggleFieldEnabled('eventName', true);
    component.updateField('attendeeName', { color: '#0f6e56', fontSize: 48 }, true);
    expect(component.config()?.fields.find((f) => f.key === 'eventName')?.enabled).toBe(true);
    expect(component.config()?.fields.find((f) => f.key === 'attendeeName')?.color).toBe('#0f6e56');

    component.goToStep(4);
    fixture.detectChanges();
    expect(component.canActivate()).toBe(true);

    component.activateCertificate();
    const actReq = httpTesting.expectOne(
      `${environment.apiUrl}/events/evt-1/certificate-template/activate`,
    );
    expect(actReq.request.method).toBe('POST');
    actReq.flush({
      success: true,
      data: {
        ...baseTemplate,
        configurationStatus: 'ACTIVE',
        hasBackground: true,
        backgroundFileName: 'cert.png',
        backgroundMimeType: 'image/png',
        backgroundDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        backgroundWidth: 1122,
        backgroundHeight: 794,
      },
    });
    fixture.detectChanges();

    expect(component.currentStep()).toBe(5);
    expect(component.configStatus()).toBe('ACTIVE');
  });
});
