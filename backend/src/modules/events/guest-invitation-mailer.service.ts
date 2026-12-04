import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createTicketQrAttachment } from '../../common/ticket-qr.js';
import {
  getGuestInvitationEmailTemplate,
  getOrganizerInvitationEmailTemplate,
} from '../mail/mail-templates.js';
import { MailService } from '../mail/mail.service.js';

interface InvitationMessage {
  eventTitle: string;
  email: string;
  fullName: string;
  temporaryPassword?: string;
  ticketCode: string;
  qrPayload?: string | null;
}

@Injectable()
export class GuestInvitationMailer {
  private readonly logger = new Logger(GuestInvitationMailer.name);

  constructor(private readonly mailService: MailService) {}

  async assertConfigured(): Promise<void> {
    const { connected, message } = await this.mailService.verifyConnection();
    if (!connected) {
      this.logger.warn(`Invitation email verification failed: ${message}`);
      throw new ServiceUnavailableException(
        'Could not connect to the invitation email server. Check your SMTP settings and credentials.',
      );
    }
  }

  async sendInvitation(message: InvitationMessage): Promise<void> {
    const { cid: qrCodeCid, attachment } = await createTicketQrAttachment({
      ticketCode: message.ticketCode,
      qrPayload: message.qrPayload,
    });
    const { html, text } = getGuestInvitationEmailTemplate({
      eventTitle: message.eventTitle,
      email: message.email,
      fullName: message.fullName,
      temporaryPassword: message.temporaryPassword,
      ticketCode: message.ticketCode,
      qrCodeCid,
    });

    const result = await this.mailService.sendMail({
      to: message.email,
      subject: `Your invitation to ${message.eventTitle}`,
      text,
      html,
      attachments: [
        attachment,
        {
          filename: `ticket-${message.ticketCode}-qr.png`,
          content: attachment.content,
          contentType: 'image/png',
          contentDisposition: 'attachment',
        },
      ],
    });

    if (!result.success) {
      throw new Error(result.error || 'Failed to send invitation email');
    }
  }

  async sendOrganizerInvitation(message: {
    eventTitle: string;
    email: string;
    fullName?: string;
    temporaryPassword: string;
    invitedBy?: string;
  }): Promise<void> {
    try {
      const name = message.fullName || message.email.split('@')[0];
      const { html, text } = getOrganizerInvitationEmailTemplate({
        eventTitle: message.eventTitle,
        email: message.email,
        fullName: name,
        temporaryPassword: message.temporaryPassword,
        invitedBy: message.invitedBy,
      });

      const result = await this.mailService.sendMail({
        to: message.email,
        subject: `Co-Organizer Invitation: ${message.eventTitle}`,
        text,
        html,
      });

      if (!result.success) {
        this.logger.warn(
          `Organizer invitation email could not be delivered to ${message.email}: ${result.error ?? 'Unknown mail error'}`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Organizer invitation email could not be delivered to ${message.email}: ${
          error instanceof Error ? error.message : 'Unknown mail error'
        }`,
      );
    }
  }
}
