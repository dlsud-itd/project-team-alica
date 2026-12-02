import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EventApprovalStatus, TicketStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import ExcelJS from 'exceljs';
import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';
import { EventsService } from './events.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { UserSummaryDto } from '../auth/auth.service.js';
import { GuestInvitationMailer } from './guest-invitation-mailer.service.js';

const ORGANIZER: UserSummaryDto = {
  id: 'usr-org',
  email: 'organizer@alica.ph',
  fullName: 'Campus Organizer',
  role: 'ORGANIZER',
};

const ADMIN: UserSummaryDto = {
  id: 'usr-admin',
  email: 'admin@dlsud.edu.ph',
  fullName: 'System Administrator',
  role: 'ADMIN',
};

const futureIso = (daysAhead: number, hour: number) => {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
};

const dbEvent = (overrides: Record<string, unknown> = {}) => ({
  id: 'evt-1',
  title: 'Tech Summit',
  slug: 'tech-summit',
  description: null,
  venueName: 'Gymnasium',
  startDate: new Date(futureIso(10, 9)),
  endDate: new Date(futureIso(10, 17)),
  capacity: 100,
  allowWalkIns: false,
  isActive: true,
  deletedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  approvalStatus: EventApprovalStatus.PENDING,
  reviewNotes: null,
  reviewedAt: null,
  reviewedById: null,
  organizerId: 'usr-org',
  ...overrides,
});

