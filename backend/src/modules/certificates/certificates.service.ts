import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CertificateTemplateStatus, Prisma, TicketStatus } from '@prisma/client';
import { PDFDocument } from 'pdf-lib';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { UserSummaryDto } from '../auth/auth.service.js';
import {
  computeTicketProgress,
  findTicketByAnyCode,
  STAMP_CHECKPOINT_TYPES,
  type CertificationSummaryDto,
} from '../checkpoints/ticket-progress.js';
import { generateCertificatePdf } from './certificate-pdf.generator.js';
import {
  ALLOWED_CERTIFICATE_BACKGROUND_MIMES,
  ALLOWED_SIGNATURE_MIMES,
  createDefaultCertificateConfig,
  formatEventDateRange,
  formatIssuedDate,
  MAX_BACKGROUND_BYTES,
  MAX_SIGNATURE_BYTES,
  normalizeCertificateConfig,
  type CertificateTemplateConfig,
} from './certificates.types.js';

export interface UploadedFilePayload {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Uint8Array;
}

export interface OrganizerCertificateTemplateDto {
  eventId: string;
  eventName: string;
  eventDateText: string;
  configurationStatus: 'NOT_CONFIGURED' | 'DRAFT' | 'ACTIVE';
  hasRequiredBooths: boolean;
  requiredBoothsCount: number;
  issuedCount: number;
  hasBackground: boolean;
  backgroundFileName: string | null;
  backgroundMimeType: string | null;
  backgroundDataUrl: string | null;
  backgroundPreviewUrl: string | null;
  backgroundWidth: number | null;
  backgroundHeight: number | null;
  hasSignature: boolean;
  signatureFileName: string | null;
  signatureMimeType: string | null;
  signatureDataUrl: string | null;
  signatureWidth: number | null;
  signatureHeight: number | null;
  signatoryName: string;
  signatoryPosition: string;
  config: CertificateTemplateConfig;
  activatedAt: string | null;
  updatedAt: string | null;
}

export interface UpdateCertificateTemplateDto {
  signatoryName?: string;
  signatoryPosition?: string;
  backgroundPreviewUrl?: string | null;
  config?: unknown;
}

export interface IssuedCertificateSummaryDto {
  id: string;
  certificateCode: string;
  eventId: string;
  eventName: string;
  eventDateText: string;
  attendeeName: string;
  issuedAt: string;
  signatoryName: string | null;
  signatoryPosition: string | null;
  verificationUrl: string;
}

export type AttendeeCertificateState =
  | 'NOT_REGISTERED'
  | 'IN_PROGRESS'
  | 'NO_REQUIRED_BOOTHS'
  | 'TEMPLATE_UNAVAILABLE'
  | 'READY'
  | 'GENERATION_FAILED';

export interface AttendeeCertificateStatusDto {
  state: AttendeeCertificateState;
  eventId: string;
  eventName: string;
  templateActive: boolean;
  certification: CertificationSummaryDto | null;
  certificate: IssuedCertificateSummaryDto | null;
  message: string;
}

export interface CertificateVerificationDto {
  valid: boolean;
  certificateCode: string;
  attendeeName: string;
  eventName: string;
  eventDateText: string;
  issuedAt: string;
  signatoryName: string | null;
  signatoryPosition: string | null;
}

const CERT_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function bytesToDataUrl(
  bytes: Uint8Array | Buffer | null | undefined,
  mimeType: string | null | undefined,
): string | null {
  if (!bytes || !mimeType || bytes.length === 0) return null;
  const base64 = Buffer.from(bytes).toString('base64');
  return `data:${mimeType};base64,${base64}`;
}

function detectImageOrPdfMime(buffer: Uint8Array): string | null {
  if (buffer.length < 4) return null;
  // %PDF
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    return 'application/pdf';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  return null;
}

function extractImageDimensions(
  buffer: Uint8Array,
  mimeType: string,
): { width: number; height: number } | null {
  if (mimeType === 'image/png' && buffer.length >= 24) {
    const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    if (width > 0 && height > 0) return { width, height };
  }
  if (mimeType === 'image/jpeg') {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      const len = (buffer[offset + 2] << 8) | buffer[offset + 3];
      // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        const height = (buffer[offset + 5] << 8) | buffer[offset + 6];
        const width = (buffer[offset + 7] << 8) | buffer[offset + 8];
        if (width > 0 && height > 0) return { width, height };
      }
      if (len < 2) break;
      offset += 2 + len;
    }
  }
  return null;
}

@Injectable()
export class CertificatesService {
  private readonly logger = new Logger(CertificatesService.name);

  constructor(private readonly prisma: PrismaService) {}

  private resolveFrontendOrigin(originBaseUrl?: string): string {
    const envOrigin = process.env.FRONTEND_URL?.trim();
    const raw = (envOrigin || originBaseUrl || 'http://localhost:4200').trim();
    return raw.replace(/\/+$/, '');
  }

