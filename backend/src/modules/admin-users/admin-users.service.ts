import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { UserSummaryDto } from '../auth/auth.service.js';

// Only ADMIN grants anything; organizer/staff access comes from event assignments, not the role column.
export interface AdminUserListItemDto {
  id: string;
  fullName: string;
  email: string;
  studentId: string | null;
  affiliation: string | null;
  isAdmin: boolean;
  isActive: boolean;
  mustChangePassword: boolean;
  faceRegistered: boolean;
  createdAt: Date;
  organizedEventsCount: number;
  staffedEventsCount: number;
  ticketsCount: number;
}

export interface AdminUserEventDto {
  id: string;
  title: string;
  slug: string;
  startDate: Date;
  endDate: Date;
  approvalStatus: string;
}

export interface AdminUserDetailDto extends AdminUserListItemDto {
  contactNumber: string | null;
  faceRegisteredAt: Date | null;
  updatedAt: Date;
  organizedEvents: (AdminUserEventDto & { isOwner: boolean })[];
  staffedEvents: (AdminUserEventDto & { stations: string[] })[];
  tickets: {
    id: string;
    ticketCode: string;
    status: string;
    ticketType: string;
    createdAt: Date;
    firstScannedAt: Date | null;
    event: AdminUserEventDto;
  }[];
}

export interface UpdateAdminUserDto {
  isAdmin?: boolean;
  isActive?: boolean;
  mustChangePassword?: boolean;
}

const EVENT_SELECT = {
  id: true,
  title: true,
  slug: true,
  startDate: true,
  endDate: true,
  approvalStatus: true,
} as const;

const LIST_SELECT = {
  id: true,
  fullName: true,
  email: true,
  studentId: true,
  affiliation: true,
  role: true,
  isActive: true,
  mustChangePassword: true,
  faceRegisteredAt: true,
  createdAt: true,
  organizedEvents: { where: { deletedAt: null }, select: { id: true } },
  eventOrganizerAssignments: {
    where: { event: { deletedAt: null } },
    select: { eventId: true },
  },
  eventStaffAssignments: {
    where: { isActive: true, event: { deletedAt: null } },
    select: { eventId: true },
  },
  _count: { select: { tickets: true } },
} as const;

