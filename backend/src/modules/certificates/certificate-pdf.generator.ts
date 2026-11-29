import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from 'pdf-lib';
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
  config: CertificateTemplateConfig;
  values: Record<CertificateFieldKey, string>;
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
 * on special Unicode punctuation or diacritics.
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

function splitLongWord(
  word: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const parts: string[] = [];
  let chunk = '';
  for (const ch of word) {
    const candidate = chunk + ch;
    if (chunk && font.widthOfTextAtSize(candidate, fontSize) > maxWidth) {
      parts.push(chunk);
      chunk = ch;
    } else {
      chunk = candidate;
    }
  }
  if (chunk) parts.push(chunk);
  return parts;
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
  let current = '';

  for (const word of words) {
    if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
      if (current) {
        lines.push(current);
        current = '';
      }
      const chunks = splitLongWord(word, font, fontSize, maxWidth);
      lines.push(...chunks.slice(0, -1));
      current = chunks[chunks.length - 1] ?? '';
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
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

  for (const field of input.config.fields) {
    if (!field.enabled) continue;
    const rawValue = input.values[field.key]?.trim();
    if (!rawValue) continue;

    drawDynamicField(page, field, rawValue, fonts, pageWidth, pageHeight);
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
  const maxBoxWidth = Math.max(24, pageWidth - boxX - 8);
  const boxW = Math.min(
    maxBoxWidth,
    Math.max(24, (field.width / 100) * pageWidth),
  );
  let fontSize = Math.max(6, (field.fontSize / 1000) * pageWidth);
  const boxTopFromTop = (field.y / 100) * pageHeight;
  const color = hexToRgb(field.color);

  // Gracefully auto-fit long attendee names on a single line down to 65% of configured size
  // before falling back to clean multi-line wrapping so names never overflow or clip.
  const singleLineWidth = font.widthOfTextAtSize(safeText, fontSize);
  if (field.key === 'attendeeName' && singleLineWidth > boxW) {
    const fitted = (boxW / singleLineWidth) * fontSize;
    const minFitted = Math.max(8, fontSize * 0.65);
    if (fitted >= minFitted) {
      fontSize = fitted;
    } else {
      fontSize = minFitted;
    }
  }

  const lineHeight = fontSize * 1.2;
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
    const baselineY =
      pageHeight - boxTopFromTop - fontSize * 0.92 - i * lineHeight;
    if (baselineY < 6) break;
    page.drawText(line, {
      x: Math.max(4, drawX),
      y: baselineY,
      size: fontSize,
      font,
      color,
    });
  }
}
