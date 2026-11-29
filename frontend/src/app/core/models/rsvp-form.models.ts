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

export const RSVP_FIELD_TYPE_LABELS: Record<CustomRsvpFieldType, string> = {
  short_text: 'Short text',
  long_text: 'Paragraph',
  number: 'Number',
  select: 'Single choice',
  multi_select: 'Multiple choice',
  checkbox: 'Confirmation checkbox',
};

export interface RsvpFieldPreset {
  id: string;
  name: string;
  description: string;
  fields: Omit<EventRsvpField, 'id'>[];
}

export const RSVP_FIELD_PRESETS: readonly RsvpFieldPreset[] = [
  {
    id: 'workshop',
    name: 'Workshop intake',
    description: 'Experience level and laptop readiness',
    fields: [
      {
        label: 'Experience Level',
        type: 'select',
        required: true,
        options: ['Beginner', 'Intermediate', 'Advanced'],
      },
      {
        label: 'Will you bring a laptop?',
        type: 'select',
        required: true,
        options: ['Yes, bringing my own', 'No, need a workstation'],
      },
    ],
  },
  {
    id: 'hackathon',
    name: 'Hackathon team & merch',
    description: 'Team name, track, T-shirt size, and conduct agreement',
    fields: [
      {
        label: 'Team Name',
        type: 'short_text',
        required: true,
        placeholder: 'Enter team name or Solo',
      },
      {
        label: 'Preferred Track',
        type: 'select',
        required: true,
        options: ['Web / Mobile', 'AI & Data', 'Cloud & DevOps'],
      },
      {
        label: 'T-Shirt Size',
        type: 'select',
        required: true,
        options: ['XS', 'S', 'M', 'L', 'XL'],
      },
      {
        label: 'I agree to the Hackathon Code of Conduct',
        type: 'checkbox',
        required: true,
      },
    ],
  },
  {
    id: 'dietary',
    name: 'Meals & accessibility',
    description: 'Dietary restrictions and accommodation notes',
    fields: [
      {
        label: 'Dietary Preference',
        type: 'select',
        required: false,
        options: ['No preference', 'Vegetarian', 'Vegan', 'Halal', 'Gluten-free'],
      },
      {
        label: 'Allergies or Accessibility Notes',
        type: 'long_text',
        required: false,
        placeholder: 'Let organizers know how we can accommodate you',
      },
    ],
  },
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

export function resolveEventRsvpConfig(event?: {
  requireStudentId?: boolean;
  require_student_id?: boolean;
  rsvpConfig?: EventRsvpConfig | null;
  rsvp_config?: EventRsvpConfig | null;
} | null): EventRsvpConfig {
  const requireStudentId = Boolean(
    event?.requireStudentId ?? event?.require_student_id,
  );
  const stored = event?.rsvpConfig ?? event?.rsvp_config;
  if (!stored || typeof stored !== 'object') {
    return createDefaultRsvpConfig(requireStudentId);
  }
  return {
    builtInFields: {
      studentId:
        stored.builtInFields?.studentId ??
        (requireStudentId ? 'required' : 'optional'),
      contactNumber: stored.builtInFields?.contactNumber ?? 'hidden',
      affiliation: stored.builtInFields?.affiliation ?? 'hidden',
    },
    customFields: Array.isArray(stored.customFields)
      ? stored.customFields.map((f) => ({
          ...f,
          options: f.options ? [...f.options] : undefined,
        }))
      : [],
  };
}

export function formatRsvpAnswerValue(
  entry: TicketRsvpAnswerEntry | undefined | null,
): string {
  if (!entry || entry.value === null || entry.value === undefined) {
    return '—';
  }
  if (Array.isArray(entry.value)) {
    return entry.value.length > 0 ? entry.value.join(', ') : '—';
  }
  if (typeof entry.value === 'boolean') {
    return entry.value ? 'Yes' : 'No';
  }
  const text = String(entry.value).trim();
  return text || '—';
}

export function countActiveCustomRsvpFields(config: EventRsvpConfig): number {
  return config.customFields.filter((f) => !f.archived).length;
}

export function validateRsvpConfigClient(config: EventRsvpConfig): string | null {
  const active = config.customFields.filter((f) => !f.archived);
  if (active.length > MAX_ACTIVE_CUSTOM_RSVP_FIELDS) {
    return `You can configure at most ${MAX_ACTIVE_CUSTOM_RSVP_FIELDS} active custom questions.`;
  }

  for (let i = 0; i < active.length; i++) {
    const field = active[i];
    const label = field.label.trim();
    if (!label) {
      return `Custom question #${i + 1} needs a question label.`;
    }
    if (field.type === 'select' || field.type === 'multi_select') {
      const cleaned = (field.options ?? []).map((o) => o.trim()).filter(Boolean);
      const unique = new Set(cleaned.map((o) => o.toLowerCase()));
      if (cleaned.length < 2) {
        return `"${label}" requires at least 2 choices.`;
      }
      if (unique.size !== cleaned.length) {
        return `"${label}" contains duplicate choices.`;
      }
    }
  }
  return null;
}
