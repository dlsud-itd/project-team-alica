import { Inject, Injectable, Logger } from '@nestjs/common';
import { createTicketQrAttachment } from '../../common/ticket-qr.js';
import { MAIL_PROVIDER } from './mail.constants.js';
import type {
  IMailProvider,
  SendMailOptions,
  SendMailResult,
  TicketConfirmationDetails,
} from './mail.interfaces.js';
import {
  getPasswordResetEmailTemplate,
  getWelcomeEmailTemplate,
  getTicketConfirmationEmailTemplate,
  getTestEmailTemplate,
} from './mail-templates.js';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    @Inject(MAIL_PROVIDER)
    private readonly provider: IMailProvider,
  ) {}

  /**
   * Generic low-level method to send an email using the active provider.
   */
  async sendMail(options: SendMailOptions): Promise<SendMailResult> {
    return this.provider.send(options);
  }

  /**
   * Sends a welcome email upon user registration.
   */
  async sendWelcomeEmail(to: string, fullName: string): Promise<SendMailResult> {
    const { html, text } = getWelcomeEmailTemplate(fullName);
    return this.sendMail({
      to,
      subject: 'Welcome to Checkpoint',
      html,
      text,
    });
  }

  /**
   * Sends an event ticket confirmation email with ticket details, code, and inline QR pass.
   */
  async sendTicketConfirmation(
    to: string,
    details: TicketConfirmationDetails,
  ): Promise<SendMailResult> {
    const { cid, attachment } = await createTicketQrAttachment({
      ticketCode: details.ticketCode,
      qrPayload: details.qrPayload,
    });
    const { html, text } = getTicketConfirmationEmailTemplate(details, cid);
    return this.sendMail({
      to,
      subject: `Registration Confirmed: ${details.eventTitle}`,
      html,
      text,
      attachments: [attachment],
    });
  }

  /**
   * Sends a password reset verification code email.
   */
  async sendPasswordResetCode(
    to: string,
    fullName: string,
    code: string,
  ): Promise<SendMailResult> {
    const { html, text } = getPasswordResetEmailTemplate(fullName, code);
    return this.sendMail({
      to,
      subject: 'Your Checkpoint Password Reset Code',
      html,
      text,
    });
  }

  /**
   * Sends a test email to verify SMTP credentials and connectivity.
   */
  async sendTestEmail(to: string): Promise<SendMailResult> {
    const now = new Date().toISOString();
    const { html, text } = getTestEmailTemplate(to, now);
    return this.sendMail({
      to,
      subject: 'Checkpoint SMTP Test Email',
      html,
      text,
    });
  }

  /**
   * Verifies that the mail provider is connected and authenticating properly.
   */
  async verifyConnection(): Promise<{ connected: boolean; message: string }> {
    if (typeof this.provider.verifyConnection === 'function') {
      const ok = await this.provider.verifyConnection();
      return {
        connected: ok,
        message: ok
          ? 'Mail provider connection verified successfully.'
          : 'Mail provider connection verification failed. Check credentials and network.',
      };
    }
    return {
      connected: true,
      message: 'Active mail provider does not require explicit connection verification.',
    };
  }
}
