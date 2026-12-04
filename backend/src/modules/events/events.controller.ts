import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  AdminEventDto,
  CreateEventDto,
  EventsService,
  EventResponseDto,
  EventDetailResponseDto,
  EventRegistrantDto,
  EventLiveOverviewDto,
  EventCheckpointDto,
  EventOrganizerDto,
  EventStaffDto,
  type StaffAccessLevel,
  OrganizerCandidateDto,
  ScanResultDto,
  OrganizerEventDto,
  RecentScanItemDto,
  ReviewEventDto,
  UpdateEventDto,
  type GuestImportFile,
  type GuestImportResult,
  type GuestImportMappingDto,
  type GuestFilePreviewDto,
} from './events.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AuthService, type UserSummaryDto } from '../auth/auth.service.js';
import type { RegistrantProgressDto } from '../checkpoints/ticket-progress.js';
import type { CategoryDefinition } from '../../common/constants/event-taxonomy.constants.js';

@Controller('events')
export class EventsController {
  constructor(
    private readonly eventsService: EventsService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  async getEvents(): Promise<{ success: boolean; data: EventResponseDto[] }> {
    const data = await this.eventsService.findAll();
    return {
      success: true,
      data,
    };
  }

  @Get('categories')
  getCategories(): { success: boolean; data: CategoryDefinition[] } {
    const data = this.eventsService.getCategories();
    return {
      success: true,
      data,
    };
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  async getMyEvents(
    @CurrentUser() user: UserSummaryDto,
  ): Promise<{ success: boolean; data: OrganizerEventDto[] }> {
    const data = await this.eventsService.findForOrganizer(user);
    return {
      success: true,
      data,
    };
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  async createEvent(
    @CurrentUser() user: UserSummaryDto,
    @Body() dto: CreateEventDto,
  ): Promise<{ success: boolean; data: OrganizerEventDto }> {
    const data = await this.eventsService.create(user, dto);
    return {
      success: true,
      data,
    };
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard)
  async getAdminEvents(
    @CurrentUser() user: UserSummaryDto,
    @Query('status') status?: string,
  ): Promise<{ success: boolean; data: AdminEventDto[] }> {
    const data = await this.eventsService.findAllForAdmin(user, status);
    return {
      success: true,
      data,
    };
  }

  @Get(':idOrSlug')
  async getEventDetails(
    @Param('idOrSlug') idOrSlug: string,
    @Headers('authorization') authorization?: string,
  ): Promise<{ success: boolean; data: EventDetailResponseDto }> {
    // Public route: a signed-in organizer may preview their own unapproved event; a bad token just means anonymous.
    const viewer = authorization
      ? await this.authService.getMe(authorization).catch(() => undefined)
      : undefined;
    const data = await this.eventsService.findOne(idOrSlug, viewer);
    return {
      success: true,
      data,
    };
  }

  @Patch(':eventId/resubmit')
  @UseGuards(JwtAuthGuard)
  async resubmitEvent(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; data: OrganizerEventDto }> {
    const data = await this.eventsService.resubmit(user, eventId);
    return {
      success: true,
      data,
    };
  }

  @Patch(':eventId/archive')
  @UseGuards(JwtAuthGuard)
  async archiveEvent(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Body() body: { archived?: boolean },
  ): Promise<{ success: boolean; data: OrganizerEventDto }> {
    const data = await this.eventsService.setArchived(
      user,
      eventId,
      body?.archived ?? true,
    );
    return {
      success: true,
      data,
    };
  }

  @Patch(':eventId/review')
  @UseGuards(JwtAuthGuard)
  async reviewEvent(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Body() dto: ReviewEventDto,
  ): Promise<{ success: boolean; data: AdminEventDto }> {
    const data = await this.eventsService.review(user, eventId, dto);
    return {
      success: true,
      data,
    };
  }

  @Patch(':eventId')
  @UseGuards(JwtAuthGuard)
  async updateEvent(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Body() dto: UpdateEventDto,
  ): Promise<{ success: boolean; data: OrganizerEventDto }> {
    const data = await this.eventsService.update(user, eventId, dto);
    return {
      success: true,
      data,
    };
  }

  @Delete('admin/:eventId')
  @UseGuards(JwtAuthGuard)
  async hardDeleteEventAsAdmin(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; message: string }> {
    await this.eventsService.hardDeleteAsAdmin(user, eventId);
    return { success: true, message: 'Event permanently deleted' };
  }

  @Delete(':eventId')
  @UseGuards(JwtAuthGuard)
  async deleteEvent(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; message: string }> {
    await this.eventsService.remove(user, eventId);
    return { success: true, message: 'Event deleted successfully' };
  }

  @Get(':eventId/registrants')
  @UseGuards(JwtAuthGuard)
  async getRegistrants(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; data: EventRegistrantDto[] }> {
    const data = await this.eventsService.findRegistrants(user, eventId);
    return {
      success: true,
      data,
    };
  }
  
  
  @Get(':eventId/progress')
  @UseGuards(JwtAuthGuard)
  async getEventProgress(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; data: RegistrantProgressDto[] }> {
    const data = await this.eventsService.getEventProgress(user, eventId);
    return { success: true, data };
  }

  @Patch(':eventId/registrants/:registrantId/check-in')
  @UseGuards(JwtAuthGuard)
  async toggleCheckIn(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Param('registrantId') registrantId: string,
  ): Promise<{ success: boolean; data: EventRegistrantDto }> {
    const data = await this.eventsService.toggleCheckIn(
      user,
      eventId,
      registrantId,
    );
    return {
      success: true,
      data,
    };
  }

  @Patch(':eventId/registrants/:registrantId/cancel')
  @UseGuards(JwtAuthGuard)
  async cancelRegistrant(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Param('registrantId') registrantId: string,
  ): Promise<{ success: boolean; data: EventRegistrantDto }> {
    const data = await this.eventsService.cancelRegistrant(
      user,
      eventId,
      registrantId,
    );
    return {
      success: true,
      data,
    };
  }

  @Patch(':eventId/registrants/:registrantId/restore')
  @UseGuards(JwtAuthGuard)
  async restoreRegistrant(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Param('registrantId') registrantId: string,
  ): Promise<{ success: boolean; data: EventRegistrantDto }> {
    const data = await this.eventsService.restoreRegistrant(
      user,
      eventId,
      registrantId,
    );
    return {
      success: true,
      data,
    };
  }

  @Post(':eventId/guests/preview-file')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  @Header('Cache-Control', 'no-store')
  async previewGuestFile(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @UploadedFile() file: GuestImportFile | undefined,
  ): Promise<{ success: boolean; data: GuestFilePreviewDto }> {
    const data = await this.eventsService.previewGuestFile(user, eventId, file);
    return { success: true, data };
  }

  @Post(':eventId/guests/import-users')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  @Header('Cache-Control', 'no-store')
  async importGuestUsers(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @UploadedFile() file: GuestImportFile | undefined,
    @Body('includeCredentials') includeCredentials?: string | boolean,
    @Body('mapping') mapping?: string | GuestImportMappingDto,
  ): Promise<{ success: boolean; data: GuestImportResult }> {
    let parsedMapping: GuestImportMappingDto | undefined;
    if (typeof mapping === 'string' && mapping.trim()) {
      try {
        parsedMapping = JSON.parse(mapping);
      } catch {
        throw new BadRequestException('Invalid mapping JSON format');
      }
    } else if (typeof mapping === 'object' && mapping !== null) {
      parsedMapping = mapping;
    }

    const data = await this.eventsService.importGuestUsers(
      user,
      eventId,
      file,
      includeCredentials,
      parsedMapping,
    );
    return { success: true, data };
  }

  @Get(':eventId/live-overview')
  @UseGuards(JwtAuthGuard)
  async getLiveOverview(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Query('stationId') stationId?: string,
  ): Promise<{ success: boolean; data: EventLiveOverviewDto }> {
    const data = await this.eventsService.getLiveOverview(
      user,
      eventId,
      stationId || undefined,
    );
    return {
      success: true,
      data,
    };
  }

  @Get(':eventId/checkpoints')
  @UseGuards(JwtAuthGuard)
  async getEventCheckpoints(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; data: EventCheckpointDto[] }> {
    const data = await this.eventsService.getEventCheckpoints(user, eventId);
    return {
      success: true,
      data,
    };
  }

  @Post(':eventId/checkpoints/:checkpointId/scan')
  @UseGuards(JwtAuthGuard)
  async recordScan(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Param('checkpointId') checkpointId: string,
    @Body() body: { ticketCode?: string; faceDescriptor?: number[] } | string,
  ): Promise<{ success: boolean; data: ScanResultDto }> {
    const data = await this.eventsService.recordScan(
      user,
      eventId,
      checkpointId,
      body,
    );
    return {
      success: true,
      data,
    };
  }

  @Get(':eventId/scans')
  @UseGuards(JwtAuthGuard)
  async listScans(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Query('stationId') stationId?: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
  ): Promise<{ success: boolean; data: RecentScanItemDto[] }> {
    const data = await this.eventsService.listScans(user, eventId, {
      checkpointId: stationId || undefined,
      status: status || undefined,
      limit: limit ? Number(limit) : undefined,
    });
    return { success: true, data };
  }

  @Get(':eventId/scans/export')
  @UseGuards(JwtAuthGuard)
  async exportScans(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; data: string }> {
    const data = await this.eventsService.exportScansCsv(user, eventId);
    return {
      success: true,
      data,
    };
  }

  @Get(':eventId/staff')
  @UseGuards(JwtAuthGuard)
  async getStaff(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; data: EventStaffDto[] }> {
    const data = await this.eventsService.getStaff(user, eventId);
    return { success: true, data };
  }

  @Post(':eventId/staff')
  @UseGuards(JwtAuthGuard)
  async addStaff(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Body('email') email: string,
    @Body('accessLevel') accessLevel?: StaffAccessLevel,
    @Body('checkpointId') checkpointId?: string,
  ): Promise<{ success: boolean; data: EventStaffDto }> {
    const data = await this.eventsService.addStaff(
      user,
      eventId,
      email,
      accessLevel,
      checkpointId,
    );
    return { success: true, data };
  }

  @Delete(':eventId/staff/:userId')
  @UseGuards(JwtAuthGuard)
  async removeStaff(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Param('userId') targetUserId: string,
    @Query('checkpointId') checkpointId?: string,
  ): Promise<{ success: boolean; message: string }> {
    await this.eventsService.removeStaff(user, eventId, targetUserId, checkpointId);
    return { success: true, message: 'Staff member removed successfully' };
  }

  @Get('organizers/candidates')
  @UseGuards(JwtAuthGuard)
  async searchOrganizerCandidates(
    @CurrentUser() user: UserSummaryDto,
    @Query('query') query = '',
  ): Promise<{ success: boolean; data: OrganizerCandidateDto[] }> {
    const data = await this.eventsService.searchOrganizerCandidates(user, query);
    return { success: true, data };
  }

  @Get(':eventId/organizers')
  @UseGuards(JwtAuthGuard)
  async getOrganizers(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
  ): Promise<{ success: boolean; data: EventOrganizerDto[] }> {
    const data = await this.eventsService.getOrganizers(user, eventId);
    return { success: true, data };
  }

  @Post(':eventId/organizers')
  @UseGuards(JwtAuthGuard)
  async addOrganizer(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Body('email') email: string,
  ): Promise<{ success: boolean; data: EventOrganizerDto }> {
    const data = await this.eventsService.addOrganizer(user, eventId, email);
    return { success: true, data };
  }

  @Delete(':eventId/organizers/:userId')
  @UseGuards(JwtAuthGuard)
  async removeOrganizer(
    @CurrentUser() user: UserSummaryDto,
    @Param('eventId') eventId: string,
    @Param('userId') targetUserId: string,
  ): Promise<{ success: boolean; message: string }> {
    await this.eventsService.removeOrganizer(user, eventId, targetUserId);
    return { success: true, message: 'Organizer removed successfully' };
  }
}
