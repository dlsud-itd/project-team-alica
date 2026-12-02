export type BuiltInFieldPolicy = 'hidden' | 'optional' | 'required';

export type CustomRsvpFieldType =
  | 'short_text'
  | 'long_text'
  | 'number'
  | 'select'
  | 'multi_select'
  | 'checkbox';

export interface EventRsvpField {
  id: string;
  label: string;
  type: CustomRsvpFieldType;
  required: boolean;
  placeholder?: string;
  helpText?: string;
  options?: string[];
  maxLength?: number;
  archived?: boolean;
}

export interface EventRsvpConfig {
  builtInFields: {
    studentId: BuiltInFieldPolicy;
    contactNumber: BuiltInFieldPolicy;
    affiliation: BuiltInFieldPolicy;
  };
  customFields: EventRsvpField[];
}

export interface TicketRsvpAnswerEntry {
  fieldId: string;
  label: string;
  type: CustomRsvpFieldType;
  value: string | number | boolean | string[] | null;
}

export type TicketRsvpResponses = Record<string, TicketRsvpAnswerEntry>;

export const MAX_ACTIVE_CUSTOM_RSVP_FIELDS = 15;
export const MAX_TOTAL_CUSTOM_RSVP_FIELDS = 50;
export const MAX_FIELD_LABEL_LENGTH = 120;
export const MAX_FIELD_PLACEHOLDER_LENGTH = 120;
export const MAX_FIELD_HELP_LENGTH = 240;
export const MAX_SELECT_OPTIONS = 30;
export const MIN_SELECT_OPTIONS = 2;
export const MAX_OPTION_LENGTH = 100;
export const MAX_SHORT_TEXT_LENGTH = 200;
export const MAX_LONG_TEXT_LENGTH = 2000;
export const MAX_STUDENT_ID_LENGTH = 64;
export const MAX_CONTACT_NUMBER_LENGTH = 40;
export const MAX_AFFILIATION_LENGTH = 160;

export const VALID_BUILT_IN_POLICIES: readonly BuiltInFieldPolicy[] = [
  'hidden',
  'optional',
  'required',
];

export const VALID_CUSTOM_FIELD_TYPES: readonly CustomRsvpFieldType[] = [
  'short_text',
  'long_text',
  'number',
  'select',
  'multi_select',
  'checkbox',
];

export function createDefaultRsvpConfig(requireStudentId = false): EventRsvpConfig {
  return {
    builtInFields: {
      studentId: requireStudentId ? 'required' : 'optional',
      contactNumber: 'hidden',
      affiliation: 'hidden',
    },
    customFields: [],
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizePolicy(
  value: unknown,
  fallback: BuiltInFieldPolicy,
): BuiltInFieldPolicy {
  return typeof value === 'string' &&
    (VALID_BUILT_IN_POLICIES as readonly string[]).includes(value)
    ? (value as BuiltInFieldPolicy)
    : fallback;
}

/**
 * Resolves an Event row's stored `rsvpConfig` (or legacy `requireStudentId` flag)
 * into a complete, normalized `EventRsvpConfig`.
 */
export function resolveEventRsvpConfig(event: {
  requireStudentId?: boolean | null;
  rsvpConfig?: unknown;
}): EventRsvpConfig {
  const fallback = createDefaultRsvpConfig(Boolean(event.requireStudentId));
  if (!isPlainRecord(event.rsvpConfig)) {
    return fallback;
  }

  const rawBuiltIn = isPlainRecord(event.rsvpConfig.builtInFields)
    ? event.rsvpConfig.builtInFields
    : {};

  const studentIdPolicy = normalizePolicy(
    rawBuiltIn.studentId,
    fallback.builtInFields.studentId,
  );

  const rawFields = Array.isArray(event.rsvpConfig.customFields)
    ? event.rsvpConfig.customFields
    : [];

  const customFields: EventRsvpField[] = [];
  for (const item of rawFields) {
    if (!isPlainRecord(item)) continue;
    if (
      typeof item.id !== 'string' ||
      !item.id.trim() ||
      typeof item.label !== 'string' ||
      !item.label.trim() ||
      typeof item.type !== 'string' ||
      !(VALID_CUSTOM_FIELD_TYPES as readonly string[]).includes(item.type)
    ) {
      continue;
    }

    const type = item.type as CustomRsvpFieldType;
    const options =
      (type === 'select' || type === 'multi_select') && Array.isArray(item.options)
        ? item.options
            .filter((opt): opt is string => typeof opt === 'string')
            .map((opt) => opt.trim())
            .filter(Boolean)
        : undefined;

    customFields.push({
      id: item.id.trim(),
      label: item.label.trim(),
      type,
      required: Boolean(item.required),
      ...(typeof item.placeholder === 'string' && item.placeholder.trim()
        ? { placeholder: item.placeholder.trim() }
        : {}),
      ...(typeof item.helpText === 'string' && item.helpText.trim()
        ? { helpText: item.helpText.trim() }
        : {}),
      ...(options && options.length > 0 ? { options } : {}),
      ...(typeof item.maxLength === 'number' && Number.isFinite(item.maxLength)
        ? { maxLength: item.maxLength }
        : {}),
      ...(item.archived === true ? { archived: true } : {}),
    });
  }

  return {
    builtInFields: {
      studentId: studentIdPolicy,
      contactNumber: normalizePolicy(
        rawBuiltIn.contactNumber,
        fallback.builtInFields.contactNumber,
      ),
      affiliation: normalizePolicy(
        rawBuiltIn.affiliation,
        fallback.builtInFields.affiliation,
      ),
    },
    customFields,
  };
}

/** Normalizes a Prisma `Ticket.rsvpResponses` Json column into a typed map or `null`. */
export function normalizeTicketRsvpResponses(
  raw: unknown,
): TicketRsvpResponses | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const normalized: TicketRsvpResponses = {};
  for (const [key, entry] of Object.entries(raw)) {
    if (!isPlainRecord(entry)) continue;
    if (
      typeof entry.fieldId !== 'string' ||
      typeof entry.label !== 'string' ||
      typeof entry.type !== 'string' ||
      !(VALID_CUSTOM_FIELD_TYPES as readonly string[]).includes(entry.type)
    ) {
      continue;
    }
    const val = entry.value;
    const isValidValue =
      val === null ||
      typeof val === 'string' ||
      typeof val === 'number' ||
      typeof val === 'boolean' ||
      (Array.isArray(val) && val.every((v) => typeof v === 'string'));
    if (!isValidValue) continue;

    normalized[key] = {
      fieldId: entry.fieldId,
      label: entry.label,
      type: entry.type as CustomRsvpFieldType,
      value: val as string | number | boolean | string[] | null,
    };
  }
  return Object.keys(normalized).length > 0 ? normalized : null;
}
