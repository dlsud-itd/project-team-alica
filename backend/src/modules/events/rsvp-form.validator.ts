import { BadRequestException } from '@nestjs/common';
import {
  type BuiltInFieldPolicy,
  type CustomRsvpFieldType,
  type EventRsvpConfig,
  type EventRsvpField,
  type TicketRsvpResponses,
  MAX_ACTIVE_CUSTOM_RSVP_FIELDS,
  MAX_AFFILIATION_LENGTH,
  MAX_CONTACT_NUMBER_LENGTH,
  MAX_FIELD_HELP_LENGTH,
  MAX_FIELD_LABEL_LENGTH,
  MAX_FIELD_PLACEHOLDER_LENGTH,
  MAX_LONG_TEXT_LENGTH,
  MAX_OPTION_LENGTH,
  MAX_SELECT_OPTIONS,
  MAX_SHORT_TEXT_LENGTH,
  MAX_STUDENT_ID_LENGTH,
  MAX_TOTAL_CUSTOM_RSVP_FIELDS,
  MIN_SELECT_OPTIONS,
  VALID_BUILT_IN_POLICIES,
  VALID_CUSTOM_FIELD_TYPES,
} from './rsvp-form.types.js';

const FIELD_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validatePolicy(
  value: unknown,
  fieldName: string,
  defaultValue: BuiltInFieldPolicy,
): BuiltInFieldPolicy {
  if (value === undefined) return defaultValue;
  if (
    typeof value !== 'string' ||
    !(VALID_BUILT_IN_POLICIES as readonly string[]).includes(value)
  ) {
    throw new BadRequestException(
      `Invalid policy for '${fieldName}'. Expected hidden, optional, or required.`,
    );
  }
  return value as BuiltInFieldPolicy;
}

function sanitizeField(raw: unknown, index: number): EventRsvpField {
  if (!isPlainRecord(raw)) {
    throw new BadRequestException(`RSVP field at index ${index} must be an object`);
  }

  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!FIELD_ID_PATTERN.test(id)) {
    throw new BadRequestException(
      `RSVP field at index ${index} must have a valid alphanumeric id (max 64 chars)`,
    );
  }

  const label = typeof raw.label === 'string' ? raw.label.trim() : '';
  if (!label) {
    throw new BadRequestException(`RSVP field '${id}' requires a question label`);
  }
  if (label.length > MAX_FIELD_LABEL_LENGTH) {
    throw new BadRequestException(
      `RSVP field '${label.slice(0, 30)}...' exceeds ${MAX_FIELD_LABEL_LENGTH} characters`,
    );
  }

  if (
    typeof raw.type !== 'string' ||
    !(VALID_CUSTOM_FIELD_TYPES as readonly string[]).includes(raw.type)
  ) {
    throw new BadRequestException(`Unsupported RSVP field type for '${label}'`);
  }
  const type = raw.type as CustomRsvpFieldType;
  const required = Boolean(raw.required);
  const archived = raw.archived === true;

  const placeholder =
    typeof raw.placeholder === 'string' ? raw.placeholder.trim() : undefined;
  if (placeholder && placeholder.length > MAX_FIELD_PLACEHOLDER_LENGTH) {
    throw new BadRequestException(
      `Placeholder for '${label}' exceeds ${MAX_FIELD_PLACEHOLDER_LENGTH} characters`,
    );
  }

  const helpText = typeof raw.helpText === 'string' ? raw.helpText.trim() : undefined;
  if (helpText && helpText.length > MAX_FIELD_HELP_LENGTH) {
    throw new BadRequestException(
      `Help text for '${label}' exceeds ${MAX_FIELD_HELP_LENGTH} characters`,
    );
  }

  let options: string[] | undefined;
  if (type === 'select' || type === 'multi_select') {
    if (!Array.isArray(raw.options)) {
      throw new BadRequestException(`'${label}' must define a list of options`);
    }
    const uniqueOptions: string[] = [];
    const seenLower = new Set<string>();
    for (const opt of raw.options) {
      if (typeof opt !== 'string') {
        throw new BadRequestException(`All options for '${label}' must be text`);
      }
      const trimmed = opt.trim();
      if (!trimmed) continue;
      if (trimmed.length > MAX_OPTION_LENGTH) {
        throw new BadRequestException(
          `Option '${trimmed.slice(0, 24)}...' in '${label}' exceeds ${MAX_OPTION_LENGTH} characters`,
        );
      }
      const key = trimmed.toLowerCase();
      if (seenLower.has(key)) {
        throw new BadRequestException(`Duplicate option '${trimmed}' in '${label}'`);
      }
      seenLower.add(key);
      uniqueOptions.push(trimmed);
    }

    if (uniqueOptions.length < MIN_SELECT_OPTIONS) {
      throw new BadRequestException(
        `'${label}' requires at least ${MIN_SELECT_OPTIONS} distinct options`,
      );
    }
    if (uniqueOptions.length > MAX_SELECT_OPTIONS) {
      throw new BadRequestException(
        `'${label}' cannot have more than ${MAX_SELECT_OPTIONS} options`,
      );
    }
    options = uniqueOptions;
  }

  let maxLength: number | undefined;
  if (raw.maxLength !== undefined && raw.maxLength !== null) {
    if (
      typeof raw.maxLength !== 'number' ||
      !Number.isInteger(raw.maxLength) ||
      raw.maxLength < 1
    ) {
      throw new BadRequestException(
        `Invalid maxLength for '${label}'; must be a positive integer`,
      );
    }
    const ceiling =
      type === 'long_text' ? MAX_LONG_TEXT_LENGTH : MAX_SHORT_TEXT_LENGTH;
    maxLength = Math.min(raw.maxLength, ceiling);
  }

  return {
    id,
    label,
    type,
    required,
    ...(placeholder ? { placeholder } : {}),
    ...(helpText ? { helpText } : {}),
    ...(options ? { options } : {}),
    ...(maxLength !== undefined ? { maxLength } : {}),
    ...(archived ? { archived: true } : {}),
  };
}

