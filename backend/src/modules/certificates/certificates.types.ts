export type CertificateFieldKey =
  | 'attendeeName'
  | 'eventName'
  | 'eventDate'
  | 'dateIssued'
  | 'certificateId'
  | 'signatoryName'
  | 'signatoryPosition';

export type CertificateFontFamily = 'sans' | 'serif' | 'mono';

export type CertificateTextAlign = 'left' | 'center' | 'right';

export interface CertificateFieldConfig {
  key: CertificateFieldKey;
  label: string;
  description: string;
  required: boolean;
  enabled: boolean;
  /** Left edge as percentage of canvas width (0-100). */
  x: number;
  /** Top edge as percentage of canvas height (0-100). */
  y: number;
  /** Bounding box width as percentage of canvas width (5-100). */
  width: number;
  fontFamily: CertificateFontFamily;
  /** Font size in reference points on a 1000-unit wide canvas. */
  fontSize: number;
  /** Hex color (#RRGGBB). */
  color: string;
  bold: boolean;
  align: CertificateTextAlign;
}

export interface CertificateSignaturePlacement {
  enabled: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CertificateQrPlacement {
  enabled: boolean;
  x: number;
  y: number;
  /** Width (and square size) as percentage of canvas width. */
  size: number;
}

export interface CertificateTemplateConfig {
  fields: CertificateFieldConfig[];
  signature: CertificateSignaturePlacement;
  qrCode: CertificateQrPlacement;
}

export const ALLOWED_CERTIFICATE_BACKGROUND_MIMES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
] as const;

export const ALLOWED_SIGNATURE_MIMES = ['image/png', 'image/jpeg'] as const;

export const MAX_BACKGROUND_BYTES = 8 * 1024 * 1024; // 8MB
export const MAX_SIGNATURE_BYTES = 4 * 1024 * 1024; // 4MB

export function createDefaultCertificateConfig(): CertificateTemplateConfig {
  return {
    fields: [
      {
        key: 'attendeeName',
        label: 'Attendee Full Name',
        description:
          "This field will automatically display the attendee's registered full name on their certificate.",
        required: true,
        enabled: true,
        x: 15,
        y: 42,
        width: 70,
        fontFamily: 'serif',
        fontSize: 42,
        color: '#1a1a1a',
        bold: true,
        align: 'center',
      },
      {
        key: 'eventName',
        label: 'Event Name',
        description: 'This field will automatically display the event name.',
        required: false,
        enabled: false,
        x: 15,
        y: 55,
        width: 70,
        fontFamily: 'sans',
        fontSize: 20,
        color: '#1f2937',
        bold: true,
        align: 'center',
      },
      {
        key: 'eventDate',
        label: 'Event Date',
        description: 'This field will automatically display the event date.',
        required: false,
        enabled: false,
        x: 20,
        y: 62,
        width: 60,
        fontFamily: 'sans',
        fontSize: 15,
        color: '#4b5563',
        bold: false,
        align: 'center',
      },
      {
        key: 'dateIssued',
        label: 'Date Issued',
        description:
          'This field will automatically display the date the certificate is issued.',
        required: false,
        enabled: false,
        x: 10,
        y: 83,
        width: 28,
        fontFamily: 'sans',
        fontSize: 13,
        color: '#4b5563',
        bold: false,
        align: 'left',
      },
      {
        key: 'certificateId',
        label: 'Certificate ID',
        description:
          'Displays the unique certificate verification ID assigned to each attendee.',
        required: false,
        enabled: false,
        x: 10,
        y: 88,
        width: 30,
        fontFamily: 'mono',
        fontSize: 12,
        color: '#6b7280',
        bold: false,
        align: 'left',
      },
      {
        key: 'signatoryName',
        label: 'Signatory Name',
        description:
          'Displays the authorized signatory name configured in Step 2.',
        required: false,
        enabled: false,
        x: 56,
        y: 78,
        width: 32,
        fontFamily: 'sans',
        fontSize: 16,
        color: '#1a1a1a',
        bold: true,
        align: 'center',
      },
      {
        key: 'signatoryPosition',
        label: 'Signatory Position',
        description:
          'Displays the authorized signatory designation configured in Step 2.',
        required: false,
        enabled: false,
        x: 56,
        y: 83,
        width: 32,
        fontFamily: 'sans',
        fontSize: 13,
        color: '#4b5563',
        bold: false,
        align: 'center',
      },
    ],
    signature: {
      enabled: false,
      x: 62,
      y: 66,
      width: 20,
      height: 11,
    },
    qrCode: {
      enabled: false,
      x: 84,
      y: 78,
      size: 10,
    },
  };
}

