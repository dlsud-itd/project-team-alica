import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { UserSummaryDto } from '../auth/auth.service.js';
import {
  CertificatesService,
  type AttendeeCertificateStatusDto,
  type CertificateVerificationDto,
  type IssuedCertificateSummaryDto,
  type OrganizerCertificateTemplateDto,
  type UpdateCertificateTemplateDto,
  type UploadedFilePayload,
} from './certificates.service.js';
import { MAX_BACKGROUND_BYTES, MAX_SIGNATURE_BYTES } from './certificates.types.js';

@Controller()
export class CertificatesController {
  constructor(private readonly certificatesService: CertificatesService) {}

  private extractOrigin(origin?: string, referer?: string): string | undefined {
    if (origin && /^https?:\/\//i.test(origin)) {
      return origin;
    }
    if (referer) {
      try {
        return new URL(referer).origin;
      } catch {
        return undefined;
      }
    }
    return undefined;
  }

  // ---- Organizer Certificate Management Endpoints ----

  @Get('events/:eventId/certificate-template')
  @UseGuards(JwtAuthGuard)
  async getTemplate(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; data: OrganizerCertificateTemplateDto }> {
    const data = await this.certificatesService.getTemplateForOrganizer(
      user,
      eventId,
    );
    return { success: true, data };
  }

  @Get('events/:eventId/certificate-template/background')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  async getTemplateBackgroundFile(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.certificatesService.getTemplateBackgroundFile(
      user,
      eventId,
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(file.fileName)}"`,
    );
    res.send(Buffer.from(file.bytes));
  }

  @Post('events/:eventId/certificate-template/background')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_BACKGROUND_BYTES, files: 1 },
    }),
  )
  async uploadBackground(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @UploadedFile() file: UploadedFilePayload | undefined,
    @Body('previewDataUrl') previewDataUrl?: string,
    @Body('width') width?: string,
    @Body('height') height?: string,
  ): Promise<{ success: boolean; data: OrganizerCertificateTemplateDto }> {
    const data = await this.certificatesService.uploadBackground(
      user,
      eventId,
      file,
      {
        previewDataUrl,
        width: width ? Number(width) : undefined,
        height: height ? Number(height) : undefined,
      },
    );
    return { success: true, data };
  }

  @Delete('events/:eventId/certificate-template/background')
  @UseGuards(JwtAuthGuard)
  async removeBackground(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; data: OrganizerCertificateTemplateDto }> {
    const data = await this.certificatesService.removeBackground(user, eventId);
    return { success: true, data };
  }

  @Post('events/:eventId/certificate-template/signature')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_SIGNATURE_BYTES, files: 1 },
    }),
  )
  async uploadSignature(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @UploadedFile() file: UploadedFilePayload | undefined,
    @Body('width') width?: string,
    @Body('height') height?: string,
  ): Promise<{ success: boolean; data: OrganizerCertificateTemplateDto }> {
    const data = await this.certificatesService.uploadSignature(
      user,
      eventId,
      file,
      {
        width: width ? Number(width) : undefined,
        height: height ? Number(height) : undefined,
      },
    );
    return { success: true, data };
  }

  @Delete('events/:eventId/certificate-template/signature')
  @UseGuards(JwtAuthGuard)
  async removeSignature(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; data: OrganizerCertificateTemplateDto }> {
    const data = await this.certificatesService.removeSignature(user, eventId);
    return { success: true, data };
  }

  @Put('events/:eventId/certificate-template')
  @UseGuards(JwtAuthGuard)
  async saveTemplate(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Body() dto: UpdateCertificateTemplateDto,
  ): Promise<{ success: boolean; data: OrganizerCertificateTemplateDto }> {
    const data = await this.certificatesService.saveTemplateConfig(
      user,
      eventId,
      dto,
    );
    return { success: true, data };
  }

  @Post('events/:eventId/certificate-template/activate')
  @UseGuards(JwtAuthGuard)
  async activateTemplate(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Body() dto?: UpdateCertificateTemplateDto,
  ): Promise<{ success: boolean; data: OrganizerCertificateTemplateDto }> {
    const hasBody =
      dto && typeof dto === 'object' && Object.keys(dto).length > 0;
    const data = await this.certificatesService.activateTemplate(
      user,
      eventId,
      hasBody ? dto : undefined,
    );
    return { success: true, data };
  }

  @Post('events/:eventId/certificate-template/deactivate')
  @UseGuards(JwtAuthGuard)
  async deactivateTemplate(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; data: OrganizerCertificateTemplateDto }> {
    const data = await this.certificatesService.deactivateTemplate(
      user,
      eventId,
    );
    return { success: true, data };
  }

  @Get('events/:eventId/certificate-template/preview-pdf')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  async downloadSamplePreviewPdf(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Headers('origin') origin: string | undefined,
    @Headers('referer') referer: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const originBaseUrl = this.extractOrigin(origin, referer);
    const { bytes, fileName } =
      await this.certificatesService.generateSamplePreviewPdfForOrganizer(
        user,
        eventId,
        originBaseUrl,
      );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(fileName)}"`,
    );
    res.send(Buffer.from(bytes));
  }

  // ---- Attendee & Public Verification Endpoints ----

  @Get('events/:eventIdOrSlug/my-certificate')
  @UseGuards(JwtAuthGuard)
  async getMyCertificateForEvent(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventIdOrSlug') eventIdOrSlug: string,
    @Headers('origin') origin?: string,
    @Headers('referer') referer?: string,
  ): Promise<{ success: boolean; data: AttendeeCertificateStatusDto }> {
    const data = await this.certificatesService.getMyCertificateForEvent(
      user,
      eventIdOrSlug,
      this.extractOrigin(origin, referer),
    );
    return { success: true, data };
  }

  @Post('events/:eventIdOrSlug/my-certificate/retry')
  @UseGuards(JwtAuthGuard)
  async retryMyCertificateForEvent(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventIdOrSlug') eventIdOrSlug: string,
    @Headers('origin') origin?: string,
    @Headers('referer') referer?: string,
  ): Promise<{ success: boolean; data: AttendeeCertificateStatusDto }> {
    const data = await this.certificatesService.retryMyCertificateForEvent(
      user,
      eventIdOrSlug,
      this.extractOrigin(origin, referer),
    );
    return { success: true, data };
  }

  @Get('certificates/mine')
  @UseGuards(JwtAuthGuard)
  async getMyCertificates(
    @CurrentUser() user: UserSummaryDto,
    @Headers('origin') origin?: string,
    @Headers('referer') referer?: string,
  ): Promise<{ success: boolean; data: IssuedCertificateSummaryDto[] }> {
    const data = await this.certificatesService.getMyCertificates(
      user,
      this.extractOrigin(origin, referer),
    );
    return { success: true, data };
  }

  @Get('certificates/verify/:certificateCode')
  async verifyCertificate(
    @Param('certificateCode') certificateCode: string,
  ): Promise<{ success: boolean; data: CertificateVerificationDto }> {
    const data =
      await this.certificatesService.verifyCertificate(certificateCode);
    return { success: true, data };
  }

  @Get('certificates/:certificateId/pdf')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  async downloadCertificatePdf(
    @CurrentUser() user: UserSummaryDto,
    @Param('certificateId') certificateId: string,
    @Query('download') download: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const { pdfBytes, fileName } =
      await this.certificatesService.downloadCertificatePdf(
        user,
        certificateId,
      );
    const disposition = download === 'true' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${encodeURIComponent(fileName)}"`,
    );
    res.send(Buffer.from(pdfBytes));
  }
}
