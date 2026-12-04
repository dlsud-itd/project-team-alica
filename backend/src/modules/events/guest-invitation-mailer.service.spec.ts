import { ServiceUnavailableException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { toBuffer } = vi.hoisted(() => ({
  toBuffer: vi.fn().mockResolvedValue(Buffer.from('test-png')),
}));

vi.mock('qrcode', () => ({
  toBuffer,
}));

import { TICKET_QR_OPTIONS } from '../../common/ticket-qr.js';
import type { MailService } from '../mail/mail.service.js';
import { GuestInvitationMailer } from './guest-invitation-mailer.service.js';

describe('GuestInvitationMailer', () => {
  let mailService: {
    verifyConnection: ReturnType<typeof vi.fn>;
    sendMail: ReturnType<typeof vi.fn>;
  };
  let mailer: GuestInvitationMailer;

  beforeEach(() => {
    mailService = {
      verifyConnection: vi.fn().mockResolvedValue({
        connected: true,
        message: 'Mail provider connection verified successfully.',
      }),
      sendMail: vi.fn().mockResolvedValue({
        success: true,
        messageId: 'message-1',
      }),
    };
    mailer = new GuestInvitationMailer(mailService as unknown as MailService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('verifies mail configuration before allowing imports', async () => {
    await mailer.assertConfigured();
    expect(mailService.verifyConnection).toHaveBeenCalledOnce();
  });

  it('rejects imports before writes when mail verification fails', async () => {
    mailService.verifyConnection.mockResolvedValueOnce({
      connected: false,
      message: 'Connection failed',
    });

    await expect(mailer.assertConfigured()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('sends an invitation using MailService and the shared QR code format', async () => {
    await mailer.sendInvitation({
      eventTitle: 'Campus Summit',
      email: 'guest@example.org',
      fullName: 'Alex Guest',
      temporaryPassword: 'a1B2c3D4e5',
      ticketCode: 'CHK-TEST',
      qrPayload: 'CHK-PAYLOAD',
    });

    expect(toBuffer).toHaveBeenCalledWith('CHK-PAYLOAD', TICKET_QR_OPTIONS);
    expect(mailService.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'guest@example.org',
        subject: 'Your invitation to Campus Summit',
        text: expect.stringContaining('Event ticket: CHK-TEST'),
        html: expect.stringContaining('cid:ticket-qr-CHK-TEST@checkpoint'),
        attachments: [
          expect.objectContaining({
            filename: 'ticket-CHK-TEST.png',
            content: Buffer.from('test-png'),
            contentType: 'image/png',
            cid: 'ticket-qr-CHK-TEST@checkpoint',
            contentDisposition: 'inline',
          }),
          expect.objectContaining({
            filename: 'ticket-CHK-TEST-qr.png',
            content: Buffer.from('test-png'),
            contentType: 'image/png',
            contentDisposition: 'attachment',
          }),
        ],
      }),
    );
  });

  it('throws when invitation mail delivery fails', async () => {
    mailService.sendMail.mockResolvedValueOnce({
      success: false,
      error: 'SMTP rejected message',
    });

    await expect(
      mailer.sendInvitation({
        eventTitle: 'Campus Summit',
        email: 'guest@example.org',
        fullName: 'Alex Guest',
        temporaryPassword: 'a1B2c3D4e5',
        ticketCode: 'CHK-TEST',
      }),
    ).rejects.toThrow('SMTP rejected message');
  });

  it('logs a warning without throwing when organizer invitation delivery fails', async () => {
    mailService.sendMail.mockResolvedValueOnce({
      success: false,
      error: 'SMTP down',
    });

    await expect(
      mailer.sendOrganizerInvitation({
        eventTitle: 'Campus Summit',
        email: 'coorg@example.org',
        fullName: 'Co Org',
        temporaryPassword: 'TempPass123',
        invitedBy: 'Lead Org',
      }),
    ).resolves.toBeUndefined();

    expect(mailService.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'coorg@example.org',
        subject: 'Co-Organizer Invitation: Campus Summit',
      }),
    );
  });
});