@Injectable()
export class AdminUsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(admin: UserSummaryDto): Promise<AdminUserListItemDto[]> {
    this.assertAdmin(admin);
    // shortcut: loads every user and the UI filters client-side, like the events review; paginate server-side past a few thousand users.
    const users = await this.prisma.user.findMany({
      where: { deletedAt: null },
      select: LIST_SELECT,
      orderBy: { createdAt: 'desc' },
    });
    return users.map((u) => this.toListItem(u));
  }

  async findOne(admin: UserSummaryDto, id: string): Promise<AdminUserDetailDto> {
    this.assertAdmin(admin);
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: {
        ...LIST_SELECT,
        contactNumber: true,
        updatedAt: true,
        organizedEvents: {
          where: { deletedAt: null },
          select: EVENT_SELECT,
        },
        eventOrganizerAssignments: {
          where: { event: { deletedAt: null } },
          select: { eventId: true, event: { select: EVENT_SELECT } },
        },
        eventStaffAssignments: {
          where: { isActive: true, event: { deletedAt: null } },
          select: { eventId: true, event: { select: EVENT_SELECT } },
        },
        checkpointAssignments: {
          where: { isActive: true, checkpoint: { deletedAt: null } },
          select: { checkpoint: { select: { name: true, eventId: true } } },
        },
        tickets: {
          where: { event: { deletedAt: null } },
          select: {
            id: true,
            ticketCode: true,
            status: true,
            ticketType: true,
            createdAt: true,
            firstScannedAt: true,
            event: { select: EVENT_SELECT },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!user) throw new NotFoundException(`User '${id}' not found`);

    const organized = new Map<string, AdminUserEventDto & { isOwner: boolean }>();
    for (const ev of user.organizedEvents) organized.set(ev.id, { ...ev, isOwner: true });
    for (const a of user.eventOrganizerAssignments) {
      if (!organized.has(a.eventId)) organized.set(a.eventId, { ...a.event, isOwner: false });
    }

    return {
      ...this.toListItem(user),
      contactNumber: user.contactNumber,
      faceRegisteredAt: user.faceRegisteredAt,
      updatedAt: user.updatedAt,
      organizedEvents: [...organized.values()].sort(byStartDesc),
      staffedEvents: user.eventStaffAssignments
        .map((a) => ({
          ...a.event,
          stations: user.checkpointAssignments
            .filter((c) => c.checkpoint.eventId === a.eventId)
            .map((c) => c.checkpoint.name),
        }))
        .sort(byStartDesc),
      tickets: user.tickets,
    };
  }

  async update(
    admin: UserSummaryDto,
    id: string,
    dto: UpdateAdminUserDto,
  ): Promise<AdminUserDetailDto> {
    this.assertAdmin(admin);
    const { isAdmin, isActive, mustChangePassword } = dto ?? {};
    const flags = [isAdmin, isActive, mustChangePassword];
    if (flags.every((f) => f === undefined)) {
      throw new BadRequestException('Nothing to update');
    }
    if (flags.some((f) => f !== undefined && typeof f !== 'boolean')) {
      throw new BadRequestException('isAdmin, isActive and mustChangePassword must be true or false');
    }
    if (id === admin.id && isAdmin === false) {
      throw new BadRequestException('You cannot remove your own admin access');
    }
    if (id === admin.id && isActive === false) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const target = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { role: true },
    });
    if (!target) throw new NotFoundException(`User '${id}' not found`);

    let role: UserRole | undefined;
    if (isAdmin === true) role = UserRole.ADMIN;
    // Demoting drops back to the plain account role everyone else has.
    else if (isAdmin === false && target.role === UserRole.ADMIN) role = UserRole.USER;

    await this.prisma.user.update({
      where: { id },
      data: {
        ...(role ? { role } : {}),
        ...(isActive !== undefined ? { isActive } : {}),
        ...(mustChangePassword !== undefined ? { mustChangePassword } : {}),
      },
    });
    return this.findOne(admin, id);
  }

  /** Hard delete: permanently removes the user, their owned events, and scan logs they recorded. */
  async hardDelete(admin: UserSummaryDto, id: string): Promise<void> {
    this.assertAdmin(admin);
    if (id === admin.id) {
      throw new BadRequestException('You cannot delete your own account');
    }

    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!target) {
      throw new NotFoundException(`User '${id}' not found`);
    }

    await this.prisma.$transaction(async (tx) => {
      // Event.organizer and AttendanceLog.scannedBy use onDelete: Restrict in Prisma.
      await tx.event.deleteMany({ where: { organizerId: id } });
      await tx.attendanceLog.deleteMany({ where: { scannedByUserId: id } });
      await tx.user.delete({ where: { id } });
    });
  }

  private assertAdmin(user: UserSummaryDto): void {
    if (user.role !== 'ADMIN') {
      throw new ForbiddenException('Only administrators can manage users');
    }
  }

  private toListItem(u: {
    id: string;
    fullName: string;
    email: string;
    studentId: string | null;
    affiliation: string | null;
    role: UserRole;
    isActive: boolean;
    mustChangePassword: boolean;
    faceRegisteredAt: Date | null;
    createdAt: Date;
    organizedEvents: { id: string }[];
    eventOrganizerAssignments: { eventId: string }[];
    eventStaffAssignments: { eventId: string }[];
    _count: { tickets: number };
  }): AdminUserListItemDto {
    const organizedIds = new Set([
      ...u.organizedEvents.map((e) => e.id),
      ...u.eventOrganizerAssignments.map((a) => a.eventId),
    ]);
    return {
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      studentId: u.studentId,
      affiliation: u.affiliation,
      isAdmin: u.role === UserRole.ADMIN,
      isActive: u.isActive,
      mustChangePassword: u.mustChangePassword,
      faceRegistered: u.faceRegisteredAt !== null,
      createdAt: u.createdAt,
      organizedEventsCount: organizedIds.size,
      staffedEventsCount: u.eventStaffAssignments.length,
      ticketsCount: u._count.tickets,
    };
  }
}

const byStartDesc = (a: { startDate: Date }, b: { startDate: Date }) =>
  b.startDate.getTime() - a.startDate.getTime();