export function sanitizeAndValidateRsvpConfig(raw: unknown): EventRsvpConfig {
  if (!isPlainRecord(raw)) {
    throw new BadRequestException('rsvp_config must be an object');
  }

  const rawBuiltIn = raw.builtInFields;
  if (rawBuiltIn !== undefined && !isPlainRecord(rawBuiltIn)) {
    throw new BadRequestException('rsvp_config.builtInFields must be an object');
  }
  const builtInObj = isPlainRecord(rawBuiltIn) ? rawBuiltIn : {};

  const builtInFields = {
    studentId: validatePolicy(builtInObj.studentId, 'studentId', 'optional'),
    contactNumber: validatePolicy(
      builtInObj.contactNumber,
      'contactNumber',
      'hidden',
    ),
    affiliation: validatePolicy(builtInObj.affiliation, 'affiliation', 'hidden'),
  };

  const rawCustomFields = raw.customFields ?? [];
  if (!Array.isArray(rawCustomFields)) {
    throw new BadRequestException('rsvp_config.customFields must be an array');
  }

  const customFields: EventRsvpField[] = [];
  const seenIds = new Set<string>();
  let activeCount = 0;

  for (let i = 0; i < rawCustomFields.length; i++) {
    const field = sanitizeField(rawCustomFields[i], i);
    if (seenIds.has(field.id)) {
      throw new BadRequestException(`Duplicate RSVP field id '${field.id}'`);
    }
    seenIds.add(field.id);
    if (!field.archived) {
      activeCount++;
    }
    customFields.push(field);
  }

  if (activeCount > MAX_ACTIVE_CUSTOM_RSVP_FIELDS) {
    throw new BadRequestException(
      `Events may have at most ${MAX_ACTIVE_CUSTOM_RSVP_FIELDS} active custom RSVP questions`,
    );
  }
  if (customFields.length > MAX_TOTAL_CUSTOM_RSVP_FIELDS) {
    throw new BadRequestException(
      `Events may store at most ${MAX_TOTAL_CUSTOM_RSVP_FIELDS} total custom RSVP fields`,
    );
  }

  return { builtInFields, customFields };
}

