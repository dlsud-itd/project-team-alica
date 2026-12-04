import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  Optional,
} from '@nestjs/common';
import { Prisma, TicketStatus, type Event, type Ticket } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { UserSummaryDto } from '../auth/auth.service.js';
import { MailService } from '../mail/mail.service.js';
import { generateTicketCode } from '../../common/ticket-code.js';
import {
  canViewTicket,
  computeTicketProgress,
  findTicketByAnyCode,
  type TicketProgressDto,
} from '../checkpoints/ticket-progress.js';

export class CreateRegistrationDto {
  eventId!: string;
  fullName!: string;
  email!: string;
  studentId?: string;
  userId?: string;
}

export interface RegistrationResponseDto {
  ticketCode: string;
  qrPayload: string;
  attendeeName: string;
  eventId: string;
  status: string;
}

export interface TicketProfileDto {
  id: string;
  ticketCode: string;
  fullName: string;
  firstName: string;
  lastName: string;
  email: string;
  avatarUrl?: string;
  phoneNumber: string;
  role: string;
  status: string;
  identificationNumber?: string;
  eventName?: string;
  issuedAt: string;
  qrPayload: string;
}

export interface AttendeeRsvpDto {
  ticketId: string;
  ticketCode: string;
  qrPayload: string;
  ticketType: string;
  status: 'Registered' | 'Checked In' | 'Cancelled';
  registeredAt: string;
  firstScannedAt: string | null;
  eventId: string;
  eventName: string;
  eventSlug: string;
  venue: string;
  startsAt: string;
  endsAt: string;
  category: 'CONFERENCE' | 'HACKATHON' | 'WORKSHOP' | 'EXPO';
  categoryLabel: string;
  description: string;
  archivedAt?: string | null;
}

@Injectable()
export class RegistrationsService {
  private readonly logger = new Logger(RegistrationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly mailService?: MailService,
  ) {}