function clamp(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function sanitizeHexColor(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim().toLowerCase();
  }
  return fallback;
}

function sanitizeFontFamily(
  val: unknown,
  fallback: CertificateFontFamily,
): CertificateFontFamily {
  if (val === 'sans' || val === 'serif' || val === 'mono') return val;
  return fallback;
}

function sanitizeAlign(
  val: unknown,
  fallback: CertificateTextAlign,
): CertificateTextAlign {
  if (val === 'left' || val === 'center' || val === 'right') return val;
  return fallback;
}

/**
 * Merges a partial or client-supplied config with the canonical defaults,
 * clamping all bounds and enforcing field invariants.
 */
export function normalizeCertificateConfig(
  raw: unknown,
): CertificateTemplateConfig {
  const defaults = createDefaultCertificateConfig();
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const rawFields = Array.isArray(obj.fields) ? obj.fields : [];
  const rawByKey = new Map<string, Record<string, unknown>>();
  for (const item of rawFields) {
    if (item && typeof item === 'object' && typeof (item as any).key === 'string') {
      rawByKey.set((item as any).key, item as Record<string, unknown>);
    }
  }

  const fields: CertificateFieldConfig[] = defaults.fields.map((def) => {
    const incoming = rawByKey.get(def.key);
    if (!incoming) return def;
    return {
      key: def.key,
      label: def.label,
      description: def.description,
      required: def.required,
      enabled:
        typeof incoming.enabled === 'boolean' ? incoming.enabled : def.enabled,
      x: clamp(incoming.x, 0, 95, def.x),
      y: clamp(incoming.y, 0, 95, def.y),
      width: clamp(incoming.width, 8, 100, def.width),
      fontFamily: sanitizeFontFamily(incoming.fontFamily, def.fontFamily),
      fontSize: clamp(incoming.fontSize, 8, 120, def.fontSize),
      color: sanitizeHexColor(incoming.color, def.color),
      bold: typeof incoming.bold === 'boolean' ? incoming.bold : def.bold,
      align: sanitizeAlign(incoming.align, def.align),
    };
  });

  const rawSig =
    obj.signature && typeof obj.signature === 'object'
      ? (obj.signature as Record<string, unknown>)
      : {};
  const signature: CertificateSignaturePlacement = {
    enabled:
      typeof rawSig.enabled === 'boolean'
        ? rawSig.enabled
        : defaults.signature.enabled,
    x: clamp(rawSig.x, 0, 95, defaults.signature.x),
    y: clamp(rawSig.y, 0, 95, defaults.signature.y),
    width: clamp(rawSig.width, 5, 60, defaults.signature.width),
    height: clamp(rawSig.height, 3, 45, defaults.signature.height),
  };

  const rawQr =
    obj.qrCode && typeof obj.qrCode === 'object'
      ? (obj.qrCode as Record<string, unknown>)
      : {};
  const qrCode: CertificateQrPlacement = {
    enabled:
      typeof rawQr.enabled === 'boolean'
        ? rawQr.enabled
        : defaults.qrCode.enabled,
    x: clamp(rawQr.x, 0, 95, defaults.qrCode.x),
    y: clamp(rawQr.y, 0, 95, defaults.qrCode.y),
    size: clamp(rawQr.size, 4, 35, defaults.qrCode.size),
  };

  return { fields, signature, qrCode };
}

export function formatEventDateRange(startDate: Date, endDate: Date): string {
  const sameDay =
    startDate.getUTCFullYear() === endDate.getUTCFullYear() &&
    startDate.getUTCMonth() === endDate.getUTCMonth() &&
    startDate.getUTCDate() === endDate.getUTCDate();

  const fmt = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  if (sameDay) {
    return fmt.format(startDate);
  }
  return `${fmt.format(startDate)} – ${fmt.format(endDate)}`;
}

export function formatIssuedDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}
