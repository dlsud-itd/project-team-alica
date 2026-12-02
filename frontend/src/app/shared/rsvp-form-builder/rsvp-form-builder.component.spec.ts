import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { RsvpFormBuilderComponent } from './rsvp-form-builder.component';
import {
  createDefaultRsvpConfig,
  EventRsvpConfig,
  RSVP_FIELD_PRESETS,
} from '../../core/models/rsvp-form.models';

describe('RsvpFormBuilderComponent', () => {
  const setup = (initial: EventRsvpConfig = createDefaultRsvpConfig(), hasRegistrations = false) => {
    const fixture: ComponentFixture<RsvpFormBuilderComponent> = TestBed.createComponent(
      RsvpFormBuilderComponent,
    );
    fixture.componentRef.setInput('config', initial);
    fixture.componentRef.setInput('hasRegistrations', hasRegistrations);
    const emitted: EventRsvpConfig[] = [];
    fixture.componentInstance.configChange.subscribe((c) => emitted.push(c));
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, emitted };
  };

  it('updates built-in field policies cleanly', () => {
    const { component, emitted } = setup();
    component.setBuiltInPolicy('contactNumber', 'required');
    expect(emitted.at(-1)?.builtInFields.contactNumber).toBe('required');
  });

  it('adds questions from presets without duplicating existing labels', () => {
    const { component, emitted, fixture } = setup();
    const workshopPreset = RSVP_FIELD_PRESETS[0];
    component.applyPreset(workshopPreset);
    expect(emitted.at(-1)?.customFields).toHaveLength(workshopPreset.fields.length);

    fixture.componentRef.setInput('config', emitted.at(-1)!);
    fixture.detectChanges();
    component.applyPreset(workshopPreset);
    expect(component.builderNotice()).toContain('already in your form');
  });

  it('locks existing field types when registrations already exist, while allowing new field type edits', () => {
    const existingConfig: EventRsvpConfig = {
      builtInFields: { studentId: 'optional', contactNumber: 'hidden', affiliation: 'hidden' },
      customFields: [
        { id: 'fld-existing', label: 'Shirt', type: 'select', required: true, options: ['S', 'M'] },
      ],
    };
    const { component, emitted, fixture } = setup(existingConfig, true);

    expect(component.isTypeLocked('fld-existing')).toBe(true);
    component.updateFieldType('fld-existing', 'short_text');
    expect(emitted).toHaveLength(0);

    component.addBlankQuestion();
    const afterAdd = emitted.at(-1)!;
    const createdId = afterAdd.customFields[1].id;
    expect(component.isTypeLocked(createdId)).toBe(false);

    fixture.componentRef.setInput('config', afterAdd);
    fixture.detectChanges();
    component.updateFieldType(createdId, 'select');
    expect(emitted.at(-1)?.customFields[1].type).toBe('select');
    expect(emitted.at(-1)?.customFields[1].options).toEqual(['Option 1', 'Option 2']);
  });
});
