import { describe, expect, it } from 'vitest';
import {
  TICKET_QR_OPTIONS,
  createTicketQrAttachment,
  renderTicketQrPng,
  ticketQrCid,
  ticketQrPayload,
} from './ticket-qr.js';

describe('ticket-qr', () => {
  it('prefers non-blank qrPayload over ticketCode and falls back to ticketCode', () => {
    expect(
      ticketQrPayload({ ticketCode: 'CHK-100', qrPayload: 'CUSTOM-PAYLOAD' }),
    ).toBe('CUSTOM-PAYLOAD');
    expect(ticketQrPayload({ ticketCode: 'CHK-100', qrPayload: '   ' })).toBe(
      'CHK-100',
    );
    expect(ticketQrPayload({ ticketCode: 'CHK-100', qrPayload: null })).toBe(
      'CHK-100',
    );
  });

  it('uses the shared Checkpoint QR options and builds an inline PNG attachment', async () => {
    expect(TICKET_QR_OPTIONS).toEqual({
      type: 'png',
      errorCorrectionLevel: 'M',
      width: 320,
      margin: 2,
      color: { dark: '#0d5c46', light: '#ffffff' },
    });

    const png = await renderTicketQrPng({ ticketCode: 'CHK-2026-1234A' });
    expect(Buffer.isBuffer(png)).toBe(true);
    // PNG magic bytes: 89 50 4E 47
    expect(png.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    const { cid, attachment } = await createTicketQrAttachment({
      ticketCode: 'CHK-2026-1234A',
      qrPayload: 'CHK-2026-1234A',
    });
    expect(cid).toBe(ticketQrCid('CHK-2026-1234A'));
    expect(attachment).toEqual(
      expect.objectContaining({
        filename: 'ticket-CHK-2026-1234A.png',
        contentType: 'image/png',
        cid,
        contentDisposition: 'inline',
      }),
    );
  });
});
