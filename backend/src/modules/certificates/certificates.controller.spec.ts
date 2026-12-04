import { Test, TestingModule } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { CertificatesController } from './certificates.controller.js';
import { CertificatesService } from './certificates.service.js';

describe('CertificatesController', () => {
  let controller: CertificatesController;
  let mockService: Record<string, ReturnType<typeof vi.fn>>;

  const mockUser = {
    id: 'usr-org',
    email: 'org@alica.ph',
    fullName: 'Organizer',
    role: 'ORGANIZER' as const,
  };

  beforeEach(async () => {
    mockService = {
      getTemplateForOrganizer: vi.fn().mockResolvedValue({ eventId: 'evt-1', configurationStatus: 'DRAFT' }),
      saveTemplateConfig: vi.fn().mockResolvedValue({ eventId: 'evt-1', configurationStatus: 'DRAFT' }),
      activateTemplate: vi.fn().mockResolvedValue({ eventId: 'evt-1', configurationStatus: 'ACTIVE' }),
      deactivateTemplate: vi.fn().mockResolvedValue({ eventId: 'evt-1', configurationStatus: 'DRAFT' }),
      getMyCertificateForEvent: vi.fn().mockResolvedValue({ state: 'READY', eventId: 'evt-1' }),
      retryMyCertificateForEvent: vi.fn().mockResolvedValue({ state: 'READY', eventId: 'evt-1' }),
      verifyCertificate: vi.fn().mockResolvedValue({ valid: true, certificateCode: 'CERT-2026-ABC123' }),
      downloadCertificatePdf: vi.fn().mockResolvedValue({
        pdfBytes: new Uint8Array([1, 2, 3]),
        fileName: 'cert.pdf',
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CertificatesController],
      providers: [{ provide: CertificatesService, useValue: mockService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get(CertificatesController);
  });

  it('returns organizer certificate template config', async () => {
    const res = await controller.getTemplate(mockUser, 'evt-1');
    expect(res.success).toBe(true);
    expect(mockService.getTemplateForOrganizer).toHaveBeenCalledWith(mockUser, 'evt-1');
  });

  it('activates template and returns updated status', async () => {
    const res = await controller.activateTemplate(mockUser, 'evt-1', {});
    expect(res.success).toBe(true);
    expect(res.data.configurationStatus).toBe('ACTIVE');
  });

  it('returns attendee certificate status for an event', async () => {
    const res = await controller.getMyCertificateForEvent(mockUser, 'evt-1');
    expect(res.success).toBe(true);
    expect(res.data.state).toBe('READY');
  });

  it('verifies certificate code publicly', async () => {
    const res = await controller.verifyCertificate('CERT-2026-ABC123');
    expect(res.success).toBe(true);
    expect(res.data.valid).toBe(true);
  });
});
