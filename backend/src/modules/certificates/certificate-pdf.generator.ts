import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from 'pdf-lib';
import QRCode from 'qrcode';
import type {
  CertificateFieldConfig,
  CertificateFieldKey,
  CertificateFontFamily,
  CertificateTemplateConfig,
} from './certificates.types.js';

export interface GenerateCertificatePdfInput {
  backgroundBytes: Uint8Array;
  backgroundMimeType: string;
  backgroundWidth?: number | null;
  backgroundHeight?: number | null;
  signatureBytes?: Uint8Array | null;
  signatureMimeType?: string | null;
  config: CertificateTemplateConfig;
  values: Record<CertificateFieldKey, string>;
  verificationUrl?: string;
}

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(
    Number.isFinite(r) ? r : 0.1,
    Number.isFinite(g) ? g : 0.1,
    Number.isFinite(b) ? b : 0.1,
  );
}

/**
 * Standard PDF Type1 fonts only support WinAnsi encoding.
 * Replace characters that WinAnsi cannot encode so certificate generation never fails
 * on special Unicode punctuation or unsupported glyphs.
 */
function toWinAnsiSafeText(input: string, font: PDFFont): string {
  const normalized = input.normalize('NFC');
  let safe = '';
  for (const ch of normalized) {
    try {
      font.encodeText(ch);
      safe += ch;
    } catch {
      const stripped = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
      if (stripped) {
        try {
          font.encodeText(stripped);
          safe += stripped;
          continue;
        } catch {
          // fallback below
        }
      }
      safe += ' ';
    }
  }
  return safe.trim();
}

function wrapTextToWidth(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function selectFont(
  fonts: Record<`${CertificateFontFamily}-${'normal' | 'bold'}`, PDFFont>,
  family: CertificateFontFamily,
  bold: boolean,
): PDFFont {
  const key = `${family}-${bold ? 'bold' : 'normal'}` as const;
  return fonts[key];
}

export async function generateCertificatePdf(
  input: GenerateCertificatePdfInput,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();

  let page;
  if (input.backgroundMimeType === 'application/pdf') {
    const templatePdf = await PDFDocument.load(input.backgroundBytes);
    if (templatePdf.getPageCount() < 1) {
      throw new Error('Uploaded PDF template has no pages.');
    }
    const [copiedPage] = await pdfDoc.copyPages(templatePdf, [0]);
    page = pdfDoc.addPage(copiedPage);
  } else {
    const bgImage: PDFImage =
      input.backgroundMimeType === 'image/png'
        ? await pdfDoc.embedPng(input.backgroundBytes)
        : await pdfDoc.embedJpg(input.backgroundBytes);

    const rawW = input.backgroundWidth || bgImage.width || 1122;
    const rawH = input.backgroundHeight || bgImage.height || 794;
    const maxDim = 842; // Standard A4 long edge in PDF points
    const scale = maxDim / Math.max(rawW, rawH);
    const pageW = Math.round(rawW * scale * 100) / 100;
    const pageH = Math.round(rawH * scale * 100) / 100;

    page = pdfDoc.addPage([pageW, pageH]);
    page.drawImage(bgImage, {
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
    });
  }

  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();

  const fonts = {
    'sans-normal': await pdfDoc.embedFont(StandardFonts.Helvetica),
    'sans-bold': await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    'serif-normal': await pdfDoc.embedFont(StandardFonts.TimesRoman),
    'serif-bold': await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
    'mono-normal': await pdfDoc.embedFont(StandardFonts.Courier),
    'mono-bold': await pdfDoc.embedFont(StandardFonts.CourierBold),
  };

  // Draw enabled dynamic text fields
  for (const field of input.config.fields) {
    if (!field.enabled) continue;
    const rawValue = input.values[field.key]?.trim();
    if (!rawValue) continue;

    drawDynamicField(page, field, rawValue, fonts, pageWidth, pageHeight);
  }

  // Draw uploaded signature if enabled
  if (
    input.config.signature.enabled &&
    input.signatureBytes &&
    input.signatureBytes.length > 0 &&
    input.signatureMimeType
  ) {
    const sigImg =
      input.signatureMimeType === 'image/png'
        ? await pdfDoc.embedPng(input.signatureBytes)
        : await pdfDoc.embedJpg(input.signatureBytes);

    const boxX = (input.config.signature.x / 100) * pageWidth;
    const boxW = (input.config.signature.width / 100) * pageWidth;
    const boxH = (input.config.signature.height / 100) * pageHeight;
    const boxTopFromTop = (input.config.signature.y / 100) * pageHeight;
    const boxBottomFromBottom = pageHeight - boxTopFromTop - boxH;

    // Contain-fit preserving aspect ratio
    const imgRatio = sigImg.width / Math.max(1, sigImg.height);
    const boxRatio = boxW / Math.max(1, boxH);
    let drawW = boxW;
    let drawH = boxH;
    if (imgRatio > boxRatio) {
      drawH = boxW / imgRatio;
    } else {
      drawW = boxH * imgRatio;
    }
    const drawX = boxX + (boxW - drawW) / 2;
    const drawY = boxBottomFromBottom + (boxH - drawH) / 2;

    page.drawImage(sigImg, {
      x: drawX,
      y: drawY,
      width: drawW,
      height: drawH,
    });
  }

  // Draw verification QR code if enabled
  if (input.config.qrCode.enabled && input.verificationUrl) {
    const qrBuffer = await QRCode.toBuffer(input.verificationUrl, {
      type: 'png',
      width: 320,
      margin: 1,
      errorCorrectionLevel: 'M',
    });
    const qrImg = await pdfDoc.embedPng(qrBuffer);
    const qrSize = (input.config.qrCode.size / 100) * pageWidth;
    const qrX = (input.config.qrCode.x / 100) * pageWidth;
    const qrTopFromTop = (input.config.qrCode.y / 100) * pageHeight;
    const qrY = pageHeight - qrTopFromTop - qrSize;

    page.drawImage(qrImg, {
      x: qrX,
      y: qrY,
      width: qrSize,
      height: qrSize,
    });
  }

  return pdfDoc.save();
}

function drawDynamicField(
  page: ReturnType<PDFDocument['addPage']>,
  field: CertificateFieldConfig,
  rawValue: string,
  fonts: Record<`${CertificateFontFamily}-${'normal' | 'bold'}`, PDFFont>,
  pageWidth: number,
  pageHeight: number,
): void {
  const font = selectFont(fonts, field.fontFamily, field.bold);
  const safeText = toWinAnsiSafeText(rawValue, font);
  if (!safeText) return;

  const boxX = (field.x / 100) * pageWidth;
  const boxW = Math.max(20, (field.width / 100) * pageWidth);
  const fontSize = Math.max(6, (field.fontSize / 1000) * pageWidth);
  const boxTopFromTop = (field.y / 100) * pageHeight;
  const lineHeight = fontSize * 1.2;
  const color = hexToRgb(field.color);

  const lines = wrapTextToWidth(safeText, font, fontSize, boxW);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineWidth = font.widthOfTextAtSize(line, fontSize);
    let drawX = boxX;
    if (field.align === 'center') {
      drawX = boxX + (boxW - lineWidth) / 2;
    } else if (field.align === 'right') {
      drawX = boxX + boxW - lineWidth;
    }
    const baselineY = pageHeight - boxTopFromTop - fontSize * 0.92 - i * lineHeight;
    page.drawText(line, {
      x: drawX,
      y: baselineY,
      size: fontSize,
      font,
      color,
    });
  }
}