  private async findManageableEvent(user: UserSummaryDto, eventId: string) {
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      include: {
        organizers: { select: { userId: true } },
      },
    });
    if (!event) {
      throw new NotFoundException(`Event with ID '${eventId}' not found`);
    }
    const isOrganizer =
      user.role === 'ADMIN' ||
      event.organizerId === user.id ||
      event.organizers.some((o) => o.userId === user.id);
    if (!isOrganizer) {
      throw new ForbiddenException(
        'Only authorized organizers for this event can manage certificates.',
      );
    }
    return event;
  }

  private async getCertificationStatsForEvent(eventId: string) {
    const requiredBoothsCount = await this.prisma.checkpoint.count({
      where: {
        eventId,
        isActive: true,
        deletedAt: null,
        type: { in: STAMP_CHECKPOINT_TYPES },
        requiredForCertification: true,
      },
    });
    const issuedCount = await this.prisma.issuedCertificate.count({
      where: { eventId },
    });
    return {
      hasRequiredBooths: requiredBoothsCount > 0,
      requiredBoothsCount,
      issuedCount,
    };
  }

  private buildTemplateDto(
    event: { id: string; title: string; startDate: Date; endDate: Date },
    template: {
      status: CertificateTemplateStatus;
      backgroundFileName: string | null;
      backgroundMimeType: string | null;
      backgroundBytes: Uint8Array | Buffer | null;
      backgroundPreviewUrl: string | null;
      backgroundWidth: number | null;
      backgroundHeight: number | null;
      signatureFileName: string | null;
      signatureMimeType: string | null;
      signatureBytes: Uint8Array | Buffer | null;
      signatureWidth: number | null;
      signatureHeight: number | null;
      signatoryName: string | null;
      signatoryPosition: string | null;
      config: unknown;
      activatedAt: Date | null;
      updatedAt: Date;
    } | null,
    stats: {
      hasRequiredBooths: boolean;
      requiredBoothsCount: number;
      issuedCount: number;
    },
  ): OrganizerCertificateTemplateDto {
    const config = template
      ? normalizeCertificateConfig(template.config)
      : createDefaultCertificateConfig();

    const hasBackground = Boolean(
      template?.backgroundBytes && template.backgroundBytes.length > 0,
    );
    const hasSignature = Boolean(
      template?.signatureBytes && template.signatureBytes.length > 0,
    );

    const configurationStatus: OrganizerCertificateTemplateDto['configurationStatus'] =
      !template
        ? 'NOT_CONFIGURED'
        : template.status === CertificateTemplateStatus.ACTIVE
          ? 'ACTIVE'
          : 'DRAFT';

    const backgroundDataUrl =
      hasBackground && template?.backgroundMimeType !== 'application/pdf'
        ? bytesToDataUrl(template?.backgroundBytes, template?.backgroundMimeType)
        : null;

    return {
      eventId: event.id,
      eventName: event.title,
      eventDateText: formatEventDateRange(event.startDate, event.endDate),
      configurationStatus,
      hasRequiredBooths: stats.hasRequiredBooths,
      requiredBoothsCount: stats.requiredBoothsCount,
      issuedCount: stats.issuedCount,
      hasBackground,
      backgroundFileName: template?.backgroundFileName ?? null,
      backgroundMimeType: template?.backgroundMimeType ?? null,
      backgroundDataUrl,
      backgroundPreviewUrl: template?.backgroundPreviewUrl ?? null,
      backgroundWidth: template?.backgroundWidth ?? null,
      backgroundHeight: template?.backgroundHeight ?? null,
      hasSignature,
      signatureFileName: template?.signatureFileName ?? null,
      signatureMimeType: template?.signatureMimeType ?? null,
      signatureDataUrl: hasSignature
        ? bytesToDataUrl(template?.signatureBytes, template?.signatureMimeType)
        : null,
      signatureWidth: template?.signatureWidth ?? null,
      signatureHeight: template?.signatureHeight ?? null,
      signatoryName: template?.signatoryName ?? '',
      signatoryPosition: template?.signatoryPosition ?? '',
      config,
      activatedAt: template?.activatedAt
        ? template.activatedAt.toISOString()
        : null,
      updatedAt: template?.updatedAt ? template.updatedAt.toISOString() : null,
    };
  }

  async getTemplateForOrganizer(
    user: UserSummaryDto,
    eventId: string,
  ): Promise<OrganizerCertificateTemplateDto> {
    const event = await this.findManageableEvent(user, eventId);
    const [template, stats] = await Promise.all([
      this.prisma.certificateTemplate.findUnique({ where: { eventId } }),
      this.getCertificationStatsForEvent(eventId),
    ]);
    return this.buildTemplateDto(event, template, stats);
  }

  async getTemplateBackgroundFile(
    user: UserSummaryDto,
    eventId: string,
  ): Promise<{ bytes: Uint8Array; mimeType: string; fileName: string }> {
    await this.findManageableEvent(user, eventId);
    const template = await this.prisma.certificateTemplate.findUnique({
      where: { eventId },
      select: {
        backgroundBytes: true,
        backgroundMimeType: true,
        backgroundFileName: true,
      },
    });
    if (!template?.backgroundBytes || !template.backgroundMimeType) {
      throw new NotFoundException('No certificate background uploaded yet.');
    }
    return {
      bytes: new Uint8Array(template.backgroundBytes),
      mimeType: template.backgroundMimeType,
      fileName: template.backgroundFileName || 'certificate-background',
    };
  }

  async uploadBackground(
    user: UserSummaryDto,
    eventId: string,
    file: UploadedFilePayload | undefined,
    opts?: {
      previewDataUrl?: string;
      width?: number;
      height?: number;
    },
  ): Promise<OrganizerCertificateTemplateDto> {
    const event = await this.findManageableEvent(user, eventId);

    if (!file?.buffer?.length) {
      throw new BadRequestException(
        'Please select a certificate background file (PDF, PNG, or JPG).',
      );
    }
    if (file.buffer.length > MAX_BACKGROUND_BYTES) {
      throw new BadRequestException(
        'Certificate background file must be 8MB or smaller.',
      );
    }

    const detectedMime = detectImageOrPdfMime(file.buffer);
    if (
      !detectedMime ||
      !ALLOWED_CERTIFICATE_BACKGROUND_MIMES.includes(detectedMime as any)
    ) {
      throw new BadRequestException(
        'Unsupported file format. Please upload a valid PDF, PNG, or JPG/JPEG file.',
      );
    }

    let width =
      opts?.width && Number.isFinite(opts.width) && opts.width > 0
        ? opts.width
        : null;
    let height =
      opts?.height && Number.isFinite(opts.height) && opts.height > 0
        ? opts.height
        : null;

    if (detectedMime === 'application/pdf') {
      try {
        const pdfDoc = await PDFDocument.load(file.buffer);
        if (pdfDoc.getPageCount() < 1) {
          throw new BadRequestException(
            'The uploaded PDF has no pages. Please upload a valid certificate PDF.',
          );
        }
        const firstPage = pdfDoc.getPage(0);
        width = firstPage.getWidth();
        height = firstPage.getHeight();
      } catch (err) {
        if (err instanceof BadRequestException) throw err;
        throw new BadRequestException(
          'Unable to read the uploaded PDF file. Please verify it is not password-protected or corrupted.',
        );
      }
    } else {
      const dims = extractImageDimensions(file.buffer, detectedMime);
      if (dims) {
        width = dims.width;
        height = dims.height;
      }
    }

    const previewUrl =
      detectedMime === 'application/pdf' &&
      typeof opts?.previewDataUrl === 'string' &&
      opts.previewDataUrl.startsWith('data:image/')
        ? opts.previewDataUrl
        : null;

    const existing = await this.prisma.certificateTemplate.findUnique({
      where: { eventId },
    });

    const config = existing
      ? normalizeCertificateConfig(existing.config)
      : createDefaultCertificateConfig();

    const saved = await this.prisma.certificateTemplate.upsert({
      where: { eventId },
      create: {
        eventId,
        status: CertificateTemplateStatus.DRAFT,
        backgroundFileName: file.originalname || 'certificate-background',
        backgroundMimeType: detectedMime,
        backgroundBytes: Buffer.from(file.buffer),
        backgroundPreviewUrl: previewUrl,
        backgroundWidth: width ?? 1122,
        backgroundHeight: height ?? 794,
        config: config as unknown as Prisma.InputJsonValue,
      },
      update: {
        backgroundFileName: file.originalname || 'certificate-background',
        backgroundMimeType: detectedMime,
        backgroundBytes: Buffer.from(file.buffer),
        backgroundPreviewUrl: previewUrl,
        backgroundWidth: width ?? 1122,
        backgroundHeight: height ?? 794,
      },
    });

    const stats = await this.getCertificationStatsForEvent(eventId);
    return this.buildTemplateDto(event, saved, stats);
  }

  async removeBackground(
    user: UserSummaryDto,
    eventId: string,
  ): Promise<OrganizerCertificateTemplateDto> {
    const event = await this.findManageableEvent(user, eventId);
    const existing = await this.prisma.certificateTemplate.findUnique({
      where: { eventId },
    });

    if (!existing) {
      const stats = await this.getCertificationStatsForEvent(eventId);
      return this.buildTemplateDto(event, null, stats);
    }

    const updated = await this.prisma.certificateTemplate.update({
      where: { eventId },
      data: {
        status: CertificateTemplateStatus.DRAFT,
        activatedAt: null,
        backgroundFileName: null,
        backgroundMimeType: null,
        backgroundBytes: null,
        backgroundPreviewUrl: null,
        backgroundWidth: null,
        backgroundHeight: null,
      },
    });

    const stats = await this.getCertificationStatsForEvent(eventId);
    return this.buildTemplateDto(event, updated, stats);
  }

  async uploadSignature(
    user: UserSummaryDto,
    eventId: string,
    file: UploadedFilePayload | undefined,
    opts?: { width?: number; height?: number },
  ): Promise<OrganizerCertificateTemplateDto> {
    const event = await this.findManageableEvent(user, eventId);

    if (!file?.buffer?.length) {
      throw new BadRequestException(
        'Please select a signature image file (PNG or JPG).',
      );
    }
    if (file.buffer.length > MAX_SIGNATURE_BYTES) {
      throw new BadRequestException(
        'Signature image file must be 4MB or smaller.',
      );
    }

    const detectedMime = detectImageOrPdfMime(file.buffer);
    if (!detectedMime || !ALLOWED_SIGNATURE_MIMES.includes(detectedMime as any)) {
      throw new BadRequestException(
        'Unsupported signature file format. Please upload a PNG or JPG/JPEG image.',
      );
    }

    const dims = extractImageDimensions(file.buffer, detectedMime);
    const width = dims?.width ?? opts?.width ?? 400;
    const height = dims?.height ?? opts?.height ?? 160;

    const existing = await this.prisma.certificateTemplate.findUnique({
      where: { eventId },
    });
    const config = existing
      ? normalizeCertificateConfig(existing.config)
      : createDefaultCertificateConfig();
    config.signature.enabled = true;

    const saved = await this.prisma.certificateTemplate.upsert({
      where: { eventId },
      create: {
        eventId,
        status: CertificateTemplateStatus.DRAFT,
        signatureFileName: file.originalname || 'signature.png',
        signatureMimeType: detectedMime,
        signatureBytes: Buffer.from(file.buffer),
        signatureWidth: width,
        signatureHeight: height,
        config: config as unknown as Prisma.InputJsonValue,
      },
      update: {
        signatureFileName: file.originalname || 'signature.png',
        signatureMimeType: detectedMime,
        signatureBytes: Buffer.from(file.buffer),
        signatureWidth: width,
        signatureHeight: height,
        config: config as unknown as Prisma.InputJsonValue,
      },
    });

    const stats = await this.getCertificationStatsForEvent(eventId);
    return this.buildTemplateDto(event, saved, stats);
  }

  async removeSignature(
    user: UserSummaryDto,
    eventId: string,
  ): Promise<OrganizerCertificateTemplateDto> {
    const event = await this.findManageableEvent(user, eventId);
    const existing = await this.prisma.certificateTemplate.findUnique({
      where: { eventId },
    });
    if (!existing) {
      const stats = await this.getCertificationStatsForEvent(eventId);
      return this.buildTemplateDto(event, null, stats);
    }

    const config = normalizeCertificateConfig(existing.config);
    config.signature.enabled = false;

    const updated = await this.prisma.certificateTemplate.update({
      where: { eventId },
      data: {
        signatureFileName: null,
        signatureMimeType: null,
        signatureBytes: null,
        signatureWidth: null,
        signatureHeight: null,
        config: config as unknown as Prisma.InputJsonValue,
      },
    });

    const stats = await this.getCertificationStatsForEvent(eventId);
    return this.buildTemplateDto(event, updated, stats);
  }

  async saveTemplateConfig(
    user: UserSummaryDto,
    eventId: string,
    dto: UpdateCertificateTemplateDto,
  ): Promise<OrganizerCertificateTemplateDto> {
    const event = await this.findManageableEvent(user, eventId);
    const existing = await this.prisma.certificateTemplate.findUnique({
      where: { eventId },
    });

    const normalizedConfig =
      dto.config !== undefined
        ? normalizeCertificateConfig(dto.config)
        : existing
          ? normalizeCertificateConfig(existing.config)
          : createDefaultCertificateConfig();

    const attendeeNameField = normalizedConfig.fields.find(
      (f) => f.key === 'attendeeName',
    );
    if (
      existing?.status === CertificateTemplateStatus.ACTIVE &&
      (!existing.backgroundBytes || !attendeeNameField?.enabled)
    ) {
      throw new BadRequestException(
        'An active certificate template must keep a valid background and the Attendee Full Name field enabled.',
      );
    }

    const signatoryName =
      dto.signatoryName !== undefined
        ? dto.signatoryName.trim() || null
        : existing?.signatoryName ?? null;
    const signatoryPosition =
      dto.signatoryPosition !== undefined
        ? dto.signatoryPosition.trim() || null
        : existing?.signatoryPosition ?? null;

    const backgroundPreviewUrl =
      dto.backgroundPreviewUrl !== undefined
        ? typeof dto.backgroundPreviewUrl === 'string' &&
          dto.backgroundPreviewUrl.startsWith('data:image/')
          ? dto.backgroundPreviewUrl
          : existing?.backgroundPreviewUrl ?? null
        : existing?.backgroundPreviewUrl ?? null;

    const saved = await this.prisma.certificateTemplate.upsert({
      where: { eventId },
      create: {
        eventId,
        status: CertificateTemplateStatus.DRAFT,
        signatoryName,
        signatoryPosition,
        backgroundPreviewUrl,
        config: normalizedConfig as unknown as Prisma.InputJsonValue,
      },
      update: {
        signatoryName,
        signatoryPosition,
        backgroundPreviewUrl,
        config: normalizedConfig as unknown as Prisma.InputJsonValue,
      },
    });

    const stats = await this.getCertificationStatsForEvent(eventId);
    return this.buildTemplateDto(event, saved, stats);
  }

  async activateTemplate(
    user: UserSummaryDto,
    eventId: string,
    dto?: UpdateCertificateTemplateDto,
  ): Promise<OrganizerCertificateTemplateDto> {
    if (dto) {
      await this.saveTemplateConfig(user, eventId, dto);
    }

    const event = await this.findManageableEvent(user, eventId);
    const template = await this.prisma.certificateTemplate.findUnique({
      where: { eventId },
    });

    if (
      !template ||
      !template.backgroundBytes ||
      template.backgroundBytes.length === 0 ||
      !template.backgroundMimeType
    ) {
      throw new BadRequestException(
        'Please upload a certificate background (PDF, PNG, or JPG) before activating.',
      );
    }

    const config = normalizeCertificateConfig(template.config);
    const attendeeField = config.fields.find((f) => f.key === 'attendeeName');
    if (!attendeeField || !attendeeField.enabled) {
      throw new BadRequestException(
        'The Attendee Full Name field must be enabled and positioned on the certificate before activating.',
      );
    }

    const updated = await this.prisma.certificateTemplate.update({
      where: { eventId },
      data: {
        status: CertificateTemplateStatus.ACTIVE,
        activatedAt: new Date(),
      },
    });

    this.logger.log(
      `Certificate template activated for event '${eventId}' by user '${user.id}'`,
    );

    const stats = await this.getCertificationStatsForEvent(eventId);
    return this.buildTemplateDto(event, updated, stats);
  }

  async deactivateTemplate(
    user: UserSummaryDto,
    eventId: string,
  ): Promise<OrganizerCertificateTemplateDto> {
    const event = await this.findManageableEvent(user, eventId);
    const existing = await this.prisma.certificateTemplate.findUnique({
      where: { eventId },
    });
    if (!existing) {
      throw new NotFoundException(
        'No certificate configuration found for this event.',
      );
    }

    const updated = await this.prisma.certificateTemplate.update({
      where: { eventId },
      data: {
        status: CertificateTemplateStatus.DRAFT,
      },
    });

    const stats = await this.getCertificationStatsForEvent(eventId);
    return this.buildTemplateDto(event, updated, stats);
  }

  async generateSamplePreviewPdfForOrganizer(
    user: UserSummaryDto,
    eventId: string,
    originBaseUrl?: string,
  ): Promise<{ bytes: Uint8Array; fileName: string }> {
    const event = await this.findManageableEvent(user, eventId);
    const template = await this.prisma.certificateTemplate.findUnique({
      where: { eventId },
    });
    if (!template?.backgroundBytes || !template.backgroundMimeType) {
      throw new BadRequestException(
        'Upload a certificate background first to generate a PDF preview.',
      );
    }

    const config = normalizeCertificateConfig(template.config);
    const now = new Date();
    const sampleCode = `CERT-${now.getFullYear()}-00001`;
    const baseUrl = this.resolveFrontendOrigin(originBaseUrl);

    const bytes = await generateCertificatePdf({
      backgroundBytes: new Uint8Array(template.backgroundBytes),
      backgroundMimeType: template.backgroundMimeType,
      backgroundWidth: template.backgroundWidth,
      backgroundHeight: template.backgroundHeight,
      signatureBytes: template.signatureBytes
        ? new Uint8Array(template.signatureBytes)
        : null,
      signatureMimeType: template.signatureMimeType,
      config,
      values: {
        attendeeName: 'Juan Dela Cruz',
        eventName: event.title,
        eventDate: formatEventDateRange(event.startDate, event.endDate),
        dateIssued: formatIssuedDate(now),
        certificateId: sampleCode,
        signatoryName: template.signatoryName ?? '',
        signatoryPosition: template.signatoryPosition ?? '',
      },
      verificationUrl: `${baseUrl}/certificates/verify/${sampleCode}`,
    });

    return {
      bytes,
      fileName: `${event.slug || 'event'}-certificate-preview.pdf`,
    };
  }

  private async generateUniqueCertificateCode(): Promise<string> {
    const year = new Date().getFullYear();
    for (let attempt = 0; attempt < 10; attempt++) {
      const rand = randomBytes(6);
      let suffix = '';
      for (let i = 0; i < 6; i++) {
        suffix += CERT_ALPHABET[rand[i] % CERT_ALPHABET.length];
      }
      const code = `CERT-${year}-${suffix}`;
      const exists = await this.prisma.issuedCertificate.findUnique({
        where: { certificateCode: code },
        select: { id: true },
      });
      if (!exists) return code;
    }
    throw new Error('Could not allocate a unique certificate code.');
  }

  private async resolveAttendeeFullName(ticket: {
    firstName: string;
    lastName: string;
    email: string;
    userId: string | null;
    user?: { fullName: string } | null;
  }): Promise<{ fullName: string; userId: string | null }> {
    if (ticket.user?.fullName?.trim()) {
      return { fullName: ticket.user.fullName.trim(), userId: ticket.userId };
    }

    const matchedUser = await this.prisma.user.findFirst({
      where: ticket.userId
        ? { id: ticket.userId }
        : { email: { equals: ticket.email, mode: 'insensitive' } },
      select: { id: true, fullName: true },
    });

    if (matchedUser?.fullName?.trim()) {
      return {
        fullName: matchedUser.fullName.trim(),
        userId: ticket.userId ?? matchedUser.id,
      };
    }

    const combined = `${ticket.firstName} ${ticket.lastName}`.trim();
    return {
      fullName: combined || ticket.email,
      userId: ticket.userId,
    };
  }

  /**
   * Best-effort trigger invoked after a booth/session scan.
   * Never throws or blocks scanning if certificate generation is not applicable or fails.
   */
  async tryAutoIssueForTicketCode(
    ticketCode: string,
    originBaseUrl?: string,
  ): Promise<void> {
    try {
      const ticket = await findTicketByAnyCode(this.prisma, ticketCode);
      if (!ticket) return;
      await this.ensureCertificateForTicket(ticket.id, originBaseUrl);
    } catch (err) {
      this.logger.warn(
        `Auto certificate issuance skipped/failed for ticket '${ticketCode}': ${(err as Error).message}`,
      );
    }
  }

  /**
   * Authoritatively evaluates certification eligibility and issues a persisted PDF certificate
   * for the given ticket if eligible and the event has an ACTIVE template.
   * Idempotent: returns any already-issued certificate without duplicating or modifying it.
   */
  async ensureCertificateForTicket(
    ticketId: string,
    originBaseUrl?: string,
  ): Promise<{
    issued: IssuedCertificateSummaryDto | null;
    reason?:
      | 'ALREADY_ISSUED'
      | 'TICKET_CANCELLED'
      | 'NO_REQUIRED_BOOTHS'
      | 'NOT_ELIGIBLE'
      | 'TEMPLATE_INACTIVE';
  }> {
    const existing = await this.prisma.issuedCertificate.findUnique({
      where: { ticketId },
    });
    if (existing) {
      return {
        issued: this.toIssuedSummary(existing, originBaseUrl),
        reason: 'ALREADY_ISSUED',
      };
    }

    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        user: { select: { id: true, fullName: true } },
        event: {
          select: {
            id: true,
            title: true,
            startDate: true,
            endDate: true,
            organizerId: true,
            deletedAt: true,
          },
        },
      },
    });
    if (!ticket || ticket.event.deletedAt) {
      throw new NotFoundException('Ticket or event not found.');
    }
    if (ticket.status === TicketStatus.CANCELLED) {
      return { issued: null, reason: 'TICKET_CANCELLED' };
    }

    const progress = await computeTicketProgress(this.prisma, {
      id: ticket.id,
      ticketCode: ticket.ticketCode,
      eventId: ticket.eventId,
      event: {
        title: ticket.event.title,
        organizerId: ticket.event.organizerId,
      },
    });

    if (!progress.certification.hasRequiredBooths) {
      return { issued: null, reason: 'NO_REQUIRED_BOOTHS' };
    }
    if (!progress.certification.eligible) {
      return { issued: null, reason: 'NOT_ELIGIBLE' };
    }

    const template = await this.prisma.certificateTemplate.findUnique({
      where: { eventId: ticket.eventId },
    });
    if (
      !template ||
      template.status !== CertificateTemplateStatus.ACTIVE ||
      !template.backgroundBytes ||
      !template.backgroundMimeType
    ) {
      return { issued: null, reason: 'TEMPLATE_INACTIVE' };
    }

    const config = normalizeCertificateConfig(template.config);
    const attendeeField = config.fields.find((f) => f.key === 'attendeeName');
    if (!attendeeField?.enabled) {
      return { issued: null, reason: 'TEMPLATE_INACTIVE' };
    }

    const { fullName, userId } = await this.resolveAttendeeFullName(ticket);
    const eventDateText = formatEventDateRange(
      ticket.event.startDate,
      ticket.event.endDate,
    );
    const issuedAt = new Date();
    const certificateCode = await this.generateUniqueCertificateCode();
    const baseUrl = this.resolveFrontendOrigin(originBaseUrl);
    const verificationUrl = `${baseUrl}/certificates/verify/${certificateCode}`;

    const pdfBytes = await generateCertificatePdf({
      backgroundBytes: new Uint8Array(template.backgroundBytes),
      backgroundMimeType: template.backgroundMimeType,
      backgroundWidth: template.backgroundWidth,
      backgroundHeight: template.backgroundHeight,
      signatureBytes: template.signatureBytes
        ? new Uint8Array(template.signatureBytes)
        : null,
      signatureMimeType: template.signatureMimeType,
      config,
      values: {
        attendeeName: fullName,
        eventName: ticket.event.title,
        eventDate: eventDateText,
        dateIssued: formatIssuedDate(issuedAt),
        certificateId: certificateCode,
        signatoryName: template.signatoryName ?? '',
        signatoryPosition: template.signatoryPosition ?? '',
      },
      verificationUrl,
    });

    try {
      const created = await this.prisma.issuedCertificate.create({
        data: {
          certificateCode,
          eventId: ticket.eventId,
          ticketId: ticket.id,
          userId,
          templateId: template.id,
          attendeeName: fullName,
          attendeeEmail: ticket.email,
          eventName: ticket.event.title,
          eventDateText,
          issuedAt,
          signatoryName: template.signatoryName,
          signatoryPosition: template.signatoryPosition,
          templateSnapshot: config as unknown as Prisma.InputJsonValue,
          pdfBytes: Buffer.from(pdfBytes),
        },
      });
      this.logger.log(
        `Issued certificate '${created.certificateCode}' for ticket '${ticket.ticketCode}' (event '${ticket.eventId}')`,
      );
      return { issued: this.toIssuedSummary(created, originBaseUrl) };
    } catch (err: any) {
      // Handle race condition if another concurrent request issued for the same ticketId
      if (err?.code === 'P2002') {
        const raceExisting = await this.prisma.issuedCertificate.findUnique({
          where: { ticketId: ticket.id },
        });
        if (raceExisting) {
          return {
            issued: this.toIssuedSummary(raceExisting, originBaseUrl),
            reason: 'ALREADY_ISSUED',
          };
        }
      }
      throw err;
    }
  }

  private toIssuedSummary(
    row: {
      id: string;
      certificateCode: string;
      eventId: string;
      eventName: string;
      eventDateText: string;
      attendeeName: string;
      issuedAt: Date;
      signatoryName: string | null;
      signatoryPosition: string | null;
    },
    originBaseUrl?: string,
  ): IssuedCertificateSummaryDto {
    const baseUrl = this.resolveFrontendOrigin(originBaseUrl);
    return {
      id: row.id,
      certificateCode: row.certificateCode,
      eventId: row.eventId,
      eventName: row.eventName,
      eventDateText: row.eventDateText,
      attendeeName: row.attendeeName,
      issuedAt: row.issuedAt.toISOString(),
      signatoryName: row.signatoryName,
      signatoryPosition: row.signatoryPosition,
      verificationUrl: `${baseUrl}/certificates/verify/${row.certificateCode}`,
    };
  }

  async getMyCertificateForEvent(
    user: UserSummaryDto,
    eventIdOrSlug: string,
    originBaseUrl?: string,
  ): Promise<AttendeeCertificateStatusDto> {
    const event = await this.prisma.event.findFirst({
      where: {
        OR: [{ id: eventIdOrSlug }, { slug: eventIdOrSlug }],
        deletedAt: null,
      },
      select: { id: true, title: true, organizerId: true },
    });
    if (!event) {
      throw new NotFoundException(`Event '${eventIdOrSlug}' not found`);
    }

    const ticket = await this.prisma.ticket.findFirst({
      where: {
        eventId: event.id,
        OR: [
          { userId: user.id },
          { email: { equals: user.email, mode: 'insensitive' } },
        ],
        status: { not: TicketStatus.CANCELLED },
      },
      select: {
        id: true,
        ticketCode: true,
        eventId: true,
        event: { select: { title: true, organizerId: true } },
      },
    });

    if (!ticket) {
      return {
        state: 'NOT_REGISTERED',
        eventId: event.id,
        eventName: event.title,
        templateActive: false,
        certification: null,
        certificate: null,
        message: 'Register for this event to track certification progress.',
      };
    }

    const [progress, template, existing] = await Promise.all([
      computeTicketProgress(this.prisma, ticket),
      this.prisma.certificateTemplate.findUnique({
        where: { eventId: event.id },
        select: { status: true, backgroundBytes: true },
      }),
      this.prisma.issuedCertificate.findUnique({
        where: { ticketId: ticket.id },
      }),
    ]);

    const templateActive = Boolean(
      template &&
        template.status === CertificateTemplateStatus.ACTIVE &&
        template.backgroundBytes &&
        template.backgroundBytes.length > 0,
    );

    if (existing) {
      return {
        state: 'READY',
        eventId: event.id,
        eventName: event.title,
        templateActive,
        certification: progress.certification,
        certificate: this.toIssuedSummary(existing, originBaseUrl),
        message: 'Your certificate is ready.',
      };
    }

    if (!progress.certification.hasRequiredBooths) {
      return {
        state: 'NO_REQUIRED_BOOTHS',
        eventId: event.id,
        eventName: event.title,
        templateActive,
        certification: progress.certification,
        certificate: null,
        message:
          'No required certification booths are configured for this event yet.',
      };
    }

    if (!progress.certification.eligible) {
      const remaining =
        progress.certification.requiredTotalCount -
        progress.certification.requiredVisitedCount;
      return {
        state: 'IN_PROGRESS',
        eventId: event.id,
        eventName: event.title,
        templateActive,
        certification: progress.certification,
        certificate: null,
        message: `Complete all required certification booths to unlock your certificate (${remaining} remaining).`,
      };
    }

    if (!templateActive) {
      return {
        state: 'TEMPLATE_UNAVAILABLE',
        eventId: event.id,
        eventName: event.title,
        templateActive: false,
        certification: progress.certification,
        certificate: null,
        message:
          'You have completed all required booths, but the organizer has not activated a certificate template for this event yet.',
      };
    }

    // Eligible + active template + not yet issued -> automatically generate now
    try {
      const result = await this.ensureCertificateForTicket(
        ticket.id,
        originBaseUrl,
      );
      if (result.issued) {
        return {
          state: 'READY',
          eventId: event.id,
          eventName: event.title,
          templateActive: true,
          certification: progress.certification,
          certificate: result.issued,
          message: 'Your certificate is ready.',
        };
      }
    } catch (err) {
      this.logger.error(
        `Certificate generation failed for ticket '${ticket.id}': ${(err as Error).message}`,
      );
      return {
        state: 'GENERATION_FAILED',
        eventId: event.id,
        eventName: event.title,
        templateActive: true,
        certification: progress.certification,
        certificate: null,
        message:
          'We encountered an issue generating your certificate. Please retry in a moment.',
      };
    }

    return {
      state: 'TEMPLATE_UNAVAILABLE',
      eventId: event.id,
      eventName: event.title,
      templateActive: false,
      certification: progress.certification,
      certificate: null,
      message: 'Certificate is currently unavailable.',
    };
  }

  async retryMyCertificateForEvent(
    user: UserSummaryDto,
    eventIdOrSlug: string,
    originBaseUrl?: string,
  ): Promise<AttendeeCertificateStatusDto> {
    return this.getMyCertificateForEvent(user, eventIdOrSlug, originBaseUrl);
  }

  async getMyCertificates(
    user: UserSummaryDto,
    originBaseUrl?: string,
  ): Promise<IssuedCertificateSummaryDto[]> {
    const rows = await this.prisma.issuedCertificate.findMany({
      where: {
        OR: [
          { userId: user.id },
          { attendeeEmail: { equals: user.email, mode: 'insensitive' } },
          {
            ticket: {
              OR: [
                { userId: user.id },
                { email: { equals: user.email, mode: 'insensitive' } },
              ],
            },
          },
        ],
      },
      orderBy: { issuedAt: 'desc' },
    });

    return rows.map((row) => this.toIssuedSummary(row, originBaseUrl));
  }

  async downloadCertificatePdf(
    user: UserSummaryDto,
    certificateId: string,
  ): Promise<{ pdfBytes: Uint8Array; fileName: string }> {
    const cert = await this.prisma.issuedCertificate.findUnique({
      where: { id: certificateId },
      include: {
        ticket: { select: { userId: true, email: true } },
        event: {
          select: {
            slug: true,
            organizerId: true,
            organizers: { select: { userId: true } },
          },
        },
      },
    });
    if (!cert) {
      throw new NotFoundException('Certificate not found.');
    }

    const isOwner =
      cert.userId === user.id ||
      cert.ticket.userId === user.id ||
      cert.attendeeEmail.toLowerCase() === user.email.toLowerCase() ||
      cert.ticket.email.toLowerCase() === user.email.toLowerCase();

    const isEventAdminOrOrganizer =
      user.role === 'ADMIN' ||
      cert.event.organizerId === user.id ||
      cert.event.organizers.some((o) => o.userId === user.id);

    if (!isOwner && !isEventAdminOrOrganizer) {
      throw new ForbiddenException(
        'You do not have permission to access another attendee’s certificate.',
      );
    }

    const slug = cert.event.slug || 'event';
    return {
      pdfBytes: new Uint8Array(cert.pdfBytes),
      fileName: `${slug}-${cert.certificateCode}.pdf`,
    };
  }

  async verifyCertificate(
    certificateCode: string,
  ): Promise<CertificateVerificationDto> {
    const clean = certificateCode.trim();
    if (!clean) {
      throw new NotFoundException('Certificate code is required.');
    }

    const cert = await this.prisma.issuedCertificate.findFirst({
      where: {
        certificateCode: { equals: clean, mode: 'insensitive' },
      },
      select: {
        certificateCode: true,
        attendeeName: true,
        eventName: true,
        eventDateText: true,
        issuedAt: true,
        signatoryName: true,
        signatoryPosition: true,
      },
    });

    if (!cert) {
      throw new NotFoundException(
        `Certificate '${clean}' could not be found or is invalid.`,
      );
    }

    return {
      valid: true,
      certificateCode: cert.certificateCode,
      attendeeName: cert.attendeeName,
      eventName: cert.eventName,
      eventDateText: cert.eventDateText,
      issuedAt: cert.issuedAt.toISOString(),
      signatoryName: cert.signatoryName,
      signatoryPosition: cert.signatoryPosition,
    };
  }
}