/**
 * When tickets already exist on an event:
 * 1. Reject incompatible type changes on existing field IDs.
 * 2. Retain deleted fields with `archived: true` so existing ticket responses keep schema context.
 */
export function mergeRetainedArchivedFields(
  previous: EventRsvpConfig,
  next: EventRsvpConfig,
  hasActiveTickets: boolean,
): EventRsvpConfig {
  if (!hasActiveTickets) {
    return next;
  }

  const prevById = new Map(previous.customFields.map((f) => [f.id, f]));
  const nextIds = new Set(next.customFields.map((f) => f.id));

  for (const field of next.customFields) {
    const existing = prevById.get(field.id);
    if (existing && existing.type !== field.type) {
      throw new BadRequestException(
        `Cannot change question type for '${existing.label}' after registrations exist. Remove it and add a new question instead.`,
      );
    }
  }

  const retainedArchived: EventRsvpField[] = [];
  for (const oldField of previous.customFields) {
    if (!nextIds.has(oldField.id)) {
      retainedArchived.push({
        ...oldField,
        required: false,
        archived: true,
      });
    }
  }

  const combined = [...next.customFields, ...retainedArchived].slice(
    0,
    MAX_TOTAL_CUSTOM_RSVP_FIELDS,
  );

  return {
    builtInFields: next.builtInFields,
    customFields: combined,
  };
}

export interface ValidatedRegistrationPayload {
  studentId: string | null;
  contactNumber: string | null;
  affiliation: string | null;
  rsvpResponses: TicketRsvpResponses | null;
}

function validateBuiltInValue(
  raw: unknown,
  policy: BuiltInFieldPolicy,
  requiredMessage: string,
  label: string,
  maxLength: number,
): string | null {
  if (policy === 'hidden') {
    return null;
  }
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (policy === 'required' && !trimmed) {
    throw new BadRequestException(requiredMessage);
  }
  if (trimmed.length > maxLength) {
    throw new BadRequestException(
      `${label} must be at most ${maxLength} characters`,
    );
  }
  return trimmed || null;
}

export function validateRsvpSubmission(
  config: EventRsvpConfig,
  input: {
    studentId?: unknown;
    contactNumber?: unknown;
    affiliation?: unknown;
    customResponses?: unknown;
  },
): ValidatedRegistrationPayload {
  const studentId = validateBuiltInValue(
    input.studentId,
    config.builtInFields.studentId,
    'A student ID is required to register for this event',
    'Student ID',
    MAX_STUDENT_ID_LENGTH,
  );
  const contactNumber = validateBuiltInValue(
    input.contactNumber,
    config.builtInFields.contactNumber,
    'A contact number is required to register for this event',
    'Contact number',
    MAX_CONTACT_NUMBER_LENGTH,
  );
  const affiliation = validateBuiltInValue(
    input.affiliation,
    config.builtInFields.affiliation,
    'An affiliation or organization is required to register for this event',
    'Affiliation',
    MAX_AFFILIATION_LENGTH,
  );

  const activeFields = config.customFields.filter((f) => !f.archived);
  let rawCustom: Record<string, unknown> = {};
  if (input.customResponses !== undefined && input.customResponses !== null) {
    if (!isPlainRecord(input.customResponses)) {
      throw new BadRequestException('customResponses must be a key-value object');
    }
    rawCustom = input.customResponses;
  }

  const responses: TicketRsvpResponses = {};

  for (const field of activeFields) {
    const rawVal = rawCustom[field.id];
    const validated = validateCustomFieldValue(field, rawVal);
    if (validated !== undefined) {
      responses[field.id] = {
        fieldId: field.id,
        label: field.label,
        type: field.type,
        value: validated,
      };
    }
  }

  return {
    studentId,
    contactNumber,
    affiliation,
    rsvpResponses: Object.keys(responses).length > 0 ? responses : null,
  };
}