describe('EventsService', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  let service: EventsService;
  let prisma: {
    event: Record<string, ReturnType<typeof vi.fn>>;
    ticket: Record<string, ReturnType<typeof vi.fn>>;
    user: Record<string, ReturnType<typeof vi.fn>>;
    checkpoint: Record<string, ReturnType<typeof vi.fn>>;
    attendanceLog: Record<string, ReturnType<typeof vi.fn>>;
    checkpointStaff: Record<string, ReturnType<typeof vi.fn>>;
    eventStaff: Record<string, ReturnType<typeof vi.fn>>;
    eventOrganizer: Record<string, ReturnType<typeof vi.fn>>;
  };
  let invitationMailer: {
    assertConfigured: ReturnType<typeof vi.fn>;
    sendInvitation: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    prisma = {
      event: {
        create: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        findUnique: vi.fn().mockResolvedValue(null),
        update: vi.fn(),
      },
      ticket: {
        count: vi.fn().mockResolvedValue(0),
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn(),
        update: vi.fn(),
        create: vi.fn(),
      },
      user: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      },
      checkpoint: {
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: `chk-${data.name.toLowerCase().replace(/\s+/g, '-')}`, ...data }),
        ),
      },
      attendanceLog: {
        count: vi.fn().mockResolvedValue(0),
        findMany: vi.fn().mockResolvedValue([]),
      },
      checkpointStaff: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        upsert: vi.fn(),
        updateMany: vi.fn(),
      },
      eventStaff: {
        findMany: vi.fn().mockResolvedValue([]),
        upsert: vi.fn(),
        updateMany: vi.fn(),
      },
      eventOrganizer: {
        findMany: vi.fn().mockResolvedValue([]),
        createMany: vi.fn().mockResolvedValue({ count: 0 }),
        upsert: vi.fn(),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };
    invitationMailer = {
      assertConfigured: vi.fn().mockResolvedValue(undefined),
      sendInvitation: vi.fn().mockResolvedValue(undefined),
      sendOrganizerInvitation: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsService,
        { provide: PrismaService, useValue: prisma },
        { provide: GuestInvitationMailer, useValue: invitationMailer },
      ],
    }).compile();

    service = module.get<EventsService>(EventsService);
  });

  describe('importGuestUsers', () => {
    const csv = [
      'First Name,Last Name,Email,Affiliation',
      'Alex,Guest,alex@example.org,CS Department',
      'Sam,Guest,sam@example.org,',
    ].join('\n');

    beforeEach(() => {
      prisma.event.findFirst.mockResolvedValue(dbEvent());
      prisma.user.create.mockImplementation(({ data }) =>
        Promise.resolve({
          id: data.id ?? randomUUID(),
          email: data.email,
          fullName: data.fullName,
          tickets: [
            {
              id: 'ticket-created',
              ticketCode: data.tickets.create.ticketCode,
            },
          ],
        }),
      );
    });

    it('creates distinct attendee credentials and returns them only in opted-in test mode', async () => {
      vi.stubEnv('NODE_ENV', 'test');
      vi.stubEnv('GUEST_IMPORT_DEBUG_CREDENTIALS', 'true');

      const result = await service.importGuestUsers(
        ORGANIZER,
        'evt-1',
        { originalname: 'guests.csv', buffer: Buffer.from(csv) },
        'true',
      );

      expect(result.summary).toEqual({
        created: 2,
        skipped: 0,
        emailFailures: 0,
      });
      expect(result.credentials).toHaveLength(2);
      expect(result.credentials?.[0].temporaryPassword).not.toBe(
        result.credentials?.[1].temporaryPassword,
      );
      expect(
        result.credentials?.every(
          ({ temporaryPassword }) => temporaryPassword.length === 10,
        ),
      ).toBe(true);

      const { data: firstData } = prisma.user.create.mock.calls[0][0];
      expect(firstData.id).toBeUndefined();
      expect(result.created[0].id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      expect(firstData.role).toBe('ATTENDEE');
      expect(firstData.studentId).toBeNull();
      expect(firstData.mustChangePassword).toBe(true);
      expect(firstData.affiliation).toBe('CS Department');
      expect(firstData.tickets.create).toMatchObject({
        firstName: 'Alex',
        lastName: 'Guest',
        email: 'alex@example.org',
        studentId: null,
        affiliation: 'CS Department',
        ticketType: 'REGULAR',
        status: 'REGISTERED',
        event: { connect: { id: 'evt-1' } },
      });
      expect(firstData.tickets.create.ticketCode).toMatch(/^CHK-/);
      expect(firstData.tickets.create.qrPayload).toBe(
        firstData.tickets.create.ticketCode,
      );
      expect(result.created[0].ticketId).toBe('ticket-created');
      expect(
        await bcrypt.compare(
          result.credentials![0].temporaryPassword,
          firstData.passwordHash,
        ),
      ).toBe(true);
      expect(prisma.user.create.mock.calls[1][0].data.affiliation).toBe(
        'Guest / Imported Attendee',
      );
      expect(invitationMailer.sendInvitation).toHaveBeenCalledTimes(2);
      expect(invitationMailer.sendInvitation.mock.calls[0][0].ticketCode).toBe(
        firstData.tickets.create.ticketCode,
      );
    });

    it('does not disclose passwords unless explicitly enabled by the server', async () => {
      vi.stubEnv('NODE_ENV', 'test');
      vi.stubEnv('GUEST_IMPORT_DEBUG_CREDENTIALS', 'false');

      await expect(
        service.importGuestUsers(
          ORGANIZER,
          'evt-1',
          { originalname: 'guests.csv', buffer: Buffer.from(csv) },
          true,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(invitationMailer.sendInvitation).not.toHaveBeenCalled();
    });

    it('reports invalid rows and duplicate emails without creating them', async () => {
      const file = Buffer.from(
        [
          'First Name,Last Name,Email',
          'Alex,Guest,alex@example.org',
          'Another,Name,alex@example.org',
          'Invalid,Email,bad-address',
          'Existing,Guest,existing@example.org',
        ].join('\n'),
      );
      prisma.ticket.findMany.mockResolvedValue([
        { email: 'existing@example.org' },
      ]);

      const result = await service.importGuestUsers(ORGANIZER, 'evt-1', {
        originalname: 'guests.csv',
        buffer: file,
      });

      expect(result.summary).toEqual({
        created: 1,
        skipped: 3,
        emailFailures: 0,
      });
      expect(result.skipped).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ row: 3, reason: 'duplicate_in_file' }),
          expect.objectContaining({ row: 4, reason: 'invalid_email' }),
          expect.objectContaining({
            row: 5,
            reason: 'email_already_registered_for_event',
          }),
        ]),
      );
      expect(result).not.toHaveProperty('credentials');
      expect(prisma.user.create).toHaveBeenCalledTimes(1);
    });

    it('adds existing registered users directly to event attendees', async () => {
      const file = Buffer.from(
        [
          'First Name,Last Name,Email',
          'Maria,Santos,maria@example.org',
        ].join('\n'),
      );
      prisma.user.findMany.mockResolvedValue([
        {
          id: 'usr-maria',
          email: 'maria@example.org',
          fullName: 'Maria Santos',
          studentId: '202300255',
          contactNumber: '09171234567',
          affiliation: 'DLSUD',
        },
      ]);
      prisma.ticket.create.mockResolvedValue({
        id: 'tkt-maria',
        ticketCode: 'CHK-MARIA-1234',
      });

      const result = await service.importGuestUsers(ORGANIZER, 'evt-1', {
        originalname: 'guests.csv',
        buffer: file,
      });

      expect(result.summary.created).toBe(1);
      expect(result.summary.skipped).toBe(0);
      expect(prisma.ticket.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            event: { connect: { id: 'evt-1' } },
            user: { connect: { id: 'usr-maria' } },
            email: 'maria@example.org',
          }),
        }),
      );
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(invitationMailer.sendInvitation).not.toHaveBeenCalled();
    });

    it('skips guests when the event is at capacity', async () => {
      prisma.event.findFirst.mockResolvedValue(dbEvent({ capacity: 1 }));
      prisma.ticket.count.mockResolvedValue(1);

      const result = await service.importGuestUsers(ORGANIZER, 'evt-1', {
        originalname: 'guests.csv',
        buffer: Buffer.from(csv),
      });

      expect(result.summary).toEqual({
        created: 0,
        skipped: 2,
        emailFailures: 0,
      });
      expect(
        result.skipped.every(
          (skipped) => skipped.reason === 'event_capacity_reached',
        ),
      ).toBe(true);
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(invitationMailer.assertConfigured).not.toHaveBeenCalled();
    });

    it('parses XLSX workbooks as well as CSV files', async () => {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Guests');
      worksheet.addRow(['First Name', 'Last Name', 'Email']);
      worksheet.addRow(['Taylor', 'Guest', 'taylor@example.org']);
      const fileBuffer = Buffer.from(await workbook.xlsx.writeBuffer());

      const result = await service.importGuestUsers(ORGANIZER, 'evt-1', {
        originalname: 'guests.xlsx',
        buffer: fileBuffer,
      });

      expect(result.created).toHaveLength(1);
      expect(result.created[0].email).toBe('taylor@example.org');
    });

    it('supports custom column mapping with single full name, student ID, and contact number', async () => {
      const customCsv = [
        'Complete Name,E-Mail Address,ID Number,Phone,Department,Extra Info',
        'Juan Dela Cruz,juan@example.org,2022-00123,+63-912-345-6789,Engineering,Ignored field',
      ].join('\n');

      const result = await service.importGuestUsers(
        ORGANIZER,
        'evt-1',
        { originalname: 'custom.csv', buffer: Buffer.from(customCsv) },
        false,
        {
          nameMode: 'single',
          fullNameColumn: 'Complete Name',
          emailColumn: 'E-Mail Address',
          studentIdColumn: 'ID Number',
          contactNumberColumn: 'Phone',
          affiliationColumn: 'Department',
        },
      );

      expect(result.summary.created).toBe(1);
      expect(result.created[0].email).toBe('juan@example.org');
      expect(result.created[0].fullName).toBe('Juan Dela Cruz');
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            fullName: 'Juan Dela Cruz',
            studentId: '2022-00123',
            contactNumber: '+63-912-345-6789',
            affiliation: 'Engineering',
            tickets: expect.objectContaining({
              create: expect.objectContaining({
                firstName: 'Juan Dela Cruz',
                lastName: 'Juan Dela Cruz',
                studentId: '2022-00123',
                contactNumber: '+63-912-345-6789',
              }),
            }),
          }),
        }),
      );
    });

    it('supports split name custom mapping with numeric column indexes without headers', async () => {
      const noHeaderCsv = [
        'Maria,Santos,maria@example.org,2023-99999',
      ].join('\n');

      const result = await service.importGuestUsers(
        ORGANIZER,
        'evt-1',
        { originalname: 'noheader.csv', buffer: Buffer.from(noHeaderCsv) },
        false,
        {
          hasHeaders: false,
          nameMode: 'split',
          firstNameColumn: 1,
          lastNameColumn: 2,
          emailColumn: 3,
          studentIdColumn: 4,
        },
      );

      expect(result.summary.created).toBe(1);
      expect(result.created[0].fullName).toBe('Maria Santos');
    });
  });

  describe('create', () => {
    const dto = {
      name: 'AI Workshop',
      venue: 'Lab 1',
      starts_at: futureIso(5, 9),
      ends_at: futureIso(5, 12),
      capacity: 40,
    };

    it('submits the event as pending for the current organizer', async () => {
      prisma.event.create.mockImplementation(({ data }) =>
        Promise.resolve(dbEvent({ ...data, id: 'evt-new' })),
      );

      const res = await service.create(ORGANIZER, dto);

      const { data } = prisma.event.create.mock.calls[0][0];
      expect(data.approvalStatus).toBe(EventApprovalStatus.PENDING);
      expect(data.organizerId).toBe('usr-org');
      expect(data.slug).toBe('ai-workshop');
      expect(res.approval_status).toBe('Pending');
    });

    it('allows any user to create a private event with immediate approval', async () => {
      prisma.event.create.mockImplementation(({ data }) =>
        Promise.resolve(dbEvent({ ...data, id: 'evt-private' })),
      );
      const res = await service.create(
        { ...ORGANIZER, role: 'USER' as any },
        { ...dto, is_private: true },
      );
      expect(res.approval_status).toBe('Approved');
      expect(res.is_private).toBe(true);
    });

    it('rejects events that start in the past', async () => {
      await expect(
        service.create(ORGANIZER, {
          ...dto,
          starts_at: '2020-01-01T09:00:00Z',
          ends_at: '2020-01-01T10:00:00Z',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an invalid capacity', async () => {
      await expect(
        service.create(ORGANIZER, { ...dto, capacity: 0 }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('review', () => {
    it('only lets admins review', async () => {
      await expect(
        service.review(ORGANIZER, 'evt-1', { decision: 'APPROVED' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('requires a reason when rejecting', async () => {
      await expect(
        service.review(ADMIN, 'evt-1', { decision: 'REJECTED', notes: ' ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('records the decision and reviewer', async () => {
      prisma.event.findFirst.mockResolvedValue(dbEvent());
      prisma.event.update.mockImplementation(({ data }) =>
        Promise.resolve({
          ...dbEvent(data),
          organizer: { fullName: 'Campus Organizer', email: 'o@alica.ph' },
          _count: { tickets: 0 },
        }),
      );

      const res = await service.review(ADMIN, 'evt-1', {
        decision: 'APPROVED',
      });

      const { data } = prisma.event.update.mock.calls[0][0];
      expect(data.approvalStatus).toBe('APPROVED');
      expect(data.reviewedById).toBe('usr-admin');
      expect(res.approval_status).toBe('Approved');
      expect(res.organizer_name).toBe('Campus Organizer');
    });
  });

  it('resubmits a rejected event when the organizer edits it', async () => {
    prisma.event.findFirst.mockResolvedValue(
      dbEvent({ approvalStatus: EventApprovalStatus.REJECTED }),
    );
    prisma.event.update.mockImplementation(({ data }) =>
      Promise.resolve(dbEvent({ approvalStatus: data.approvalStatus })),
    );

    const res = await service.update(ORGANIZER, 'evt-1', { venue: 'Hall B' });

    const { data } = prisma.event.update.mock.calls[0][0];
    expect(data.approvalStatus).toBe(EventApprovalStatus.PENDING);
    expect(data.reviewNotes).toBeNull();
    expect(res.approval_status).toBe('Pending');
  });

  it('updates category, banner image, and schedule', async () => {
    prisma.event.findFirst.mockResolvedValue(dbEvent());
    prisma.event.update.mockImplementation(({ data }) =>
      Promise.resolve(
        dbEvent({
          category: data.category,
          bannerImageUrl: data.bannerImageUrl,
          schedule: data.schedule,
        }),
      ),
    );

    const scheduleData = [
      {
        id: 'sch-1',
        time: '10:00 AM',
        title: 'Tech Keynote',
        description: 'Keynote description',
        type: 'KEYNOTE' as const,
        location: 'Hall A',
      },
    ];

    const res = await service.update(ORGANIZER, 'evt-1', {
      category: 'WORKSHOP',
      banner_image_url: 'https://example.com/banner.png',
      schedule: scheduleData,
    });

    const { data } = prisma.event.update.mock.calls[0][0];
    expect(data.category).toBe('Workshop');
    expect(data.bannerImageUrl).toBe('https://example.com/banner.png');
    expect(data.schedule).toEqual(scheduleData);
    expect(res.category).toBe('Workshop');
    expect(res.banner_image_url).toBe('https://example.com/banner.png');
    expect(res.schedule).toEqual(scheduleData);
  });

  it('updates speakers and preserves explicitly cleared empty schedule/speakers arrays', async () => {
    const speakersData = [
      {
        id: 'spk-custom-1',
        name: 'Dr. Maria Santos',
        role: 'AI Lead',
        company: 'TechLab',
        topic: 'Agentic Systems',
      },
    ];
    prisma.event.findFirst.mockResolvedValue(
      dbEvent({ slug: 'devcon-manila-2026', schedule: [], speakers: [] }),
    );
    prisma.event.update.mockImplementation(({ data }) =>
      Promise.resolve(
        dbEvent({
          slug: 'devcon-manila-2026',
          schedule: data.schedule,
          speakers: data.speakers,
        }),
      ),
    );

    const updated = await service.update(ORGANIZER, 'evt-1', {
      schedule: [],
      speakers: speakersData,
    });
    expect(updated.schedule).toEqual([]);
    expect(updated.speakers).toEqual(speakersData);

    prisma.event.findFirst.mockResolvedValue({
      ...dbEvent({
        id: 'evt-devcon-manila-2026',
        slug: 'devcon-manila-2026',
        approvalStatus: EventApprovalStatus.APPROVED,
        schedule: [],
        speakers: [],
      }),
      organizer: { id: 'usr-org', fullName: 'Campus Organizer', affiliation: 'Council' },
      staff: [],
      tickets: [],
      checkpoints: [],
    });

    const details = await service.findOne('devcon-manila-2026');
    expect(details.schedule).toEqual([]);
    expect(details.speakers).toEqual([]);
  });

  it('only lists approved events publicly', async () => {
    prisma.event.findMany.mockResolvedValue([]);
    await service.findAll();
    expect(prisma.event.findMany.mock.calls[0][0].where.approvalStatus).toBe(
      EventApprovalStatus.APPROVED,
    );
  });

  describe('cancelRegistrant and restoreRegistrant', () => {
    const mockTicket = {
      id: 'tkt-1',
      eventId: 'evt-1',
      firstName: 'Alice',
      lastName: 'Smith',
      email: 'alice@example.com',
      studentId: '2023-1234',
      ticketCode: 'CHK-2026-ALICE',
      status: TicketStatus.REGISTERED,
      createdAt: new Date(),
    };

    it('cancels registrant for an owned event', async () => {
      prisma.event.findFirst.mockResolvedValue(dbEvent());
      prisma.ticket.findFirst.mockResolvedValue(mockTicket);
      prisma.ticket.update.mockResolvedValue({
        ...mockTicket,
        status: TicketStatus.CANCELLED,
      });

      const res = await service.cancelRegistrant(ORGANIZER, 'evt-1', 'tkt-1');
      expect(res.status).toBe('Cancelled');
      expect(prisma.ticket.update).toHaveBeenCalledWith({
        where: { id: 'tkt-1' },
        data: { status: TicketStatus.CANCELLED },
      });
    });

    it('rejects cancellation if registrant already cancelled', async () => {
      prisma.event.findFirst.mockResolvedValue(dbEvent());
      prisma.ticket.findFirst.mockResolvedValue({
        ...mockTicket,
        status: TicketStatus.CANCELLED,
      });

      await expect(
        service.cancelRegistrant(ORGANIZER, 'evt-1', 'tkt-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('restores a cancelled registrant when capacity is available', async () => {
      prisma.event.findFirst.mockResolvedValue(dbEvent({ capacity: 100 }));
      prisma.ticket.findFirst.mockResolvedValue({
        ...mockTicket,
        status: TicketStatus.CANCELLED,
      });
      prisma.ticket.count.mockResolvedValue(50);
      prisma.ticket.update.mockResolvedValue({
        ...mockTicket,
        status: TicketStatus.REGISTERED,
      });

      const res = await service.restoreRegistrant(ORGANIZER, 'evt-1', 'tkt-1');
      expect(res.status).toBe('Registered');
      expect(prisma.ticket.update).toHaveBeenCalledWith({
        where: { id: 'tkt-1' },
        data: { status: TicketStatus.REGISTERED },
      });
    });

    it('rejects restore if event is at capacity', async () => {
      prisma.event.findFirst.mockResolvedValue(dbEvent({ capacity: 100 }));
      prisma.ticket.findFirst.mockResolvedValue({
        ...mockTicket,
        status: TicketStatus.CANCELLED,
      });
      prisma.ticket.count.mockResolvedValue(100);

      await expect(
        service.restoreRegistrant(ORGANIZER, 'evt-1', 'tkt-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects restore if registrant is not cancelled', async () => {
      prisma.event.findFirst.mockResolvedValue(dbEvent());
      prisma.ticket.findFirst.mockResolvedValue(mockTicket);

      await expect(
        service.restoreRegistrant(ORGANIZER, 'evt-1', 'tkt-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findAccessibleEvent, getLiveOverview, and getEventCheckpoints', () => {
    const dynamicOrganizer: UserSummaryDto = {
      id: 'usr-org',
      email: 'organizer@alica.ph',
      fullName: 'Campus Organizer',
      role: 'USER',
    };

    const assignedStaff: UserSummaryDto = {
      id: 'usr-staff',
      email: 'staff@checkpoint.ph',
      fullName: 'Station Staff',
      role: 'USER',
    };

    const unrelatedUser: UserSummaryDto = {
      id: 'usr-other',
      email: 'other@alica.ph',
      fullName: 'Other User',
      role: 'USER',
    };

    it('allows a USER-role event organizer to access live overview and checkpoints with parentId', async () => {
      prisma.event.findFirst.mockResolvedValue(dbEvent({ staff: [] }));
      prisma.checkpoint.findMany.mockResolvedValue([
        {
          id: 'chk-booth-1',
          name: 'AWS Booth',
          location: 'Hall A',
          type: 'BOOTH',
          allowMultipleScans: true,
          requireMainEntry: false,
          parentId: null,
          _count: { attendanceLogs: 4 },
        },
        {
          id: 'chk-sub-1',
          name: 'AWS Demo 1',
          location: 'Hall A',
          type: 'BOOTH',
          allowMultipleScans: true,
          requireMainEntry: false,
          parentId: 'chk-booth-1',
          _count: { attendanceLogs: 2 },
        },
      ]);

      const overview = await service.getLiveOverview(dynamicOrganizer, 'evt-1');
      expect(overview.organizerId).toBe('usr-org');
      expect(overview.stationTraffic).toHaveLength(2);

      const checkpoints = await service.getEventCheckpoints(dynamicOrganizer, 'evt-1');
      expect(checkpoints).toHaveLength(2);
      expect(checkpoints[1].parentId).toBe('chk-booth-1');
    });

    it('lists scans with station/status filters and a capped limit', async () => {
      prisma.event.findFirst.mockResolvedValue(dbEvent({ staff: [] }));
      prisma.attendanceLog.findMany.mockResolvedValue([
        {
          id: 'log-1',
          ticketCode: 'CHK-1',
          checkpointId: 'chk-booth-1',
          scannedAt: new Date('2026-09-24T08:00:00Z'),
          scanResult: 'DUPLICATE',
          checkpoint: { name: 'AWS Booth' },
          ticket: { firstName: 'Alex', lastName: 'Martin', affiliation: null },
        },
      ]);

      const scans = await service.listScans(dynamicOrganizer, 'evt-1', {
        checkpointId: 'chk-booth-1',
        status: 'DUPLICATE',
        limit: 9999,
      });

      expect(prisma.attendanceLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            checkpoint: { eventId: 'evt-1' },
            checkpointId: 'chk-booth-1',
            scanResult: 'DUPLICATE',
          },
          take: 500,
        }),
      );
      expect(scans[0]).toMatchObject({
        stationId: 'chk-booth-1',
        stationName: 'AWS Booth',
        attendeeName: 'Alex Martin',
        statusLabel: 'Duplicate',
      });

      await service.listScans(dynamicOrganizer, 'evt-1', { status: 'BOGUS' });
      expect(prisma.attendanceLog.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: { checkpoint: { eventId: 'evt-1' } }, take: 100 }),
      );
      await expect(service.listScans(unrelatedUser, 'evt-1')).rejects.toThrow(ForbiddenException);
    });

    it('allows assigned USER-role staff and rejects unrelated USERs', async () => {
      prisma.event.findFirst.mockResolvedValue(
        dbEvent({ staff: [{ userId: 'usr-staff', isActive: true }] }),
      );
      prisma.checkpoint.findMany.mockResolvedValue([]);

      await expect(
        service.getEventCheckpoints(assignedStaff, 'evt-1'),
      ).resolves.toEqual([]);

      await expect(
        service.getLiveOverview(unrelatedUser, 'evt-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows assigned staff to view registrants, toggle check-ins, and view staff', async () => {
      prisma.event.findFirst.mockResolvedValue(
        dbEvent({ staff: [{ userId: 'usr-staff', isActive: true }] }),
      );
      prisma.ticket.findMany.mockResolvedValue([
        {
          id: 'tkt-1',
          eventId: 'evt-1',
          userId: 'usr-attendee',
          firstName: 'Alice',
          lastName: 'Smith',
          email: 'alice@example.com',
          ticketCode: 'TKT-1001',
          status: TicketStatus.REGISTERED,
          createdAt: new Date(),
        },
      ]);
      prisma.ticket.findFirst.mockResolvedValue({
        id: 'tkt-1',
        eventId: 'evt-1',
        status: TicketStatus.REGISTERED,
        firstScannedAt: null,
      });
      prisma.ticket.update.mockResolvedValue({
        id: 'tkt-1',
        eventId: 'evt-1',
        userId: 'usr-attendee',
        firstName: 'Alice',
        lastName: 'Smith',
        email: 'alice@example.com',
        ticketCode: 'TKT-1001',
        status: TicketStatus.CHECKED_IN,
        createdAt: new Date(),
      });
      prisma.eventStaff.findMany.mockResolvedValue([
        {
          id: 'es-1',
          assignedAt: new Date(),
          user: {
            id: 'usr-staff',
            email: 'staff@checkpoint.ph',
            fullName: 'Station Staff',
            affiliation: 'Staff Dept',
          },
        },
      ]);

      const registrants = await service.findRegistrants(assignedStaff, 'evt-1');
      expect(registrants).toHaveLength(1);
      expect(registrants[0].full_name).toBe('Alice Smith');

      const toggled = await service.toggleCheckIn(assignedStaff, 'evt-1', 'tkt-1');
      expect(toggled.status).toBe('Checked In');

      const staff = await service.getStaff(assignedStaff, 'evt-1');
      expect(staff).toHaveLength(1);
      expect(staff[0].fullName).toBe('Station Staff');
    });

    it('returns assigned events for staff in findForOrganizer', async () => {
      prisma.event.findMany.mockResolvedValue([
        {
          ...dbEvent({ id: 'evt-assigned' }),
          _count: { tickets: 5, checkpoints: 2 },
          tickets: [{ id: 'tkt-checked' }],
        },
      ]);

      const events = await service.findForOrganizer(assignedStaff);
      expect(events).toHaveLength(1);
      expect(events[0].id).toBe('evt-assigned');
      expect(prisma.event.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              expect.objectContaining({ organizerId: 'usr-staff' }),
              expect.objectContaining({
                staff: { some: { userId: 'usr-staff', isActive: true } },
              }),
            ]),
          }),
        }),
      );
    });

    it('hides an unapproved event from the public but shows it to its organizers and admins', async () => {
      prisma.event.findFirst.mockResolvedValue({
        ...dbEvent({ organizerId: 'usr-org' }),
        organizer: { id: 'usr-org', fullName: 'Campus Organizer', affiliation: null },
        organizers: [{ userId: 'usr-co' }],
        staff: [],
        tickets: [],
        checkpoints: [],
      });
      const as = (id: string, role = 'ORGANIZER') => ({ id, role }) as UserSummaryDto;

      await expect(service.findOne('evt-1')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.findOne('evt-1', as('usr-other'))).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.findOne('evt-1', as('usr-org'))).resolves.toBeTruthy();
      await expect(service.findOne('evt-1', as('usr-co'))).resolves.toBeTruthy();
      await expect(service.findOne('evt-1', as('usr-admin', 'ADMIN'))).resolves.toBeTruthy();
    });

    it('returns event details with schedule, speakers, and metadata in findOne', async () => {
      prisma.event.findFirst.mockResolvedValue({
        ...dbEvent({
          id: 'evt-devcon-manila-2026',
          slug: 'devcon-manila-2026',
          title: 'DevCon Manila 2026',
          description: 'Premier developer conference',
          capacity: 1240,
          approvalStatus: EventApprovalStatus.APPROVED,
        }),
        organizer: { id: 'usr-org', fullName: 'Campus Organizer', affiliation: 'Council' },
        staff: [],
        tickets: [{ id: 'tkt-1', userId: 'usr-attendee' }],
        checkpoints: [
          {
            id: 'chk-gate-1',
            name: 'Gate 1',
            location: 'Main Hall',
            type: 'MAIN_ENTRY',
            allowMultipleScans: false,
            requireMainEntry: false,
          },
          {
            id: 'chk-booth-1',
            name: 'AWS Booth',
            location: 'Booth A',
            type: 'BOOTH',
            allowMultipleScans: true,
            requireMainEntry: false,
            parentId: null,
          },
          {
            id: 'chk-sub-1',
            name: 'AWS Demo Pod',
            location: 'Booth A-1',
            type: 'BOOTH',
            allowMultipleScans: true,
            requireMainEntry: false,
            parentId: 'chk-booth-1',
          },
        ],
      });

      const res = await service.findOne('devcon-manila-2026');
      expect(res.slug).toBe('devcon-manila-2026');
      expect(res.durationLabel).toBe('3 Days');
      expect(res.checkpointMode).toBe('Multi-stop Checks');
      expect(res.spotsTotal).toBe(500);
      expect(res.checkpoints[1].parentId).toBeNull();
      expect(res.checkpoints[2].parentId).toBe('chk-booth-1');
      expect(res.schedule).toHaveLength(4);
      expect(res.schedule[0].title).toBe('Opening Plenary');
      expect(res.speakers).toHaveLength(3);
      expect(res.speakers[0].name).toBe('John Doe');
      expect(res.speakers[1].name).toBe('Jane Smith');
      expect(res.speakers[2].name).toBe('Alex Mercer');
    });

    it('creates an event with multiple co-organizers', async () => {
      const createdEvent = dbEvent({ id: 'evt-multi-org' });
      prisma.event.create.mockResolvedValue(createdEvent);
      prisma.user.findMany.mockResolvedValue([
        { id: 'usr-co-1', email: 'co1@example.com', fullName: 'Co One', affiliation: 'CS' },
      ]);
      prisma.event.findUnique.mockImplementation(({ where }) => {
        if (where?.slug) return Promise.resolve(null);
        return Promise.resolve({
          ...createdEvent,
          organizer: { id: 'usr-org', email: 'org@alica.ph', fullName: 'Campus Organizer', affiliation: 'USC' },
          organizers: [
            {
              id: 'eo-1',
              userId: 'usr-co-1',
              assignedAt: new Date(),
              user: { id: 'usr-co-1', email: 'co1@example.com', fullName: 'Co One', affiliation: 'CS' },
            },
          ],
        });
      });

      const res = await service.create(dynamicOrganizer, {
        name: 'Hackathon 2026',
        venue: 'Gym',
        starts_at: '2099-12-01T08:00:00Z',
        ends_at: '2099-12-01T17:00:00Z',
        capacity: 100,
        organizerEmails: ['co1@example.com'],
      });

      expect(prisma.eventOrganizer.createMany).toHaveBeenCalledWith({
        data: [{ eventId: 'evt-multi-org', userId: 'usr-co-1' }],
        skipDuplicates: true,
      });
      expect(res.organizers).toBeDefined();
      expect(res.organizers).toHaveLength(2);
      expect(res.organizers?.[0].isPrimary).toBe(true);
      expect(res.organizers?.[1].email).toBe('co1@example.com');
      expect(res.organizers?.[1].isPrimary).toBe(false);
    });

    it('allows a co-organizer to manage event in findManageableEvent and update organizers', async () => {
      prisma.event.findFirst.mockResolvedValue({
        ...dbEvent({ id: 'evt-co-managed', organizerId: 'usr-primary' }),
        organizers: [{ userId: 'usr-org', id: 'eo-co' }],
      });
      prisma.user.findMany.mockResolvedValue([
        { id: 'usr-co-2', email: 'co2@example.com' },
      ]);
      prisma.event.update.mockResolvedValue({
        ...dbEvent({ id: 'evt-co-managed', organizerId: 'usr-primary' }),
        title: 'Renamed Event',
        organizer: { id: 'usr-primary', email: 'primary@example.com', fullName: 'Primary Org', affiliation: null },
        organizers: [
          {
            id: 'eo-co-2',
            userId: 'usr-co-2',
            assignedAt: new Date(),
            user: { id: 'usr-co-2', email: 'co2@example.com', fullName: 'Co Two', affiliation: null },
          },
        ],
      });

      const updated = await service.update(dynamicOrganizer, 'evt-co-managed', {
        name: 'Renamed Event',
        organizerEmails: ['co2@example.com'],
      });

      expect(updated.name).toBe('Renamed Event');
      expect(prisma.eventOrganizer.deleteMany).toHaveBeenCalled();
      expect(prisma.eventOrganizer.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { eventId_userId: { eventId: 'evt-co-managed', userId: 'usr-co-2' } },
        }),
      );
    });

    it('gets, adds, and removes co-organizers', async () => {
      prisma.event.findFirst.mockResolvedValue(
        dbEvent({ id: 'evt-1', organizerId: 'usr-org' }),
      );
      prisma.user.findUnique
        .mockResolvedValueOnce({
          id: 'usr-org',
          email: 'org@alica.ph',
          fullName: 'Campus Organizer',
          affiliation: 'USC' },
        )
        .mockResolvedValueOnce({
          id: 'usr-new-co',
          email: 'newco@example.com',
          fullName: 'New Co',
          affiliation: 'CS',
        });
      prisma.eventOrganizer.findMany.mockResolvedValue([
        {
          id: 'eo-existing',
          userId: 'usr-existing-co',
          assignedAt: new Date(),
          user: {
            id: 'usr-existing-co',
            email: 'existing@example.com',
            fullName: 'Existing Co',
            affiliation: null,
          },
        },
      ]);

      const orgs = await service.getOrganizers(dynamicOrganizer, 'evt-1');
      expect(orgs).toHaveLength(2);
      expect(orgs[0].isPrimary).toBe(true);
      expect(orgs[1].email).toBe('existing@example.com');
      expect(orgs[1].isPrimary).toBe(false);

      prisma.eventOrganizer.upsert.mockResolvedValue({
        id: 'eo-added',
        userId: 'usr-new-co',
        assignedAt: new Date(),
        user: {
          id: 'usr-new-co',
          email: 'newco@example.com',
          fullName: 'New Co',
          affiliation: 'CS',
        },
      });

      const added = await service.addOrganizer(dynamicOrganizer, 'evt-1', 'newco@example.com');
      expect(added.email).toBe('newco@example.com');

      // Attempting to remove primary organizer throws BadRequestException
      await expect(
        service.removeOrganizer(dynamicOrganizer, 'evt-1', 'usr-org'),
      ).rejects.toThrow(BadRequestException);

      await service.removeOrganizer(dynamicOrganizer, 'evt-1', 'usr-new-co');
      expect(prisma.eventOrganizer.deleteMany).toHaveBeenCalledWith({
        where: { eventId: 'evt-1', userId: 'usr-new-co' },
      });
    });

    it('provisions a guest organizer account and dispatches setup email when email is not found during addOrganizer', async () => {
      prisma.event.findFirst.mockResolvedValue(
        dbEvent({ id: 'evt-1', title: 'Campus Hackathon', organizerId: 'usr-org' }),
      );
      prisma.user.findUnique.mockResolvedValueOnce(null);
      prisma.user.create.mockResolvedValueOnce({
        id: 'usr-guest-co',
        email: 'guestco@example.com',
        fullName: 'guestco',
        affiliation: null,
      });
      prisma.eventOrganizer.upsert.mockResolvedValueOnce({
        id: 'eo-guest',
        user: {
          id: 'usr-guest-co',
          email: 'guestco@example.com',
          fullName: 'guestco',
          affiliation: null,
        },
        createdAt: new Date(),
        assignedAt: new Date(),
      });

      const added = await service.addOrganizer(dynamicOrganizer, 'evt-1', 'guestco@example.com');
      expect(added.email).toBe('guestco@example.com');
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            email: 'guestco@example.com',
            role: 'ORGANIZER',
            mustChangePassword: true,
          }),
        }),
      );
      expect(invitationMailer.sendOrganizerInvitation).toHaveBeenCalledWith(
        expect.objectContaining({
          eventTitle: 'Campus Hackathon',
          email: 'guestco@example.com',
        }),
      );
    });

    it('creates an event with wizard entrances, booths, and staff assignments', async () => {
      const tomorrow = new Date(Date.now() + 86400000).toISOString();
      const nextDay = new Date(Date.now() + 172800000).toISOString();

      prisma.event.create.mockResolvedValue(
        dbEvent({ id: 'evt-wizard', title: 'Expo Wizard Event' }),
      );
      prisma.event.findUnique.mockImplementation(({ where }) => {
        if (where?.slug) return Promise.resolve(null);
        return Promise.resolve(dbEvent({ id: 'evt-wizard', title: 'Expo Wizard Event' }));
      });
      prisma.user.findUnique
        .mockResolvedValueOnce({
          id: 'usr-all-staff',
          email: 'allstaff@checkpoint.ph',
        })
        .mockResolvedValueOnce({
          id: 'usr-booth-staff',
          email: 'boothstaff@checkpoint.ph',
        });

      const result = await service.create(ORGANIZER, {
        name: 'Expo Wizard Event',
        venue: 'Grand Arena',
        starts_at: tomorrow,
        ends_at: nextDay,
        capacity: 500,
        category: 'Technology',
        tags: ['Innovation', 'Robotics'],
        entrances: [
          { name: 'Main Gate East', location: 'East Wing', allowMultipleScans: false },
        ],
        booths: [
          {
            name: 'AI Robotics Booth',
            location: 'Booth 101',
            allowMultipleScans: true,
            requireMainEntry: true,
          },
        ],
        staffAssignments: [
          { email: 'allstaff@checkpoint.ph', accessLevel: 'ALL_SCANNERS' },
          {
            email: 'boothstaff@checkpoint.ph',
            accessLevel: 'SPECIFIC_BOOTH',
            checkpointName: 'AI Robotics Booth',
          },
        ],
      });

      expect(result.name).toBe('Expo Wizard Event');
      expect(prisma.checkpoint.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: 'Main Gate East',
            type: 'MAIN_ENTRY',
          }),
        }),
      );
      expect(prisma.checkpoint.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: 'AI Robotics Booth',
            type: 'BOOTH',
          }),
        }),
      );
      expect(prisma.eventStaff.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { eventId_userId: { eventId: 'evt-wizard', userId: 'usr-all-staff' } },
        }),
      );
      expect(prisma.checkpointStaff.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            checkpointId_userId: {
              checkpointId: 'chk-ai-robotics-booth',
              userId: 'usr-booth-staff',
            },
          },
        }),
      );
    });

    it('manages staff access levels for specific booth vs all scanners', async () => {
      prisma.event.findFirst.mockResolvedValue(
        dbEvent({ id: 'evt-1', organizerId: 'usr-org' }),
      );
      prisma.eventStaff.findMany.mockResolvedValue([
        {
          id: 'es-1',
          assignedAt: new Date(),
          user: {
            id: 'usr-all',
            email: 'all@checkpoint.ph',
            fullName: 'General Staff',
            affiliation: 'Ops',
          },
        },
      ]);
      prisma.checkpointStaff.findMany.mockResolvedValue([
        {
          id: 'cs-1',
          assignedAt: new Date(),
          checkpoint: { id: 'chk-b1', name: 'Booth Alpha' },
          user: {
            id: 'usr-specific',
            email: 'specific@checkpoint.ph',
            fullName: 'Booth Operator',
            affiliation: 'Sponsor',
          },
        },
      ]);

      const staffList = await service.getStaff(ORGANIZER, 'evt-1');
      expect(staffList).toHaveLength(2);
      expect(staffList[0].accessLevel).toBe('ALL_SCANNERS');
      expect(staffList[1].accessLevel).toBe('SPECIFIC_BOOTH');
      expect(staffList[1].checkpointName).toBe('Booth Alpha');

      prisma.user.findUnique.mockResolvedValue({
        id: 'usr-specific-2',
        email: 'booth2@checkpoint.ph',
        fullName: 'Booth 2 Operator',
        affiliation: 'Exhibitor',
      });
      prisma.checkpoint.findFirst.mockResolvedValue({
        id: 'chk-b1',
        name: 'Booth Alpha',
        eventId: 'evt-1',
      });
      prisma.checkpointStaff.upsert.mockResolvedValue({
        id: 'cs-new',
        assignedAt: new Date(),
        user: {
          id: 'usr-specific-2',
          email: 'booth2@checkpoint.ph',
          fullName: 'Booth 2 Operator',
          affiliation: 'Exhibitor',
        },
      });

      const added = await service.addStaff(
        ORGANIZER,
        'evt-1',
        'booth2@checkpoint.ph',
        'SPECIFIC_BOOTH',
        'chk-b1',
      );
      expect(added.accessLevel).toBe('SPECIFIC_BOOTH');
      expect(added.checkpointName).toBe('Booth Alpha');

      await service.removeStaff(ORGANIZER, 'evt-1', 'usr-specific-2', 'chk-b1');
      expect(prisma.checkpointStaff.updateMany).toHaveBeenCalledWith({
        where: { checkpointId: 'chk-b1', userId: 'usr-specific-2' },
        data: { isActive: false },
      });
    });
  });

  describe('custom RSVP config', () => {
    it('syncs requireStudentId and persists rsvpConfig on create and update', async () => {
      const rsvpConfig = {
        builtInFields: {
          studentId: 'required' as const,
          contactNumber: 'optional' as const,
          affiliation: 'required' as const,
        },
        customFields: [
          {
            id: 'fld-diet',
            label: 'Dietary Preference',
            type: 'select' as const,
            required: true,
            options: ['None', 'Vegetarian', 'Halal'],
          },
        ],
      };

      prisma.event.create.mockImplementation(({ data }) =>
        Promise.resolve({
          ...dbEvent({
            requireStudentId: data.requireStudentId,
            rsvpConfig: data.rsvpConfig,
          }),
          organizer: ORGANIZER,
        }),
      );

      const created = await service.create(ORGANIZER, {
        name: 'Custom Form Summit',
        venue: 'Main Hall',
        starts_at: futureIso(10, 9),
        ends_at: futureIso(10, 17),
        capacity: 100,
        rsvp_config: rsvpConfig,
      });

      expect(created.require_student_id).toBe(true);
      expect(created.rsvp_config).toEqual(rsvpConfig);

      prisma.event.findFirst.mockResolvedValue({
        ...dbEvent({ rsvpConfig, requireStudentId: true }),
        staff: [],
        organizers: [],
      });
      prisma.ticket.count.mockResolvedValue(3);
      prisma.event.update.mockImplementation(({ data }) =>
        Promise.resolve({
          ...dbEvent({
            requireStudentId: data.requireStudentId,
            rsvpConfig: data.rsvpConfig,
          }),
          organizer: ORGANIZER,
          organizers: [],
        }),
      );

      const updated = await service.update(ORGANIZER, 'evt-1', {
        rsvp_config: {
          builtInFields: {
            studentId: 'hidden',
            contactNumber: 'required',
            affiliation: 'optional',
          },
          customFields: [],
        },
      });

      expect(updated.require_student_id).toBe(false);
      expect(updated.rsvp_config?.customFields).toHaveLength(1);
      expect(updated.rsvp_config?.customFields[0]).toMatchObject({
        id: 'fld-diet',
        archived: true,
        required: false,
      });
    });

    it('exposes registrant custom responses in findRegistrants', async () => {
      prisma.event.findFirst.mockResolvedValue({
        ...dbEvent(),
        staff: [],
        organizers: [],
      });
      prisma.ticket.findMany.mockResolvedValue([
        {
          id: 'tkt-1',
          eventId: 'evt-1',
          userId: null,
          firstName: 'Guest',
          lastName: 'User',
          email: 'guest@example.com',
          ticketCode: 'CHK-GUEST1',
          createdAt: new Date('2026-11-01T00:00:00Z'),
          status: TicketStatus.REGISTERED,
          studentId: null,
          contactNumber: '09171234567',
          affiliation: 'ACME Corp',
          rsvpResponses: {
            'fld-diet': {
              fieldId: 'fld-diet',
              label: 'Dietary Preference',
              type: 'select',
              value: 'Halal',
            },
          },
        },
      ]);

      const registrants = await service.findRegistrants(ORGANIZER, 'evt-1');
      expect(registrants[0].contact_number).toBe('09171234567');
      expect(registrants[0].affiliation).toBe('ACME Corp');
      expect(registrants[0].rsvp_responses?.['fld-diet']?.value).toBe('Halal');
    });
  });
});
