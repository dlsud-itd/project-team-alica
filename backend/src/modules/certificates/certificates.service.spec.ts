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
import {
  createDefaultCertificateConfig,
  normalizeCertificateConfig,
} from './certificates.types.js';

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

  const attendee1: UserSummaryDto = {
    id: 'usr-att-1',
    email: 'juan@dlsud.edu.ph',
    fullName: 'Juan Dela Cruz',
    role: 'ATTENDEE',
  };

  const attendee2: UserSummaryDto = {
    id: 'usr-att-2',
    email: 'maria@dlsud.edu.ph',
    fullName: 'Maria Cristina Evangelista-Villanueva III',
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
            id: `cert-row-${Math.random().toString(36).slice(2, 6)}`,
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

  it('keeps strictly only Attendee Full Name and Certificate ID in normalized config', () => {
    const normalized = normalizeCertificateConfig({
      fields: [
        { key: 'attendeeName', enabled: true, x: 20, y: 45, width: 60 },
        { key: 'certificateId', enabled: false, x: 12, y: 86, width: 25 },
        { key: 'eventName', enabled: true, x: 10, y: 10, width: 80 },
        { key: 'signatoryName', enabled: true, x: 50, y: 80, width: 30 },
      ],
    });
    expect(normalized.fields.map((f) => f.key)).toEqual([
      'attendeeName',
      'certificateId',
    ]);
    expect(normalized.fields[1].enabled).toBe(false);
  });

  it('rejects non-organizers trying to fetch or configure certificate templates', async () => {
    await expect(
      service.getTemplateForOrganizer(attendee1, 'evt-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects invalid file types on template upload', async () => {
    await expect(
      service.uploadBackground(organizer, 'evt-1', {
        originalname: 'notes.txt',
        mimetype: 'text/plain',
        size: 12,
        buffer: Buffer.from('hello world!'),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('uploads PNG and PDF complete templates and preserves PDF page dimensions', async () => {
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
      originalname: 'complete-certificate.pdf',
      mimetype: 'application/pdf',
      size: pdfBuf.length,
      buffer: pdfBuf,
    });
    expect(pdfRes.hasBackground).toBe(true);
    expect(pdfRes.backgroundMimeType).toBe('application/pdf');
    expect(pdfRes.backgroundWidth).toBe(842);
    expect(pdfRes.backgroundHeight).toBe(595);
  });

  it('prevents activation if template is missing or Attendee Full Name is disabled', async () => {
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
      userId: attendee1.id,
      firstName: 'Juan',
      lastName: 'Dela Cruz',
      email: attendee1.email,
      status: TicketStatus.REGISTERED,
      user: { id: attendee1.id, fullName: attendee1.fullName },
      event: eventRow,
    });

    prisma.attendanceLog.findMany.mockResolvedValue([
      { checkpointId: 'chk-req-1', scannedAt: new Date() },
      { checkpointId: 'chk-opt-1', scannedAt: new Date() },
    ]);

    const incomplete = await service.ensureCertificateForTicket('tkt-1');
    expect(incomplete.issued).toBeNull();
    expect(incomplete.reason).toBe('NOT_ELIGIBLE');
    expect(prisma.issuedCertificate.create).not.toHaveBeenCalled();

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
      userId: attendee1.id,
      firstName: 'Juan',
      lastName: 'Dela Cruz',
      email: attendee1.email,
      status: TicketStatus.REGISTERED,
      user: { id: attendee1.id, fullName: attendee1.fullName },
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

  it('issues unique personalized PDFs for multiple eligible attendees, handles long names, and is idempotent', async () => {
    const cfg = createDefaultCertificateConfig();
    prisma.certificateTemplate.findUnique.mockResolvedValue({
      id: 'tpl-1',
      eventId: 'evt-1',
      status: CertificateTemplateStatus.ACTIVE,
      backgroundBytes: await makeSamplePdfBuffer(),
      backgroundMimeType: 'application/pdf',
      backgroundWidth: 842,
      backgroundHeight: 595,
      config: cfg,
    });
    prisma.attendanceLog.findMany.mockResolvedValue([
      { checkpointId: 'chk-req-1', scannedAt: new Date() },
      { checkpointId: 'chk-req-2', scannedAt: new Date() },
    ]);

    // Attendee 1
    prisma.ticket.findUnique.mockResolvedValueOnce({
      id: 'tkt-1',
      ticketCode: 'TKT-1',
      eventId: 'evt-1',
      userId: attendee1.id,
      firstName: 'Ticket',
      lastName: 'Fallback',
      email: attendee1.email,
      status: TicketStatus.REGISTERED,
      user: { id: attendee1.id, fullName: attendee1.fullName },
      event: eventRow,
    });
    const res1 = await service.ensureCertificateForTicket('tkt-1');
    expect(res1.issued?.attendeeName).toBe('Juan Dela Cruz');
    expect(res1.issued?.certificateCode).toMatch(/^CERT-\d{4}-[A-Z0-9]{6}$/);

    const firstPdf = await PDFDocument.load(
      prisma.issuedCertificate.create.mock.calls[0][0].data.pdfBytes,
    );
    expect(firstPdf.getPageCount()).toBe(1);

    // Attendee 2 with very long name
    prisma.ticket.findUnique.mockResolvedValueOnce({
      id: 'tkt-2',
      ticketCode: 'TKT-2',
      eventId: 'evt-1',
      userId: attendee2.id,
      firstName: 'Maria',
      lastName: 'Evangelista',
      email: attendee2.email,
      status: TicketStatus.REGISTERED,
      user: { id: attendee2.id, fullName: attendee2.fullName },
      event: eventRow,
    });
    const res2 = await service.ensureCertificateForTicket('tkt-2');
    expect(res2.issued?.attendeeName).toBe(
      'Maria Cristina Evangelista-Villanueva III',
    );
    expect(res2.issued?.certificateCode).not.toBe(res1.issued?.certificateCode);

    const secondPdf = await PDFDocument.load(
      prisma.issuedCertificate.create.mock.calls[1][0].data.pdfBytes,
    );
    expect(secondPdf.getPageCount()).toBe(1);

    // Re-running for Attendee 1 returns existing record with same ID and no duplicate creation
    prisma.issuedCertificate.findUnique.mockResolvedValueOnce({
      id: 'cert-row-1',
      ...prisma.issuedCertificate.create.mock.calls[0][0].data,
    });
    const repeat = await service.ensureCertificateForTicket('tkt-1');
    expect(repeat.reason).toBe('ALREADY_ISSUED');
    expect(repeat.issued?.certificateCode).toBe(res1.issued?.certificateCode);
    expect(prisma.issuedCertificate.create).toHaveBeenCalledTimes(2);
  });

  it('supports disabling visible Certificate ID while still persisting a unique certificateCode', async () => {
    const cfg = createDefaultCertificateConfig();
    cfg.fields = cfg.fields.map((f) =>
      f.key === 'certificateId' ? { ...f, enabled: false } : f,
    );

    prisma.certificateTemplate.findUnique.mockResolvedValue({
      id: 'tpl-1',
      eventId: 'evt-1',
      status: CertificateTemplateStatus.ACTIVE,
      backgroundBytes: SAMPLE_PNG,
      backgroundMimeType: 'image/png',
      backgroundWidth: 1122,
      backgroundHeight: 794,
      config: cfg,
    });
    prisma.ticket.findUnique.mockResolvedValue({
      id: 'tkt-1',
      ticketCode: 'TKT-1',
      eventId: 'evt-1',
      userId: attendee1.id,
      firstName: 'Juan',
      lastName: 'Dela Cruz',
      email: attendee1.email,
      status: TicketStatus.REGISTERED,
      user: { id: attendee1.id, fullName: attendee1.fullName },
      event: eventRow,
    });
    prisma.attendanceLog.findMany.mockResolvedValue([
      { checkpointId: 'chk-req-1', scannedAt: new Date() },
      { checkpointId: 'chk-req-2', scannedAt: new Date() },
    ]);

    const res = await service.ensureCertificateForTicket('tkt-1');
    expect(res.issued?.certificateCode).toMatch(/^CERT-\d{4}-[A-Z0-9]{6}$/);
    const savedBytes =
      prisma.issuedCertificate.create.mock.calls[0][0].data.pdfBytes;
    const pdf = await PDFDocument.load(savedBytes);
    expect(pdf.getPageCount()).toBe(1);
  });

  it('blocks another attendee from downloading someone else’s certificate', async () => {
    prisma.issuedCertificate.findUnique.mockResolvedValue({
      id: 'cert-row-1',
      certificateCode: 'CERT-2026-ABC123',
      userId: attendee1.id,
      attendeeEmail: attendee1.email,
      pdfBytes: Buffer.from('%PDF-1.4'),
      ticket: {
        id: 'tkt-1',
        ticketCode: 'TKT-1',
        eventId: 'evt-1',
        userId: attendee1.id,
        email: attendee1.email,
      },
      event: {
        slug: 'tech-expo-2026',
        title: eventRow.title,
        organizerId: 'usr-org',
        deletedAt: null,
        organizers: [],
      },
    });
    prisma.attendanceLog.findMany.mockResolvedValue([
      { checkpointId: 'chk-req-1', scannedAt: new Date() },
      { checkpointId: 'chk-req-2', scannedAt: new Date() },
    ]);

    await expect(
      service.downloadCertificatePdf(attendee2, 'cert-row-1'),
    ).rejects.toThrow(ForbiddenException);

    const own = await service.downloadCertificatePdf(attendee1, 'cert-row-1');
    expect(own.fileName).toContain('CERT-2026-ABC123.pdf');
  });

  it('locks an issued certificate on a live event when a new required booth is added and unlocks once visited', async () => {
    prisma.ticket.findFirst.mockResolvedValue({
      id: 'tkt-1',
      ticketCode: 'TKT-1',
      eventId: 'evt-1',
      event: { title: eventRow.title, organizerId: eventRow.organizerId },
    });
    prisma.certificateTemplate.findUnique.mockResolvedValue({
      status: CertificateTemplateStatus.ACTIVE,
      backgroundBytes: SAMPLE_PNG,
    });
    prisma.issuedCertificate.findUnique.mockResolvedValue({
      id: 'cert-row-1',
      certificateCode: 'CERT-2026-ABC123',
      eventId: 'evt-1',
      eventName: eventRow.title,
      eventDateText: 'December 15, 2026',
      attendeeName: attendee1.fullName,
      issuedAt: new Date('2026-12-15T10:00:00Z'),
    });
    // Attendee visited chk-req-1 only; chk-req-2 was added later
    prisma.attendanceLog.findMany.mockResolvedValue([
      { checkpointId: 'chk-req-1', scannedAt: new Date() },
    ]);

    const lockedStatus = await service.getMyCertificateForEvent(
      attendee1,
      'evt-1',
    );
    expect(lockedStatus.state).toBe('IN_PROGRESS');
    expect(lockedStatus.certificate).toBeNull();
    expect(lockedStatus.message).toContain('1 remaining');

    // Once chk-req-2 is visited, the existing certificate returns as READY
    prisma.attendanceLog.findMany.mockResolvedValue([
      { checkpointId: 'chk-req-1', scannedAt: new Date() },
      { checkpointId: 'chk-req-2', scannedAt: new Date() },
    ]);
    const unlockedStatus = await service.getMyCertificateForEvent(
      attendee1,
      'evt-1',
    );
    expect(unlockedStatus.state).toBe('READY');
    expect(unlockedStatus.certificate?.certificateCode).toBe(
      'CERT-2026-ABC123',
    );
  });

  it('filters locked live certificates in getMyCertificates while keeping deleted-event certificates without loading pdfBytes', async () => {
    prisma.issuedCertificate.findMany.mockResolvedValue([
      {
        id: 'cert-unlocked',
        certificateCode: 'CERT-2026-UNLOCKED',
        eventId: 'evt-1',
        eventName: 'Live Unlocked Event',
        eventDateText: 'Dec 15, 2026',
        attendeeName: attendee1.fullName,
        issuedAt: new Date('2026-12-15T10:00:00Z'),
        ticket: { id: 'tkt-1', ticketCode: 'TKT-1', eventId: 'evt-1' },
        event: { deletedAt: null },
      },
      {
        id: 'cert-locked',
        certificateCode: 'CERT-2026-LOCKED',
        eventId: 'evt-2',
        eventName: 'Live Locked Event',
        eventDateText: 'Dec 16, 2026',
        attendeeName: attendee1.fullName,
        issuedAt: new Date('2026-12-16T10:00:00Z'),
        ticket: { id: 'tkt-2', ticketCode: 'TKT-2', eventId: 'evt-2' },
        event: { deletedAt: null },
      },
      {
        id: 'cert-deleted',
        certificateCode: 'CERT-2026-DELETED',
        eventId: 'evt-3',
        eventName: 'Deleted Event',
        eventDateText: 'Dec 17, 2026',
        attendeeName: attendee1.fullName,
        issuedAt: new Date('2026-12-17T10:00:00Z'),
        ticket: { id: 'tkt-3', ticketCode: 'TKT-3', eventId: 'evt-3' },
        event: { deletedAt: new Date('2026-12-18T00:00:00Z') },
      },
    ]);
    prisma.checkpoint.findMany.mockResolvedValue([
      { id: 'cp-1', eventId: 'evt-1' },
      { id: 'cp-2', eventId: 'evt-2' },
      { id: 'cp-3', eventId: 'evt-3' },
    ]);
    // Only evt-1's required checkpoint is visited (matched via case-insensitive ticketCode)
    prisma.attendanceLog.findMany.mockResolvedValue([
      { checkpointId: 'cp-1', ticketId: null, ticketCode: 'tkt-1' },
    ]);

    const result = await service.getMyCertificates(attendee1);
    expect(result.map((c) => c.certificateCode)).toEqual([
      'CERT-2026-UNLOCKED',
      'CERT-2026-DELETED',
    ]);

    const findManyArg = prisma.issuedCertificate.findMany.mock.calls[0][0];
    expect(findManyArg.select).toBeDefined();
    expect(findManyArg.select.pdfBytes).toBeUndefined();
    expect(prisma.checkpoint.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.attendanceLog.findMany).toHaveBeenCalledTimes(1);
  });

  it('blocks attendee PDF download when locked but allows organizer and deleted-event downloads', async () => {
    const lockedCert = {
      id: 'cert-locked',
      certificateCode: 'CERT-2026-LOCKED',
      userId: attendee1.id,
      attendeeEmail: attendee1.email,
      pdfBytes: Buffer.from('%PDF-1.4'),
      ticket: {
        id: 'tkt-1',
        ticketCode: 'TKT-1',
        eventId: 'evt-1',
        userId: attendee1.id,
        email: attendee1.email,
      },
      event: {
        slug: 'tech-expo-2026',
        title: eventRow.title,
        organizerId: 'usr-org',
        deletedAt: null,
        organizers: [],
      },
    };
    prisma.issuedCertificate.findUnique.mockResolvedValue(lockedCert);
    prisma.attendanceLog.findMany.mockResolvedValue([]);

    await expect(
      service.downloadCertificatePdf(attendee1, 'cert-locked'),
    ).rejects.toThrow(ForbiddenException);

    const orgDownload = await service.downloadCertificatePdf(
      organizer,
      'cert-locked',
    );
    expect(orgDownload.fileName).toContain('CERT-2026-LOCKED.pdf');

    prisma.issuedCertificate.findUnique.mockResolvedValue({
      ...lockedCert,
      event: {
        ...lockedCert.event,
        deletedAt: new Date('2026-12-18T00:00:00Z'),
      },
    });
    const deletedDownload = await service.downloadCertificatePdf(
      attendee1,
      'cert-locked',
    );
    expect(deletedDownload.fileName).toContain('CERT-2026-LOCKED.pdf');
  });

  it('verifies certificate publicly without exposing email or ticket codes and rejects locked live certificates', async () => {
    prisma.issuedCertificate.findFirst.mockResolvedValue({
      certificateCode: 'CERT-2026-ABC123',
      attendeeName: 'Juan Dela Cruz',
      eventName: 'Technology and Innovation Expo 2026',
      eventDateText: 'December 15, 2026',
      issuedAt: new Date('2026-12-15T10:00:00Z'),
      ticket: { id: 'tkt-1', ticketCode: 'TKT-1', eventId: 'evt-1' },
      event: { title: eventRow.title, organizerId: 'usr-org', deletedAt: null },
    });
    prisma.attendanceLog.findMany.mockResolvedValue([
      { checkpointId: 'chk-req-1', scannedAt: new Date() },
      { checkpointId: 'chk-req-2', scannedAt: new Date() },
    ]);

    const verified = await service.verifyCertificate('CERT-2026-ABC123');
    expect(verified.valid).toBe(true);
    expect(verified.attendeeName).toBe('Juan Dela Cruz');
    expect((verified as any).attendeeEmail).toBeUndefined();

    // Locked when a required booth is missing
    prisma.attendanceLog.findMany.mockResolvedValue([]);
    await expect(service.verifyCertificate('CERT-2026-ABC123')).rejects.toThrow(
      NotFoundException,
    );

    // Deleted event keeps verification working even with unvisited booths
    prisma.issuedCertificate.findFirst.mockResolvedValue({
      certificateCode: 'CERT-2026-ABC123',
      attendeeName: 'Juan Dela Cruz',
      eventName: 'Technology and Innovation Expo 2026',
      eventDateText: 'December 15, 2026',
      issuedAt: new Date('2026-12-15T10:00:00Z'),
      ticket: { id: 'tkt-1', ticketCode: 'TKT-1', eventId: 'evt-1' },
      event: {
        title: eventRow.title,
        organizerId: 'usr-org',
        deletedAt: new Date('2026-12-18T00:00:00Z'),
      },
    });
    const deletedVerified = await service.verifyCertificate('CERT-2026-ABC123');
    expect(deletedVerified.valid).toBe(true);

    prisma.issuedCertificate.findFirst.mockResolvedValue(null);
    await expect(service.verifyCertificate('CERT-INVALID')).rejects.toThrow(
      NotFoundException,
    );
  });
});
