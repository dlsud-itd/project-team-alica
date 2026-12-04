import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppsScriptMailProvider } from './apps-script-mail.provider.js';

function createConfigService(values: Record<string, string | undefined>): ConfigService {
  return {
    get: <T = string>(key: string): T | undefined => values[key] as T | undefined,
  } as unknown as ConfigService;
}

describe('AppsScriptMailProvider', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('sends email with sanitized inline QR CID keys over HTTPS POST', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      text: vi.fn().mockResolvedValue(JSON.stringify({ ok: true, messageId: 'gas-123' })),
    });

    const provider = new AppsScriptMailProvider(
      createConfigService({
        APPS_SCRIPT_MAIL_URL: 'https://script.google.com/macros/s/abc/exec',
        APPS_SCRIPT_MAIL_SECRET: 'super-secret',
        MAIL_FROM_NAME: 'Checkpoint',
      }),
    );

    const res = await provider.send({
      to: 'attendee@example.com',
      subject: 'Registration Confirmed',
      text: 'Ticket CHK-123',
      html: '<img src="cid:ticket-qr-CHK-123@checkpoint">',
      attachments: [
        {
          filename: 'ticket-CHK-123.png',
          content: Buffer.from('png-bytes'),
          contentType: 'image/png',
          cid: 'ticket-qr-CHK-123@checkpoint',
          contentDisposition: 'inline',
        },
      ],
    });

    expect(res).toEqual({ success: true, messageId: 'gas-123' });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://script.google.com/macros/s/abc/exec');
    expect(init.method).toBe('POST');

    const body = JSON.parse(String(init.body));
    expect(body.action).toBe('send');
    expect(body.secret).toBe('super-secret');
    expect(body.senderName).toBe('Checkpoint');
    expect(body.html).toBe('<img src="cid:ticket_qr_CHK_123_checkpoint">');
    expect(body.attachments).toEqual([
      {
        filename: 'ticket-CHK-123.png',
        contentType: 'image/png',
        base64: Buffer.from('png-bytes').toString('base64'),
        inlineKey: 'ticket_qr_CHK_123_checkpoint',
      },
    ]);
  });

  it('returns failure when Apps Script returns an error payload', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      text: vi.fn().mockResolvedValue(JSON.stringify({ ok: false, error: 'Unauthorized' })),
    });

    const provider = new AppsScriptMailProvider(
      createConfigService({
        APPS_SCRIPT_MAIL_URL: 'https://script.google.com/macros/s/abc/exec',
        APPS_SCRIPT_MAIL_SECRET: 'wrong-secret',
      }),
    );

    const res = await provider.send({
      to: 'attendee@example.com',
      subject: 'Hello',
      text: 'Hi',
    });

    expect(res).toEqual({ success: false, error: 'Unauthorized' });
  });

  it('verifies configuration against the Apps Script endpoint', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      text: vi.fn().mockResolvedValue(JSON.stringify({ ok: true, remainingDailyQuota: 99 })),
    });

    const provider = new AppsScriptMailProvider(
      createConfigService({
        APPS_SCRIPT_MAIL_URL: 'https://script.google.com/macros/s/abc/exec',
        APPS_SCRIPT_MAIL_SECRET: 'super-secret',
      }),
    );

    await expect(provider.verifyConnection()).resolves.toBe(true);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      action: 'verify',
      secret: 'super-secret',
    });
  });

  it('fails verification when URL or secret is missing', async () => {
    const provider = new AppsScriptMailProvider(createConfigService({}));
    await expect(provider.verifyConnection()).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
