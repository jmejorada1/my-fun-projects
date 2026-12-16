import { describe, expect, it } from 'vitest';
import { DiaryDataError, type Severity } from '../../diary/diary-schema';
import {
  type EntryForm,
  newEntryForm,
  peopleOnForm,
  toEntryData,
  toggleCategory,
  validateEntryForm,
} from './entry-form';

const NOW = new Date(2026, 10, 20, 14, 30);
const form = (changes: Partial<EntryForm> = {}): EntryForm => ({
  ...newEntryForm(NOW),
  personId: 10,
  bodyText: 'Rejected the PR',
  ...changes,
});

describe('newEntryForm', () => {
  it('starts empty, with occurredAt at now', () => {
    const empty = newEntryForm(NOW);

    expect(empty.occurredAt).toBe('2026-11-20T14:30');
    expect(empty.personId).toBeNull();
    expect(empty.categories).toEqual([]);
  });
});

describe('validateEntryForm', () => {
  it('passes with the three required fields', () => {
    expect(validateEntryForm(form())).toEqual({});
  });

  it('asks for a person, a non-blank description and a time', () => {
    const errors = validateEntryForm(form({ personId: null, bodyText: '  \n ', occurredAt: '' }));

    expect(Object.keys(errors).sort()).toEqual(['bodyText', 'occurredAt', 'personId']);
  });
});

describe('toEntryData', () => {
  it('writes only the defaults for a quick entry', () => {
    const data = toEntryData(form());

    expect(data).toEqual({
      schemaVersion: 1,
      kind: 'entry',
      occurredAt: expect.stringMatching(/^2026-11-20T14:30:00[+-]\d{2}:\d{2}$/),
      categories: [],
      involvedIds: [],
      witnessIds: [],
      quotes: [],
    });
    expect(Date.parse(data.occurredAt)).toBe(NOW.getTime());
  });

  it('writes every field of a full entry, one quote per line', () => {
    const data = toEntryData(
      form({
        setting: 'meeting',
        categories: ['hostile'],
        severity: 4,
        source: 'secondhand',
        toldById: 12,
        involvedIds: [11],
        witnessIds: [13],
        quotes: 'You never listen\n\n  Start over ',
        actionableFeedback: false,
        impact: 'Lost a day',
        feelings: 'Angry',
      }),
    );

    expect(data).toMatchObject({
      setting: 'meeting',
      categories: ['hostile'],
      severity: 4,
      source: 'secondhand',
      toldById: 12,
      involvedIds: [11],
      witnessIds: [13],
      quotes: ['You never listen', 'Start over'],
      actionableFeedback: false,
      impact: 'Lost a day',
      feelings: 'Angry',
    });
  });

  it('rejects a value the schema does not allow', () => {
    expect(() => toEntryData(form({ severity: 6 as Severity }))).toThrow(DiaryDataError);
  });
});

describe('peopleOnForm', () => {
  it('lists everyone chosen, counting who told me only for a secondhand entry', () => {
    const chosen = form({ toldById: 12, involvedIds: [11], witnessIds: [13] });

    expect(peopleOnForm(chosen)).toEqual([10, 11, 13]);
    expect(peopleOnForm({ ...chosen, source: 'secondhand' })).toEqual([10, 12, 11, 13]);
    expect(peopleOnForm(newEntryForm(NOW))).toEqual([]);
  });
});

describe('toggleCategory', () => {
  it('adds a checked category once and removes an unchecked one', () => {
    const withHostile = form({ categories: ['hostile'] });

    expect(toggleCategory(withHostile, 'devalued', true)).toEqual(['hostile', 'devalued']);
    expect(toggleCategory(withHostile, 'hostile', true)).toEqual(['hostile']);
    expect(toggleCategory(withHostile, 'hostile', false)).toEqual([]);
  });
});
