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
    config: {
      fields: [
        {
          key: 'attendeeName',
          label: 'Attendee Full Name',
          description: 'Attendee full name',
          required: true,
          enabled: true,
          x: 15,
          y: 44,
          width: 70,
          fontFamily: 'serif',
          fontSize: 42,
          color: '#1a1a1a',
          bold: true,
          align: 'center',
        },
        {
          key: 'certificateId',
          label: 'Certificate ID',
          description: 'Unique certificate verification ID',
          required: false,
          enabled: true,
          x: 10,
          y: 88,
          width: 30,
          fontFamily: 'mono',
          fontSize: 13,
          color: '#4b5563',
          bold: false,
          align: 'left',
        },
      ],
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

  it('shows exact 4-step wizard without Signatory step and clear complete template instructions', () => {
    fixture.detectChanges();
    httpTesting
      .expectOne(`${environment.apiUrl}/events/evt-1/certificate-template`)
      .flush({ success: true, data: baseTemplate });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const stepTitles = Array.from(el.querySelectorAll('.step-item .step-title')).map((s) =>
      s.textContent?.trim(),
    );
    expect(stepTitles).toEqual([
      'Background',
      'Customize Fields',
      'Preview',
      'Save & Activate',
    ]);
    expect(el.textContent).not.toContain('Authorized Signatory');
    expect(el.textContent).not.toContain('Upload Signature');
    expect(el.textContent).toContain('Upload Certificate Template');
    expect(el.textContent).toContain('Already included in your file:');
    expect(el.textContent).toContain('System adds automatically:');
    expect(el.textContent).toContain('Attendee Full Name');
    expect(el.textContent).toContain('Unique Certificate ID');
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

  it('renders uploaded template image in Customize Fields with Attendee Full Name & Certificate ID, persists across steps, previews, and activates', () => {
    fixture.detectChanges();
    httpTesting
      .expectOne(`${environment.apiUrl}/events/evt-1/certificate-template`)
      .flush({
        success: true,
        data: {
          ...baseTemplate,
          configurationStatus: 'DRAFT',
          hasBackground: true,
          backgroundFileName: 'complete-cert.png',
          backgroundMimeType: 'image/png',
          backgroundDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
          backgroundWidth: 1122,
          backgroundHeight: 794,
        },
      });
    fixture.detectChanges();

    // Automatically opens in Step 2 (Customize Fields) when template exists
    expect(component.currentStep()).toBe(2);
    const el = fixture.nativeElement as HTMLElement;

    // Uploaded template background image is actually rendered on canvas
    const canvasImg = el.querySelector('img.canvas-bg-img') as HTMLImageElement | null;
    expect(canvasImg).not.toBeNull();
    expect(canvasImg?.getAttribute('src')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(component.aspectRatioCss()).toBe('1122 / 794');

    // Only the 2 dynamic fields exist (no Verification QR Code)
    const fieldRows = el.querySelectorAll('.field-toggle-row');
    expect(fieldRows.length).toBe(2);
    expect(el.textContent).not.toContain('Verification QR Code');
    expect(el.textContent).toContain('Juan Dela Cruz');
    expect(el.textContent).toContain('CERT-2026-00001');

    // Position and style both fields
    component.updateField('attendeeName', { color: '#0f6e56', fontSize: 48, x: 20, y: 48 }, true);
    component.updateField('certificateId', { color: '#1e3a8a', bold: true, x: 12, y: 84 }, true);

    // Navigate back to Step 1 (Background) and return to Step 2 (Customize Fields)
    component.goToStep(1);
    fixture.detectChanges();
    expect(component.currentStep()).toBe(1);
    expect(el.querySelector('img.bg-preview-img')?.getAttribute('src')).toBe(
      'data:image/png;base64,iVBORw0KGgo=',
    );

    component.goToStep(2);
    fixture.detectChanges();
    expect(component.currentStep()).toBe(2);
    expect(el.querySelector('img.canvas-bg-img')?.getAttribute('src')).toBe(
      'data:image/png;base64,iVBORw0KGgo=',
    );
    expect(component.attendeeField()?.x).toBe(20);
    expect(component.certificateIdField()?.bold).toBe(true);

    // Step 3: Preview
    component.goToStep(3);
    fixture.detectChanges();
    expect(component.currentStep()).toBe(3);
    expect(el.querySelector('img.canvas-bg-img')?.getAttribute('src')).toBe(
      'data:image/png;base64,iVBORw0KGgo=',
    );

    // Step 4: Save & Activate
    component.goToStep(4);
    fixture.detectChanges();
    expect(component.currentStep()).toBe(4);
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
        backgroundFileName: 'complete-cert.png',
        backgroundMimeType: 'image/png',
        backgroundDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        backgroundWidth: 1122,
        backgroundHeight: 794,
      },
    });
    fixture.detectChanges();

    expect(component.currentStep()).toBe(4);
    expect(component.configStatus()).toBe('ACTIVE');
  });

  it('shows helpful error and retry option when preview fails to load instead of blank canvas', async () => {
    fixture.detectChanges();
    httpTesting
      .expectOne(`${environment.apiUrl}/events/evt-1/certificate-template`)
      .flush({
        success: true,
        data: {
          ...baseTemplate,
          configurationStatus: 'DRAFT',
          hasBackground: true,
          backgroundFileName: 'broken.png',
          backgroundMimeType: 'image/png',
          backgroundDataUrl: null,
          backgroundWidth: 1122,
          backgroundHeight: 794,
        },
      });

    // Fallback blob request fails -> should show error + Retry button instead of broken img
    const blobReq = httpTesting.expectOne(
      `${environment.apiUrl}/events/evt-1/certificate-template/background`,
    );
    blobReq.flush(new Blob(['Not Found']), { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(component.previewError()).toContain('Could not load');
    expect(el.querySelector('img.canvas-bg-img')).toBeNull();
    expect(el.querySelector('.preview-status-overlay.error')?.textContent).toContain(
      'Retry Loading Preview',
    );
  });
});
