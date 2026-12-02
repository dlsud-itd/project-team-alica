import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  normalizeTicketRsvpResponses,
  resolveEventRsvpConfig,
  type EventRsvpConfig,
} from './rsvp-form.types.js';
import {
  mergeRetainedArchivedFields,
  sanitizeAndValidateRsvpConfig,
  validateRsvpSubmission,
} from './rsvp-form.validator.js';

describe('rsvp-form validators', () => {
  it('resolves legacy requireStudentId into default rsvpConfig', () => {
    const req = resolveEventRsvpConfig({ requireStudentId: true, rsvpConfig: null });
    expect(req.builtInFields).toEqual({
      studentId: 'required',
      contactNumber: 'hidden',
      affiliation: 'hidden',
    });
    expect(req.customFields).toEqual([]);

    const opt = resolveEventRsvpConfig({ requireStudentId: false });
    expect(opt.builtInFields.studentId).toBe('optional');
  });

  it('sanitizes and validates organizer rsvpConfig', () => {
    const config = sanitizeAndValidateRsvpConfig({
      builtInFields: {
        studentId: 'hidden',
        contactNumber: 'required',
        affiliation: 'optional',
      },
      customFields: [
        {
          id: 'fld_shirt',
          label: '  T-Shirt Size  ',
          type: 'select',
          required: true,
          options: [' S ', 'M', 'L'],
        },
        {
          id: 'fld_diet',
          label: 'Dietary Notes',
          type: 'short_text',
          required: false,
          placeholder: '  Optional note ',
        },
      ],
    });

    expect(config.builtInFields.contactNumber).toBe('required');
    expect(config.customFields).toHaveLength(2);
    expect(config.customFields[0]).toEqual({
      id: 'fld_shirt',
      label: 'T-Shirt Size',
      type: 'select',
      required: true,
      options: ['S', 'M', 'L'],
    });
  });

  it('rejects duplicate field ids or invalid select options', () => {
    expect(() =>
      sanitizeAndValidateRsvpConfig({
        builtInFields: { studentId: 'optional', contactNumber: 'hidden', affiliation: 'hidden' },
        customFields: [
          { id: 'dup', label: 'A', type: 'short_text', required: false },
          { id: 'dup', label: 'B', type: 'short_text', required: false },
        ],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      sanitizeAndValidateRsvpConfig({
        builtInFields: { studentId: 'optional', contactNumber: 'hidden', affiliation: 'hidden' },
        customFields: [
          { id: 'sel', label: 'Pick', type: 'select', required: true, options: ['OnlyOne'] },
        ],
      }),
    ).toThrow(BadRequestException);
  });

  it('retains removed fields as archived when registrations already exist and blocks type changes', () => {
    const previous: EventRsvpConfig = {
      builtInFields: { studentId: 'optional', contactNumber: 'hidden', affiliation: 'hidden' },
      customFields: [
        { id: 'fld-1', label: 'Shirt', type: 'select', required: true, options: ['S', 'M'] },
        { id: 'fld-2', label: 'Team', type: 'short_text', required: true },
      ],
    };
    const next: EventRsvpConfig = {
      builtInFields: { studentId: 'optional', contactNumber: 'hidden', affiliation: 'hidden' },
      customFields: [{ id: 'fld-2', label: 'Team Name', type: 'short_text', required: false }],
    };

    const merged = mergeRetainedArchivedFields(previous, next, true);
    expect(merged.customFields).toHaveLength(2);
    expect(merged.customFields[1]).toMatchObject({
      id: 'fld-1',
      archived: true,
      required: false,
    });

    expect(() =>
      mergeRetainedArchivedFields(
        previous,
        {
          ...next,
          customFields: [{ id: 'fld-2', label: 'Team', type: 'number', required: true }],
        },
        true,
      ),
    ).toThrow(BadRequestException);
  });

  it('validates guest/user submission, enforces required custom types, and strips unknown keys', () => {
    const config: EventRsvpConfig = {
      builtInFields: { studentId: 'hidden', contactNumber: 'required', affiliation: 'optional' },
      customFields: [
        { id: 'fld-team', label: 'Team Name', type: 'short_text', required: true },
        { id: 'fld-size', label: 'Size', type: 'select', required: true, options: ['S', 'M', 'L'] },
        {
          id: 'fld-tracks',
          label: 'Tracks',
          type: 'multi_select',
          required: true,
          options: ['AI', 'Cloud', 'Web'],
        },
        { id: 'fld-age', label: 'Guests Count', type: 'number', required: false },
        { id: 'fld-agree', label: 'Code of Conduct', type: 'checkbox', required: true },
        { id: 'fld-old', label: 'Old Q', type: 'short_text', required: true, archived: true },
      ],
    };

    const result = validateRsvpSubmission(config, {
      studentId: 'should-be-ignored',
      contactNumber: ' +63 917 000 0000 ',
      affiliation: ' DLSU-D ',
      customResponses: {
        'fld-team': ' Alpha Builders ',
        'fld-size': 'M',
        'fld-tracks': ['AI', 'Web', 'AI'],
        'fld-age': '3',
        'fld-agree': true,
        'unknown-injected-key': 'hack',
      },
    });

    expect(result.studentId).toBeNull();
    expect(result.contactNumber).toBe('+63 917 000 0000');
    expect(result.affiliation).toBe('DLSU-D');
    expect(result.rsvpResponses).toEqual({
      'fld-team': { fieldId: 'fld-team', label: 'Team Name', type: 'short_text', value: 'Alpha Builders' },
      'fld-size': { fieldId: 'fld-size', label: 'Size', type: 'select', value: 'M' },
      'fld-tracks': { fieldId: 'fld-tracks', label: 'Tracks', type: 'multi_select', value: ['AI', 'Web'] },
      'fld-age': { fieldId: 'fld-age', label: 'Guests Count', type: 'number', value: 3 },
      'fld-agree': { fieldId: 'fld-agree', label: 'Code of Conduct', type: 'checkbox', value: true },
    });

    expect(() =>
      validateRsvpSubmission(config, {
        contactNumber: '0917',
        customResponses: {
          'fld-team': 'Alpha',
          'fld-size': 'XXL',
          'fld-tracks': ['AI'],
          'fld-agree': true,
        },
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateRsvpSubmission(config, {
        contactNumber: '0917',
        customResponses: {
          'fld-team': 'Alpha',
          'fld-size': 'M',
          'fld-tracks': ['AI'],
          'fld-agree': false,
        },
      }),
    ).toThrow(BadRequestException);
  });

  it('normalizes Prisma JsonValue into TicketRsvpResponses safely', () => {
    expect(normalizeTicketRsvpResponses(null)).toBeNull();
    expect(normalizeTicketRsvpResponses([])).toBeNull();
    expect(
      normalizeTicketRsvpResponses({
        'fld-1': { fieldId: 'fld-1', label: 'Shirt', type: 'select', value: 'M' },
        bad: { foo: 'bar' },
      }),
    ).toEqual({
      'fld-1': { fieldId: 'fld-1', label: 'Shirt', type: 'select', value: 'M' },
    });
  });
});
