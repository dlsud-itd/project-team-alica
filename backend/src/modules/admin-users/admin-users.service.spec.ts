import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AdminUsersService } from './admin-users.service.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { UserSummaryDto } from '../auth/auth.service.js';

const admin: UserSummaryDto = { id: 'adm-1', email: 'a@x.ph', fullName: 'Admin', role: 'ADMIN' };
const plain: UserSummaryDto = { id: 'usr-1', email: 'u@x.ph', fullName: 'User', role: 'USER' };

function userRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'usr-1',
    fullName: 'User',
    email: 'u@x.ph',
    studentId: null,
    affiliation: null,
    role: 'USER',
    isActive: true,
    mustChangePassword: false,
    faceRegisteredAt: null,
    createdAt: new Date(),
    contactNumber: null,
    updatedAt: new Date(),
    organizedEvents: [],
    eventOrganizerAssignments: [],
    eventStaffAssignments: [],
    checkpointAssignments: [],
    tickets: [],
    _count: { tickets: 0 },
    ...overrides,
  };
}

describe('AdminUsersService', () => {
  let prisma: {
    user: {
      findMany: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    event: { deleteMany: ReturnType<typeof vi.fn> };
    attendanceLog: { deleteMany: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let service: AdminUsersService;

  beforeEach(() => {
    prisma = {
      user: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      event: { deleteMany: vi.fn() },
      attendanceLog: { deleteMany: vi.fn() },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
    };
    service = new AdminUsersService(prisma as unknown as PrismaService);
  });

  it('rejects non-admins', async () => {
    await expect(service.list(plain)).rejects.toThrow(ForbiddenException);
    await expect(service.findOne(plain, 'x')).rejects.toThrow(ForbiddenException);
    await expect(service.update(plain, 'x', { isAdmin: true })).rejects.toThrow(ForbiddenException);
  });

  it('derives organizer/staff counts from assignments, deduping owner + co-organizer', async () => {
    prisma.user.findMany.mockResolvedValue([
      userRow({
        role: 'ORGANIZER',
        organizedEvents: [{ id: 'e1' }],
        eventOrganizerAssignments: [{ eventId: 'e1' }, { eventId: 'e2' }],
        eventStaffAssignments: [{ eventId: 'e3' }],
        _count: { tickets: 4 },
      }),
    ]);
    const [u] = await service.list(admin);
    expect(u).toMatchObject({ isAdmin: false, organizedEventsCount: 2, staffedEventsCount: 1, ticketsCount: 4 });
  });

  it('refuses to remove your own admin access or deactivate yourself', async () => {
    await expect(service.update(admin, admin.id, { isAdmin: false })).rejects.toThrow(BadRequestException);
    await expect(service.update(admin, admin.id, { isActive: false })).rejects.toThrow(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('rejects empty or non-boolean updates', async () => {
    await expect(service.update(admin, 'usr-1', {})).rejects.toThrow(BadRequestException);
    await expect(
      service.update(admin, 'usr-1', { isAdmin: 'yes' as unknown as boolean }),
    ).rejects.toThrow(BadRequestException);
  });

  it('404s for missing users', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.update(admin, 'nope', { isAdmin: true })).rejects.toThrow(NotFoundException);
  });

  it('promotes to ADMIN and demotes back to USER', async () => {
    prisma.user.findFirst.mockResolvedValueOnce({ role: 'ATTENDEE' }).mockResolvedValueOnce(userRow({ role: 'ADMIN' }));
    await service.update(admin, 'usr-1', { isAdmin: true });
    expect(prisma.user.update).toHaveBeenLastCalledWith({ where: { id: 'usr-1' }, data: { role: 'ADMIN' } });

    prisma.user.findFirst.mockResolvedValueOnce({ role: 'ADMIN' }).mockResolvedValueOnce(userRow());
    await service.update(admin, 'usr-1', { isAdmin: false });
    expect(prisma.user.update).toHaveBeenLastCalledWith({ where: { id: 'usr-1' }, data: { role: 'USER' } });
  });

  it('deactivates and reactivates an account', async () => {
    prisma.user.findFirst.mockResolvedValueOnce({ role: 'USER' }).mockResolvedValueOnce(userRow({ isActive: false }));
    await service.update(admin, 'usr-1', { isActive: false });
    expect(prisma.user.update).toHaveBeenLastCalledWith({ where: { id: 'usr-1' }, data: { isActive: false } });

    prisma.user.findFirst.mockResolvedValueOnce({ role: 'USER' }).mockResolvedValueOnce(userRow());
    await service.update(admin, 'usr-1', { isActive: true });
    expect(prisma.user.update).toHaveBeenLastCalledWith({ where: { id: 'usr-1' }, data: { isActive: true } });
  });

  it('flags a forced password change without touching the role', async () => {
    prisma.user.findFirst.mockResolvedValueOnce({ role: 'USER' }).mockResolvedValueOnce(userRow({ mustChangePassword: true }));
    const res = await service.update(admin, 'usr-1', { mustChangePassword: true });
    expect(prisma.user.update).toHaveBeenLastCalledWith({ where: { id: 'usr-1' }, data: { mustChangePassword: true } });
    expect(res.mustChangePassword).toBe(true);
  });

  it('hard-deletes a user and restricted relations in a transaction', async () => {
    await expect(service.hardDelete(plain, 'usr-1')).rejects.toThrow(ForbiddenException);
    await expect(service.hardDelete(admin, admin.id)).rejects.toThrow(BadRequestException);

    prisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(service.hardDelete(admin, 'missing')).rejects.toThrow(NotFoundException);

    prisma.user.findUnique.mockResolvedValueOnce({ id: 'usr-1' });
    await service.hardDelete(admin, 'usr-1');

    expect(prisma.event.deleteMany).toHaveBeenCalledWith({ where: { organizerId: 'usr-1' } });
    expect(prisma.attendanceLog.deleteMany).toHaveBeenCalledWith({ where: { scannedByUserId: 'usr-1' } });
    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'usr-1' } });
  });
});
