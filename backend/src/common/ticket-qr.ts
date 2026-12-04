import * as QRCode from 'qrcode';
import type { SendMailAttachment } from '../modules/mail/mail.interfaces.js';

export interface TicketQrSource {
  ticketCode: string;
  qrPayload?: string | null;
}

/**
 * Matches frontend/src/app/core/tickets/ticket-qr.service.ts so every ticket QR
 * across the web portal and outbound emails encodes the same value and styling.
 */
export const TICKET_QR_OPTIONS: QRCode.QRCodeToBufferOptions = {
  type: 'png',
  errorCorrectionLevel: 'M',
  width: 320,
  margin: 2,
  color: { dark: '#0d5c46', light: '#ffffff' },
};

/** Returns the exact string encoded in a ticket's QR: `qrPayload` if non-blank, else `ticketCode`. */
export function ticketQrPayload(ticket: TicketQrSource): string {
  return ticket.qrPayload?.trim() || ticket.ticketCode;
}

/** Deterministic Content-ID used to embed a ticket's QR PNG inline in HTML emails. */
export function ticketQrCid(ticketCode: string): string {
  return `ticket-qr-${ticketCode}@checkpoint`;
}

/** Renders a ticket's QR pass as a PNG Buffer using the shared app QR options. */
export async function renderTicketQrPng(ticket: TicketQrSource): Promise<Buffer> {
  return QRCode.toBuffer(ticketQrPayload(ticket), TICKET_QR_OPTIONS);
}

/** Builds an inline PNG attachment and CID for embedding a ticket QR inside an email. */
export async function createTicketQrAttachment(
  ticket: TicketQrSource,
): Promise<{ cid: string; attachment: SendMailAttachment }> {
  const cid = ticketQrCid(ticket.ticketCode);
  const content = await renderTicketQrPng(ticket);
  return {
    cid,
    attachment: {
      filename: `ticket-${ticket.ticketCode}.png`,
      content,
      contentType: 'image/png',
      cid,
      contentDisposition: 'inline',
    },
  };
}
