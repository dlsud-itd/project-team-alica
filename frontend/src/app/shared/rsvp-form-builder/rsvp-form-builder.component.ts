import { Component, computed, input, output, signal } from '@angular/core';
import {
  BuiltInFieldPolicy,
  CustomRsvpFieldType,
  EventRsvpConfig,
  EventRsvpField,
  MAX_ACTIVE_CUSTOM_RSVP_FIELDS,
  RSVP_FIELD_PRESETS,
  RSVP_FIELD_TYPE_LABELS,
  RsvpFieldPreset,
} from '../../core/models/rsvp-form.models';

@Component({
  selector: 'app-rsvp-form-builder',
  standalone: true,
  templateUrl: './rsvp-form-builder.component.html',
  styleUrl: './rsvp-form-builder.component.scss',
})
export class RsvpFormBuilderComponent {
  readonly config = input.required<EventRsvpConfig>();
  readonly hasRegistrations = input<boolean>(false);
  readonly configChange = output<EventRsvpConfig>();

  readonly policies: readonly { value: BuiltInFieldPolicy; label: string }[] = [
    { value: 'hidden', label: 'Hidden' },
    { value: 'optional', label: 'Optional' },
    { value: 'required', label: 'Required' },
  ];

  readonly fieldTypeOptions: readonly { value: CustomRsvpFieldType; label: string }[] = (
    Object.entries(RSVP_FIELD_TYPE_LABELS) as [CustomRsvpFieldType, string][]
  ).map(([value, label]) => ({ value, label }));

  readonly presets = RSVP_FIELD_PRESETS;
  readonly maxActiveFields = MAX_ACTIVE_CUSTOM_RSVP_FIELDS;

  /** Tracks newly added field IDs in this editing session so their type remains editable before save. */
  private readonly sessionCreatedIds = signal<Set<string>>(new Set());
  readonly expandedAdvancedIds = signal<Set<string>>(new Set());
  readonly builderNotice = signal('');

  readonly activeFields = computed(() =>
    this.config().customFields.filter((field) => !field.archived),
  );

  readonly archivedFields = computed(() =>
    this.config().customFields.filter((field) => field.archived),
  );

  readonly canAddMore = computed(
    () => this.activeFields().length < this.maxActiveFields,
  );

  isTypeLocked(fieldId: string): boolean {
    return this.hasRegistrations() && !this.sessionCreatedIds().has(fieldId);
  }

  isAdvancedOpen(fieldId: string): boolean {
    return this.expandedAdvancedIds().has(fieldId);
  }

  toggleAdvanced(fieldId: string): void {
    this.expandedAdvancedIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(fieldId)) next.delete(fieldId);
      else next.add(fieldId);
      return next;
    });
  }

  setBuiltInPolicy(
    key: 'studentId' | 'contactNumber' | 'affiliation',
    policy: BuiltInFieldPolicy,
  ): void {
    const current = this.config();
    this.emitConfig({
      ...current,
      builtInFields: {
        ...current.builtInFields,
        [key]: policy,
      },
    });
  }

  addBlankQuestion(): void {
    if (!this.canAddMore()) {
      this.builderNotice.set(
        `Maximum of ${this.maxActiveFields} active custom questions reached.`,
      );
      return;
    }
    this.builderNotice.set('');
    const id = this.generateFieldId();
    this.sessionCreatedIds.update((set) => new Set(set).add(id));

    const newField: EventRsvpField = {
      id,
      label: '',
      type: 'short_text',
      required: false,
      placeholder: '',
    };
    this.emitActiveFields([...this.activeFields(), newField]);
  }

  applyPreset(preset: RsvpFieldPreset): void {
    const currentActive = this.activeFields();
    const existingLabels = new Set(
      currentActive.map((f) => f.label.trim().toLowerCase()),
    );
    const toAdd: EventRsvpField[] = [];

    for (const template of preset.fields) {
      if (currentActive.length + toAdd.length >= this.maxActiveFields) {
        break;
      }
      if (existingLabels.has(template.label.trim().toLowerCase())) {
        continue;
      }
      const id = this.generateFieldId();
      this.sessionCreatedIds.update((set) => new Set(set).add(id));
      toAdd.push({
        ...template,
        id,
        options: template.options ? [...template.options] : undefined,
      });
    }

    if (toAdd.length === 0) {
      this.builderNotice.set(
        currentActive.length >= this.maxActiveFields
          ? `Maximum of ${this.maxActiveFields} active custom questions reached.`
          : `Questions from "${preset.name}" are already in your form.`,
      );
      return;
    }

    this.builderNotice.set('');
    this.emitActiveFields([...currentActive, ...toAdd]);
  }

  updateFieldLabel(fieldId: string, label: string): void {
    this.updateField(fieldId, (field) => ({ ...field, label }));
  }

  updateFieldType(fieldId: string, type: CustomRsvpFieldType): void {
    if (this.isTypeLocked(fieldId)) return;
    this.updateField(fieldId, (field) => {
      const needsOptions = type === 'select' || type === 'multi_select';
      const existingOptions = field.options?.filter((o) => o.trim().length > 0) ?? [];
      return {
        ...field,
        type,
        options: needsOptions
          ? existingOptions.length >= 2
            ? existingOptions
            : ['Option 1', 'Option 2']
          : undefined,
      };
    });
  }

  updateFieldRequired(fieldId: string, required: boolean): void {
    this.updateField(fieldId, (field) => ({ ...field, required }));
  }

  updateFieldPlaceholder(fieldId: string, placeholder: string): void {
    this.updateField(fieldId, (field) => ({ ...field, placeholder }));
  }

  updateFieldHelpText(fieldId: string, helpText: string): void {
    this.updateField(fieldId, (field) => ({ ...field, helpText }));
  }

  updateOption(fieldId: string, optionIndex: number, value: string): void {
    this.updateField(fieldId, (field) => {
      const options = [...(field.options ?? [])];
      options[optionIndex] = value;
      return { ...field, options };
    });
  }

  addOption(fieldId: string): void {
    this.updateField(fieldId, (field) => {
      const options = [...(field.options ?? [])];
      if (options.length >= 30) return field;
      options.push(`Option ${options.length + 1}`);
      return { ...field, options };
    });
  }

  removeOption(fieldId: string, optionIndex: number): void {
    this.updateField(fieldId, (field) => {
      const options = [...(field.options ?? [])];
      if (options.length <= 2) return field;
      options.splice(optionIndex, 1);
      return { ...field, options };
    });
  }

  moveField(index: number, direction: -1 | 1): void {
    const active = [...this.activeFields()];
    const target = index + direction;
    if (target < 0 || target >= active.length) return;
    const [moved] = active.splice(index, 1);
    active.splice(target, 0, moved);
    this.emitActiveFields(active);
  }

  removeField(fieldId: string): void {
    this.builderNotice.set('');
    this.emitActiveFields(this.activeFields().filter((f) => f.id !== fieldId));
  }

  private updateField(
    fieldId: string,
    updater: (field: EventRsvpField) => EventRsvpField,
  ): void {
    const updated = this.activeFields().map((field) =>
      field.id === fieldId ? updater(field) : field,
    );
    this.emitActiveFields(updated);
  }

  private emitActiveFields(active: EventRsvpField[]): void {
    const current = this.config();
    this.emitConfig({
      ...current,
      customFields: [...active, ...this.archivedFields()],
    });
  }

  private emitConfig(next: EventRsvpConfig): void {
    this.configChange.emit(next);
  }

  private generateFieldId(): string {
    return `fld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }
}