  async create(
    dto: CreateRegistrationDto,
  ): Promise<RegistrationResponseDto> {
    if (!dto.eventId || !dto.fullName || !dto.email) {
      throw new BadRequestException(
        'Event ID, full name, and email are required',
      );
    }

    const event = await this.prisma.event.findUnique({
      where: { id: dto.eventId },
    });

    // Events awaiting (or denied) admin approval are not open for registration.
    if (
      !event ||
      !event.isActive ||
      event.deletedAt ||
      event.approvalStatus !== 'APPROVED'
    ) {
      throw new NotFoundException(`Event with ID '${dto.eventId}' not found`);
    }

    if (event.archivedAt) {
      throw new BadRequestException(
        'This event has been archived and is no longer accepting RSVPs',
      );
    }

    const studentId = dto.studentId?.trim() || null;
    if (event.requireStudentId && !studentId) {
      throw new BadRequestException(
        'A student ID is required to register for this event',
      );
    }

    const existing = await this.prisma.ticket.findUnique({
      where: { eventId_email: { eventId: dto.eventId, email: dto.email } },
    });
    if (existing && existing.status !== TicketStatus.CANCELLED) {
      throw new ConflictException('This email is already registered for this event');
    }

    if (event.capacity) {
      const spotsTaken = await this.prisma.ticket.count({
        where: {
          eventId: dto.eventId,
          status: { not: TicketStatus.CANCELLED },
        },
      });
      if (spotsTaken >= event.capacity) {
        throw new BadRequestException('This event has reached full capacity');
      }
    }

    // Split fullName into firstName and lastName
    const nameParts = dto.fullName.trim().split(/\s+/);
    const firstName = nameParts[0] || 'Attendee';
    const lastName = nameParts.slice(1).join(' ') || 'Delegate';

    const ticket = existing
      ? await this.prisma.ticket.update({
          where: { id: existing.id },
          data: {
            status: TicketStatus.REGISTERED,
            userId: dto.userId || existing.userId,
            firstName,
            lastName,
            studentId,
            firstScannedAt: null,
          },
        })
      : await this.createTicketWithUniqueCode((ticketCode) => ({
          eventId: dto.eventId,
          userId: dto.userId || null,
          firstName,
          lastName,
          email: dto.email,
          studentId,
          ticketType: 'STUDENT',
          ticketCode,
          // The QR encodes this exact value.
          qrPayload: ticketCode,
        }));

    const attendeeName = `${firstName} ${lastName}`.trim();
    if (this.mailService?.sendTicketConfirmation) {
      try {
        const mailResult = await this.mailService.sendTicketConfirmation(
          dto.email,
          {
            attendeeName,
            eventTitle: event.title || 'Event',
            ticketCode: ticket.ticketCode,
            qrPayload: ticket.qrPayload,
            venueName: event.venueName || 'TBA',
            startDate: this.formatEventStartDate(event.startDate),
          },
        );
        if (!mailResult.success) {
          this.logger.warn(
            `Failed to send ticket confirmation to ${dto.email}: ${mailResult.error ?? 'Unknown error'}`,
          );
        }
      } catch (err) {
        this.logger.warn(
          `Failed to send ticket confirmation to ${dto.email}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    return {
      ticketCode: ticket.ticketCode,
      qrPayload: ticket.qrPayload,
      attendeeName,
      eventId: ticket.eventId,
      status: ticket.status,
    };
  }

  private formatEventStartDate(startDate?: Date | string | null): string {
    if (!startDate) return 'TBA';
    const parsed = startDate instanceof Date ? startDate : new Date(startDate);
    if (Number.isNaN(parsed.getTime())) return 'TBA';
    return parsed.toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }

  async findForUser(user: UserSummaryDto): Promise<TicketProfileDto> {
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        OR: [{ userId: user.id }, { email: user.email }],
        status: { not: TicketStatus.CANCELLED },
        event: { deletedAt: null },
      },
      include: {
        event: { select: { title: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const account = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { avatarUrl: true },
    });
    const avatarUrl = account?.avatarUrl ?? undefined;

    if (ticket) {
      return this.toTicketProfile(ticket, avatarUrl);
    }

    const nameParts = user.fullName.split(' ');
    return {
      id: user.id,
      ticketCode: '',
      fullName: user.fullName,
      firstName: nameParts[0] ?? '',
      lastName: nameParts.slice(1).join(' '),
      email: user.email,
      avatarUrl,
      phoneNumber: '',
      role: user.role,
      status: 'PENDING',
      identificationNumber: user.studentId || undefined,
      issuedAt: new Date().toISOString(),
      // No ticket yet, so nothing scannable to encode.
      qrPayload: '',
    };
  }

  async findMine(user: UserSummaryDto): Promise<AttendeeRsvpDto[]> {
    const tickets = await this.prisma.ticket.findMany({
      where: {
        OR: [{ userId: user.id }, { email: user.email }],
        status: { not: TicketStatus.CANCELLED },
        event: { deletedAt: null },
      },
      include: {
        event: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return tickets.map((t) => this.toAttendeeRsvp(t, t.event));
  }

  async cancelRsvp(
    user: UserSummaryDto,
    ticketCode: string,
  ): Promise<AttendeeRsvpDto> {
    const ticket = await this.prisma.ticket.findUnique({
      where: { ticketCode },
      include: { event: true },
    });

    if (!ticket) {
      throw new NotFoundException(`Ticket '${ticketCode}' not found`);
    }

    const isOwner =
      ticket.userId === user.id ||
      ticket.email.toLowerCase() === user.email.toLowerCase();
    if (!isOwner && user.role !== 'ADMIN') {
      throw new ForbiddenException('You do not own this ticket');
    }

    if (ticket.status === TicketStatus.CANCELLED) {
      throw new BadRequestException('This registration is already cancelled');
    }

    if (ticket.event.archivedAt) {
      throw new BadRequestException('Cannot cancel RSVP for an archived event');
    }

    const updated = await this.prisma.ticket.update({
      where: { id: ticket.id },
      data: { status: TicketStatus.CANCELLED },
      include: { event: true },
    });

    return this.toAttendeeRsvp(updated, updated.event);
  }

  /** Booth stamp-card progress for a ticket (owner, event organizers/staff, or admin). */
  async getProgress(
    user: UserSummaryDto,
    ticketCode: string,
  ): Promise<TicketProgressDto> {
    const ticket = await findTicketByAnyCode(this.prisma, ticketCode);
    if (!ticket) {
      throw new NotFoundException(`Ticket '${ticketCode}' not found`);
    }

    if (!(await canViewTicket(this.prisma, user, ticket))) {
      throw new ForbiddenException(
        'You do not have access to this ticket’s progress',
      );
    }

    return computeTicketProgress(this.prisma, ticket);
  }

  /** Booth stamp-card progress for the current user at a specific event. Returns null if not registered. */
  async getMyProgressForEvent(
    user: UserSummaryDto,
    eventIdOrSlug: string,
  ): Promise<TicketProgressDto | null> {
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
        userId: true,
        email: true,
        event: { select: { title: true, organizerId: true } },
      },
    });

    if (!ticket) {
      return null;
    }

    return computeTicketProgress(this.prisma, ticket);
  }

  /** A ticket's details, visible to its owner, the event's organizers/staff, or an admin. */
  async findByTicketCode(
    user: UserSummaryDto,
    ticketCode: string,
  ): Promise<TicketProfileDto> {
    const ticket = await this.prisma.ticket.findUnique({
      where: { ticketCode },
      include: {
        event: { select: { title: true, organizerId: true } },
        user: { select: { avatarUrl: true } },
      },
    });

    if (!ticket) {
      throw new NotFoundException(
        `Registration with ticket code '${ticketCode}' not found`,
      );
    }

    if (!(await canViewTicket(this.prisma, user, ticket))) {
      throw new ForbiddenException('You do not have access to this ticket');
    }

    return this.toTicketProfile(ticket);
  }

  private toAttendeeRsvp(ticket: Ticket, event: Event): AttendeeRsvpDto {
    const lowerSlug = (event.slug + ' ' + event.title).toLowerCase();
    let category: 'CONFERENCE' | 'HACKATHON' | 'WORKSHOP' | 'EXPO' =
      'CONFERENCE';
    let categoryLabel = 'Conference';

    if (lowerSlug.includes('hackathon') || lowerSlug.includes('sprint')) {
      category = 'HACKATHON';
      categoryLabel = 'Hackathon';
    } else if (
      lowerSlug.includes('workshop') ||
      lowerSlug.includes('masterclass')
    ) {
      category = 'WORKSHOP';
      categoryLabel = 'Workshop';
    } else if (
      lowerSlug.includes('expo') ||
      lowerSlug.includes('demo') ||
      lowerSlug.includes('showcase')
    ) {
      category = 'EXPO';
      categoryLabel = 'Expos & Demos';
    }

    let statusLabel: 'Registered' | 'Checked In' | 'Cancelled' = 'Registered';
    if (ticket.status === TicketStatus.CHECKED_IN) {
      statusLabel = 'Checked In';
    } else if (ticket.status === TicketStatus.CANCELLED) {
      statusLabel = 'Cancelled';
    }

    return {
      ticketId: ticket.id,
      ticketCode: ticket.ticketCode,
      qrPayload: ticket.qrPayload,
      ticketType: ticket.ticketType,
      status: statusLabel,
      registeredAt: ticket.createdAt.toISOString(),
      firstScannedAt: ticket.firstScannedAt?.toISOString() ?? null,
      eventId: event.id,
      eventName: event.title,
      eventSlug: event.slug,
      venue: event.venueName,
      startsAt: event.startDate.toISOString(),
      endsAt: event.endDate.toISOString(),
      category,
      categoryLabel,
      description: event.description ?? '',
      archivedAt: event.archivedAt?.toISOString() ?? null,
    };
  }

    private toTicketProfile(
    ticket: Ticket & {
      event: { title: string } | null;
      user?: { avatarUrl: string | null } | null;
    },
    avatarUrl?: string,
  ): TicketProfileDto {
    return {
      id: ticket.id,
      ticketCode: ticket.ticketCode,
      fullName: `${ticket.firstName} ${ticket.lastName}`.trim(),
      firstName: ticket.firstName,
      lastName: ticket.lastName,
      email: ticket.email,
      avatarUrl: avatarUrl ?? ticket.user?.avatarUrl ?? undefined,
      phoneNumber: '',
      role: 'ATTENDEE',
      status: 'ACTIVE',
      identificationNumber: ticket.studentId || undefined,
      eventName: ticket.event?.title,
      issuedAt: ticket.createdAt.toISOString(),
      qrPayload: ticket.qrPayload,
    };
  }

  /**
   * Creates a ticket with a short random code, drawing a new code if the
   * unique ticketCode constraint ever rejects one.
   */
  private async createTicketWithUniqueCode(
    buildData: (ticketCode: string) => Prisma.TicketUncheckedCreateInput,
  ): Promise<Ticket> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.ticket.create({
          data: buildData(generateTicketCode()),
        });
      } catch (error) {
        if (!isTicketCodeCollision(error) || attempt >= TICKET_CODE_ATTEMPTS) {
          throw error;
        }
      }
    }
  }
}

/** Fresh codes to try if a generated ticket code is already taken. */
const TICKET_CODE_ATTEMPTS = 5;

function isTicketCodeCollision(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    String(error.meta?.target ?? '').includes('ticketCode')
  );
}
