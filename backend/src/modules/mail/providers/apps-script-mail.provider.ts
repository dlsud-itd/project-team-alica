import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type {
  IMailProvider,
  SendMailAttachment,
  SendMailOptions,
  SendMailResult,
} from '../mail.interfaces.js';

interface AppsScriptAttachmentPayload {
  filename: string;
  contentType: string;
  base64: string;
  inlineKey?: string;
}

interface AppsScriptResponse {
  ok?: boolean;
  messageId?: string;
  error?: string;
}

export class AppsScriptMailProvider implements IMailProvider {
  private readonly logger = new Logger(AppsScriptMailProvider.name);
  private readonly webhookUrl: string;
  private readonly secret: string;
  private readonly senderName: string;
  private readonly timeoutMs: number;

  constructor(private readonly configService: ConfigService) {
    this.webhookUrl = (
      this.configService.get<string>('APPS_SCRIPT_MAIL_URL') || ''
    ).trim();
    this.secret = (
      this.configService.get<string>('APPS_SCRIPT_MAIL_SECRET') || ''
    ).trim();
    this.senderName = (
      this.configService.get<string>('MAIL_FROM_NAME') || 'Checkpoint'
    ).trim();
    this.timeoutMs =
      Number(this.configService.get<string>('APPS_SCRIPT_MAIL_TIMEOUT_MS')) ||
      15_000;

    this.logger.log(
      `Apps Script Mail Provider initialized (URL: ${this.webhookUrl ? 'Configured' : 'Missing'}, Secret: ${this.secret ? 'Configured' : 'Missing'})`,
    );
  }

  async send(options: SendMailOptions): Promise<SendMailResult> {
    if (!this.webhookUrl || !this.secret) {
      return {
        success: false,
        error:
          'APPS_SCRIPT_MAIL_URL and APPS_SCRIPT_MAIL_SECRET must be configured.',
      };
    }

    const { html, attachments } = this.preparePayload(options);

    try {
      const data = await this.postToAppsScript({
        action: 'send',
        secret: this.secret,
        senderName: this.senderName,
        to: options.to,
        cc: options.cc,
        bcc: options.bcc,
        replyTo: options.replyTo,
        subject: options.subject,
        text: options.text || '',
        html: html || '',
        attachments,
      });

      if (!data.ok) {
        const message = data.error || 'Apps Script rejected mail request';
        this.logger.error(`Failed to send email via Apps Script: ${message}`);
        return { success: false, error: message };
      }

      const recipientCount = Array.isArray(options.to) ? options.to.length : 1;
      const messageId = data.messageId || `gas-${Date.now()}`;
      this.logger.log(
        `Email sent via Apps Script to ${recipientCount} recipient(s). Message ID: ${messageId}`,
      );
      return { success: true, messageId };
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.logger.error(`Apps Script mail request failed: ${errorMessage}`);
      return { success: false, error: errorMessage };
    }
  }

  async verifyConnection(): Promise<boolean> {
    if (!this.webhookUrl || !this.secret) {
      this.logger.warn(
        'Apps Script mail credentials (APPS_SCRIPT_MAIL_URL / APPS_SCRIPT_MAIL_SECRET) are not configured.',
      );
      return false;
    }

    try {
      const data = await this.postToAppsScript({
        action: 'verify',
        secret: this.secret,
      });
      if (!data.ok) {
        this.logger.warn(
          `Apps Script mail verification failed: ${data.error ?? 'Unknown error'}`,
        );
        return false;
      }
      return true;
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.logger.error(`Apps Script mail verification failed: ${errorMessage}`);
      return false;
    }
  }

  private preparePayload(options: SendMailOptions): {
    html: string | undefined;
    attachments: AppsScriptAttachmentPayload[];
  } {
    let html = options.html;
    const attachments: AppsScriptAttachmentPayload[] = [];

    for (const item of options.attachments ?? []) {
      const encoded = this.encodeAttachment(item);
      if (!encoded) continue;

      if (item.cid && html) {
        // GmailApp inlineImages keys work reliably with alphanumeric/underscore keys
        const safeKey = item.cid.replace(/[^a-zA-Z0-9_]/g, '_');
        html = html.split(`cid:${item.cid}`).join(`cid:${safeKey}`);
        encoded.inlineKey = safeKey;
      }
      attachments.push(encoded);
    }

    return { html, attachments };
  }

  private encodeAttachment(
    attachment: SendMailAttachment,
  ): AppsScriptAttachmentPayload | null {
    if (attachment.content === undefined) return null;
    const buffer = Buffer.isBuffer(attachment.content)
      ? attachment.content
      : Buffer.from(attachment.content, 'utf8');

    return {
      filename: attachment.filename,
      contentType: attachment.contentType || 'application/octet-stream',
      base64: buffer.toString('base64'),
    };
  }

  private async postToAppsScript(
    payload: Record<string, unknown>,
  ): Promise<AppsScriptResponse> {
    const response = await fetch(this.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const rawBody = await response.text();
    if (!response.ok) {
      throw new Error(
        `Apps Script HTTP ${response.status}: ${rawBody.slice(0, 200)}`,
      );
    }

    try {
      return JSON.parse(rawBody) as AppsScriptResponse;
    } catch {
      throw new Error(
        `Unexpected non-JSON response from Apps Script: ${rawBody.slice(0, 200)}`,
      );
    }
  }
}
