import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CertificateTemplateStatus, TicketStatus } from '@prisma/client';
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { UserSummaryDto } from '../auth/auth.service.js';
import { CertificatesService } from './certificates.service.js';
import { createDefaultCertificateConfig } from './certificates.types.js';

// Valid 1x1 transparent PNG
const SAMPLE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function makeSamplePdfBuffer(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([842, 595]);
  return Buffer.from(await doc.save());
}

describe('CertificatesService', () => {
  let service: CertificatesService;
  let prisma: any;

  const organizer: UserSummaryDto = {
    id: 'usr-org',
    email: 'org@alica.ph',
    fullName: 'Organizer User',
    role: 'ORGANIZER',
  };

  const attendee: UserSummaryDto = {
    id: 'usr-att-1',
    email: 'juan@dlsud.edu.ph',
    fullName: 'Juan Dela Cruz',
    role: 'ATTENDEE',
  };

  const otherAttendee: UserSummaryDto = {
    id: 'usr-att-2',
    email: 'other@dlsud.edu.ph',
    fullName: 'Other User',
    role: 'ATTENDEE',
  };

  const eventRow = {
    id: 'evt-1',
    title: 'Technology and Innovation Expo 2026',
    slug: 'tech-expo-2026',
    startDate: new Date('2026-12-15T09:00:00Z'),
    endDate: new Date('2026-12-15T17:00:00Z'),
    organizerId: 'usr-org',
    deletedAt: null,
    organizers: [],
  };

  beforeEach(async () => {
    prisma = {
      event: {
        findFirst: vi.fn().mockResolvedValue(eventRow),
      },
      checkpoint: {
        count: vi.fn().mockResolvedValue(2),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'chk-req-1',
            name: 'AI Booth',
            location: 'Hall A',
            type: 'BOOTH',
            parentId: null,
            requiredForCertification: true,
          },
          {
            id: 'chk-req-2',
            name: 'Cloud Booth',
            location: 'Hall B',
            type: 'BOOTH',
            parentId: null,
            requiredForCertification: true,
          },
          {
            id: 'chk-opt-1',
            name: 'Photo Booth',
            location: 'Lobby',
            type: 'BOOTH',
            parentId: null,
            requiredForCertification: false,
          },
        ]),
      },
      certificateTemplate: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockImplementation(({ create }) =>
          Promise.resolve({
            id: 'tpl-1',
            ...create,
            activatedAt: null,
            updatedAt: new Date(),
          }),
        ),
        update: vi.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'tpl-1',
            eventId: 'evt-1',
            status: CertificateTemplateStatus.ACTIVE,
            backgroundFileName: 'cert.png',
            backgroundMimeType: 'image/png',
            backgroundBytes: SAMPLE_PNG,
            backgroundPreviewUrl: null,
            backgroundWidth: 1122,
            backgroundHeight: 794,
            signatureFileName: null,
            signatureMimeType: null,
            signatureBytes: null,
            signatureWidth: null,
            signatureHeight: null,
            signatoryName: 'Dr. Maria Santos',
            signatoryPosition: 'Event Director',
            config: createDefaultCertificateConfig(),
            activatedAt: new Date(),
            updatedAt: new Date(),
            ...data,
          }),
        ),
      },
      issuedCertificate: {
        count: vi.fn().mockResolvedValue(0),
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'cert-row-1',
            ...data,
          }),
        ),
      },
      ticket: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
      },
      user: {
        findFirst: vi.fn().mockResolvedValue({ id: 'usr-att-1', fullName: 'Juan Dela Cruz' }),
      },
      attendanceLog: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CertificatesService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(CertificatesService);
  });

  it('rejects non-organizers trying to fetch or configure certificate templates', async () => {
    await expect(
      service.getTemplateForOrganizer(attendee, 'evt-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects invalid file types on background and signature upload', async () => {
    await expect(
      service.uploadBackground(organizer, 'evt-1', {
        originalname: 'notes.txt',
        mimetype: 'text/plain',
        size: 12,
        buffer: Buffer.from('hello world!'),
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.uploadSignature(organizer, 'evt-1', {
        originalname: 'sig.pdf',
        mimetype: 'application/pdf',
        size: 100,
        buffer: await makeSamplePdfBuffer(),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('uploads PNG and PDF backgrounds and preserves PDF page dimensions', async () => {
    const pngRes = await service.uploadBackground(organizer, 'evt-1', {
      originalname: 'bg.png',
      mimetype: 'image/png',
      size: SAMPLE_PNG.length,
      buffer: SAMPLE_PNG,
    });
    expect(pngRes.hasBackground).toBe(true);
    expect(pngRes.configurationStatus).toBe('DRAFT');

    const pdfBuf = await makeSamplePdfBuffer();
    const pdfRes = await service.uploadBackground(organizer, 'evt-1', {
      originalname: 'template.pdf',
      mimetype: 'application/pdf',
      size: pdfBuf.length,
      buffer: pdfBuf,
    });
    expect(pdfRes.hasBackground).toBe(true);
    expect(pdfRes.backgroundMimeType).toBe('application/pdf');
    expect(pdfRes.backgroundWidth).toBe(842);
    expect(pdfRes.backgroundHeight).toBe(595);
  });

  it('prevents activation if background is missing or Attendee Full Name is disabled', async () => {
    await expect(service.activateTemplate(organizer, 'evt-1')).rejects.toThrow(
      BadRequestException,
    );

    const cfg = createDefaultCertificateConfig();
    cfg.fields = cfg.fields.map((f) =>
      f.key === 'attendeeName' ? { ...f, enabled: false } : f,
    );
    prisma.certificateTemplate.findUnique.mockResolvedValue({
      id: 'tpl-1',
      eventId: 'evt-1',
      status: CertificateTemplateStatus.DRAFT,
      backgroundBytes: SAMPLE_PNG,
      backgroundMimeType: 'image/png',
      config: cfg,
    });

    await expect(service.activateTemplate(organizer, 'evt-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('does NOT issue certificate when required booths are incomplete or zero required booths exist', async () => {
    prisma.ticket.findUnique.mockResolvedValue({
      id: 'tkt-1',
      ticketCode: 'TKT-1',
      eventId: 'evt-1',
      userId: attendee.id,
      firstName: 'Juan',
      lastName: 'Dela Cruz',
      email: attendee.email,
      status: TicketStatus.REGISTERED,
      user: { id: attendee.id, fullName: attendee.fullName },
      event: eventRow,
    });

    // Only 1 of 2 required booths + 1 optional booth visited -> NOT eligible
    prisma.attendanceLog.findMany.mockResolvedValue([
      { checkpointId: 'chk-req-1', scannedAt: new Date() },
      { checkpointId: 'chk-opt-1', scannedAt: new Date() },
    ]);

    const incomplete = await service.ensureCertificateForTicket('tkt-1');
    expect(incomplete.issued).toBeNull();
    expect(incomplete.reason).toBe('NOT_ELIGIBLE');
    expect(prisma.issuedCertificate.create).not.toHaveBeenCalled();

    // Event with 0 required booths -> does NOT auto-issue
    prisma.checkpoint.findMany.mockResolvedValue([
      {
        id: 'chk-opt-1',
        name: 'Photo Booth',
        location: 'Lobby',
        type: 'BOOTH',
        parentId: null,
        requiredForCertification: false,
      },
    ]);
    const zeroReq = await service.ensureCertificateForTicket('tkt-1');
    expect(zeroReq.issued).toBeNull();
    expect(zeroReq.reason).toBe('NO_REQUIRED_BOOTHS');
  });

  it('does NOT issue certificate when template is Draft/inactive', async () => {
    prisma.ticket.findUnique.mockResolvedValue({
      id: 'tkt-1',
      ticketCode: 'TKT-1',
      eventId: 'evt-1',
      userId: attendee.id,
      firstName: 'Juan',
      lastName: 'Dela Cruz',
      email: attendee.email,
      status: TicketStatus.REGISTERED,
      user: { id: attendee.id, fullName: attendee.fullName },
      event: eventRow,
    });
    prisma.attendanceLog.findMany.mockResolvedValue([
      { checkpointId: 'chk-req-1', scannedAt: new Date() },
      { checkpointId: 'chk-req-2', scannedAt: new Date() },
    ]);
    prisma.certificateTemplate.findUnique.mockResolvedValue({
      id: 'tpl-1',
      eventId: 'evt-1',
      status: CertificateTemplateStatus.DRAFT,
      backgroundBytes: SAMPLE_PNG,
      backgroundMimeType: 'image/png',
      config: createDefaultCertificateConfig(),
    });

    const res = await service.ensureCertificateForTicket('tkt-1');
    expect(res.issued).toBeNull();
    expect(res.reason).toBe('TEMPLATE_INACTIVE');
  });

  it('automatically generates a valid personalized PDF certificate when eligible and template is active', async () => {
    prisma.ticket.findUnique.mockResolvedValue({
      id: 'tkt-1',
      ticketCode: 'TKT-1',
      eventId: 'evt-1',
      userId: attendee.id,
      firstName: 'Ticket',
      lastName: 'Fallback',
      email: attendee.email,
      status: TicketStatus.REGISTERED,
      user: { id: attendee.id, fullName: 'Juan Dela Cruz' },
      event: eventRow,
    });
    prisma.attendanceLog.findMany.mockResolvedValue([
      { checkpointId: 'chk-req-1', scannedAt: new Date() },
      { checkpointId: 'chk-req-2', scannedAt: new Date() },
    ]);

    const cfg = createDefaultCertificateConfig();
    cfg.fields = cfg.fields.map((f) => ({ ...f, enabled: true }));
    cfg.signature.enabled = true;
    cfg.qrCode.enabled = true;

    prisma.certificateTemplate.findUnique.mockResolvedValue({
      id: 'tpl-1',
      eventId: 'evt-1',
      status: CertificateTemplateStatus.ACTIVE,
      backgroundBytes: await makeSamplePdfBuffer(),
      backgroundMimeType: 'application/pdf',
      backgroundWidth: 842,
      backgroundHeight: 595,
      signatureBytes: SAMPLE_PNG,
      signatureMimeType: 'image/png',
      signatoryName: 'Dr. Maria Santos',
      signatoryPosition: 'Event Director',
      config: cfg,
    });

    const result = await service.ensureCertificateForTicket('tkt-1');
    expect(result.issued).toBeTruthy();
    expect(result.issued?.attendeeName).toBe('Juan Dela Cruz');
    expect(result.issued?.certificateCode).toMatch(/^CERT-\d{4}-[A-Z0-9]{6}$/);

    // Verify stored PDF bytes parse cleanly as a real PDF
    const createCall = prisma.issuedCertificate.create.mock.calls[0][0];
    const generatedPdf = await PDFDocument.load(createCall.data.pdfBytes);
    expect(generatedPdf.getPageCount()).toBe(1);

    // Calling again returns existing certificate without creating a duplicate
    prisma.issuedCertificate.findUnique.mockResolvedValueOnce({
      id: 'cert-row-1',
      ...createCall.data,
    });
    const secondCall = await service.ensureCertificateForTicket('tkt-1');
    expect(secondCall.reason).toBe('ALREADY_ISSUED');
    expect(secondCall.issued?.certificateCode).toBe(result.issued?.certificateCode);
    expect(prisma.issuedCertificate.create).toHaveBeenCalledTimes(1);
  });

  it('blocks another attendee from downloading someone else’s certificate', async () => {
    prisma.issuedCertificate.findUnique.mockResolvedValue({
      id: 'cert-row-1',
      certificateCode: 'CERT-2026-ABC123',
      userId: attendee.id,
      attendeeEmail: attendee.email,
      pdfBytes: Buffer.from('%PDF-1.4'),
      ticket: { userId: attendee.id, email: attendee.email },
      event: { slug: 'tech-expo-2026', organizerId: 'usr-org', organizers: [] },
    });

    await expect(
      service.downloadCertificatePdf(otherAttendee, 'cert-row-1'),
    ).rejects.toThrow(ForbiddenException);

    const own = await service.downloadCertificatePdf(attendee, 'cert-row-1');
    expect(own.fileName).toContain('CERT-2026-ABC123.pdf');
  });

  it('verifies certificate publicly without exposing email or ticket codes', async () => {
    prisma.issuedCertificate.findFirst.mockResolvedValue({
      certificateCode: 'CERT-2026-ABC123',
      attendeeName: 'Juan Dela Cruz',
      eventName: 'Technology and Innovation Expo 2026',
      eventDateText: 'December 15, 2026',
      issuedAt: new Date('2026-12-15T10:00:00Z'),
      signatoryName: 'Dr. Maria Santos',
      signatoryPosition: 'Event Director',
    });

    const verified = await service.verifyCertificate('CERT-2026-ABC123');
    expect(verified.valid).toBe(true);
    expect(verified.attendeeName).toBe('Juan Dela Cruz');
    expect((verified as any).attendeeEmail).toBeUndefined();

    prisma.issuedCertificate.findFirst.mockResolvedValue(null);
    await expect(service.verifyCertificate('CERT-INVALID')).rejects.toThrow(
      NotFoundException,
    );
  });
});
