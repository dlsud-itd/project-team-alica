export type CertificateFieldKey = 'attendeeName' | 'certificateId';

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
  /** Bounding box width as percentage of canvas width (8-100). */
  width: number;
  fontFamily: CertificateFontFamily;
  /** Font size in reference points on a 1000-unit wide canvas. */
  fontSize: number;
  /** Hex color (#RRGGBB). */
  color: string;
  bold: boolean;
  align: CertificateTextAlign;
}

export interface CertificateTemplateConfig {
  fields: CertificateFieldConfig[];
}

export const ALLOWED_CERTIFICATE_BACKGROUND_MIMES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
] as const;

export const MAX_BACKGROUND_BYTES = 8 * 1024 * 1024; // 8MB

export function createDefaultCertificateConfig(): CertificateTemplateConfig {
  return {
    fields: [
      {
        key: 'attendeeName',
        label: 'Attendee Full Name',
        description:
          "Automatically displays the attendee's registered full name from their Checkpoint account.",
        required: true,
        enabled: true,
        x: 15,
        y: 44,
        width: 70,
        fontFamily: 'serif',
        fontSize: 42,
        color: '#1a1a1a',
        bold: true,
        align: 'center',
      },
      {
        key: 'certificateId',
        label: 'Certificate ID',
        description:
          'Automatically generates and displays a unique, persistent certificate verification ID.',
        required: false,
        enabled: true,
        x: 10,
        y: 88,
        width: 30,
        fontFamily: 'mono',
        fontSize: 13,
        color: '#4b5563',
        bold: false,
        align: 'left',
      },
    ],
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
 * Normalizes a certificate configuration so ONLY Attendee Full Name and
 * Certificate ID exist, clamping all coordinates and styling bounds.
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
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as any).key === 'string'
    ) {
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
      enabled: def.required
        ? typeof incoming.enabled === 'boolean'
          ? incoming.enabled
          : true
        : typeof incoming.enabled === 'boolean'
          ? incoming.enabled
          : def.enabled,
      x: clamp(incoming.x, 0, 92, def.x),
      y: clamp(incoming.y, 0, 95, def.y),
      width: clamp(incoming.width, 8, 100, def.width),
      fontFamily: sanitizeFontFamily(incoming.fontFamily, def.fontFamily),
      fontSize: clamp(incoming.fontSize, 8, 120, def.fontSize),
      color: sanitizeHexColor(incoming.color, def.color),
      bold: typeof incoming.bold === 'boolean' ? incoming.bold : def.bold,
      align: sanitizeAlign(incoming.align, def.align),
    };
  });

  return { fields };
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