function validateCustomFieldValue(
  field: EventRsvpField,
  rawVal: unknown,
): string | number | boolean | string[] | undefined {
  switch (field.type) {
    case 'short_text':
    case 'long_text': {
      const limit =
        field.maxLength ??
        (field.type === 'long_text' ? MAX_LONG_TEXT_LENGTH : MAX_SHORT_TEXT_LENGTH);
      if (rawVal === undefined || rawVal === null) {
        if (field.required) {
          throw new BadRequestException(`'${field.label}' is required`);
        }
        return undefined;
      }
      if (typeof rawVal !== 'string') {
        throw new BadRequestException(`'${field.label}' must be text`);
      }
      const trimmed = rawVal.trim();
      if (!trimmed) {
        if (field.required) {
          throw new BadRequestException(`'${field.label}' is required`);
        }
        return undefined;
      }
      if (trimmed.length > limit) {
        throw new BadRequestException(
          `'${field.label}' must be at most ${limit} characters`,
        );
      }
      return trimmed;
    }

    case 'number': {
      if (rawVal === undefined || rawVal === null || rawVal === '') {
        if (field.required) {
          throw new BadRequestException(`'${field.label}' is required`);
        }
        return undefined;
      }
      const num =
        typeof rawVal === 'number'
          ? rawVal
          : typeof rawVal === 'string' && rawVal.trim() !== ''
            ? Number(rawVal.trim())
            : Number.NaN;
      if (!Number.isFinite(num)) {
        throw new BadRequestException(`'${field.label}' must be a valid number`);
      }
      return num;
    }

    case 'select': {
      if (rawVal === undefined || rawVal === null || rawVal === '') {
        if (field.required) {
          throw new BadRequestException(`Please select an option for '${field.label}'`);
        }
        return undefined;
      }
      if (typeof rawVal !== 'string') {
        throw new BadRequestException(`'${field.label}' must be a single choice`);
      }
      const trimmed = rawVal.trim();
      if (!trimmed) {
        if (field.required) {
          throw new BadRequestException(`Please select an option for '${field.label}'`);
        }
        return undefined;
      }
      if (!field.options?.includes(trimmed)) {
        throw new BadRequestException(
          `'${trimmed}' is not a valid option for '${field.label}'`,
        );
      }
      return trimmed;
    }

    case 'multi_select': {
      if (rawVal === undefined || rawVal === null) {
        if (field.required) {
          throw new BadRequestException(
            `Please select at least one option for '${field.label}'`,
          );
        }
        return undefined;
      }
      if (!Array.isArray(rawVal)) {
        throw new BadRequestException(`'${field.label}' must be a list of choices`);
      }
      const allowed = new Set(field.options ?? []);
      const deduped: string[] = [];
      const seen = new Set<string>();
      for (const item of rawVal) {
        if (typeof item !== 'string') {
          throw new BadRequestException(`Invalid choice type in '${field.label}'`);
        }
        const trimmed = item.trim();
        if (!trimmed) continue;
        if (!allowed.has(trimmed)) {
          throw new BadRequestException(
            `'${trimmed}' is not a valid option for '${field.label}'`,
          );
        }
        if (!seen.has(trimmed)) {
          seen.add(trimmed);
          deduped.push(trimmed);
        }
      }
      if (deduped.length === 0) {
        if (field.required) {
          throw new BadRequestException(
            `Please select at least one option for '${field.label}'`,
          );
        }
        return undefined;
      }
      return deduped;
    }

    case 'checkbox': {
      if (rawVal === undefined || rawVal === null) {
        if (field.required) {
          throw new BadRequestException(`'${field.label}' must be checked`);
        }
        return undefined;
      }
      if (typeof rawVal !== 'boolean') {
        throw new BadRequestException(`'${field.label}' must be true or false`);
      }
      if (field.required && rawVal !== true) {
        throw new BadRequestException(`'${field.label}' must be checked`);
      }
      return rawVal;
    }
  }
}
