import { describe, expect, it } from 'vitest';
import { DiaryDataError, type Severity } from '../../diary/diary-schema';
import { diaryEntry } from '../../test/fixtures';
import {
  type EntryForm,
  editEntryForm,
  editedEntryData,
  firstResponseData,
  hasEffect,
  hasMoreDetails,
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

describe('"My response"', () => {
  it('is nothing when empty', () => {
    expect(firstResponseData(form())).toBeNull();
  });

  it('becomes a response at the entry’s when, with its tags', () => {
    const data = firstResponseData(
      form({
        occurredAt: '2026-11-18T09:00',
        response: {
          bodyText: 'Snapped back',
          tags: { tags: ['anger', 'stayed-calm'], tagGroups: { 'stayed-calm': 'self-control' } },
        },
      }),
    );

    expect(data).toMatchObject({
      kind: 'response',
      tags: ['anger', 'stayed-calm'],
      tagGroups: { 'stayed-calm': 'self-control' },
    });
    expect(Date.parse(data!.occurredAt)).toBe(new Date(2026, 10, 18, 9, 0).getTime());
  });

  it('needs its text once it has tags', () => {
    const tagged = form({ response: { bodyText: ' ', tags: { tags: ['anger'], tagGroups: {} } } });

    expect(validateEntryForm(tagged)).toEqual({
      responseText: 'Describe what you did, or remove its tags.',
    });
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

describe('editing a saved entry', () => {
  const saved = diaryEntry(
    { personId: 10, bodyText: 'Rejected the PR' },
    {
      occurredAt: '2026-11-20T19:30:27.123Z',
      setting: 'code-review',
      categories: ['devalued'],
      severity: 3,
      source: 'secondhand',
      toldById: 12,
      involvedIds: [11],
      witnessIds: [13],
      quotes: ['Start over.', 'No.'],
      actionableFeedback: false,
      impact: 'Lost two days',
      feelings: 'Embarrassed',
    },
  );

  it('fills the form from the entry', () => {
    const edit = editEntryForm(saved);

    expect(edit).toMatchObject({
      personId: 10,
      bodyText: 'Rejected the PR',
      setting: 'code-review',
      categories: ['devalued'],
      severity: 3,
      source: 'secondhand',
      toldById: 12,
      involvedIds: [11],
      witnessIds: [13],
      quotes: 'Start over.\nNo.',
      actionableFeedback: false,
      impact: 'Lost two days',
      feelings: 'Embarrassed',
    });
    expect(edit.occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it('sends back the same data when nothing changed, the exact saved time included', () => {
    expect(editedEntryData(editEntryForm(saved), saved)).toEqual(saved.data);
  });

  it('fills a sparse entry with empty values', () => {
    const edit = editEntryForm(diaryEntry());

    expect(edit).toMatchObject({
      setting: null,
      severity: null,
      source: null,
      toldById: null,
      quotes: '',
      actionableFeedback: null,
      impact: '',
      feelings: '',
    });
  });

  it('saves a changed time from the input', () => {
    const edit = { ...editEntryForm(saved), occurredAt: '2026-11-18T09:15' };

    const data = editedEntryData(edit, saved);

    expect(data.occurredAt).not.toBe(saved.data.occurredAt);
    expect(new Date(data.occurredAt).getTime()).toBe(new Date('2026-11-18T09:15').getTime());
  });

  it('replaces the whole data, dropping a cleared field', () => {
    const edit = { ...editEntryForm(saved), impact: '', severity: 5 as const };

    const data = editedEntryData(edit, saved);

    expect(data.impact).toBeUndefined();
    expect(data.severity).toBe(5);
    expect(data.feelings).toBe('Embarrassed');
  });
});

describe('hasMoreDetails and hasEffect', () => {
  it('are false for an empty form', () => {
    expect(hasMoreDetails(form())).toBe(false);
    expect(hasEffect(form())).toBe(false);
  });

  it.each<Partial<EntryForm>>([
    { setting: 'chat' },
    { categories: ['hostile'] },
    { severity: 2 },
    { source: 'written' },
    { involvedIds: [1] },
    { witnessIds: [1] },
    { quotes: 'x' },
    { actionableFeedback: false },
  ])('hasMoreDetails is true with %o', (changes) => {
    expect(hasMoreDetails(form(changes))).toBe(true);
  });

  it('ignores blank quotes and effect text', () => {
    expect(hasMoreDetails(form({ quotes: '  ' }))).toBe(false);
    expect(hasEffect(form({ impact: ' ', feelings: '' }))).toBe(false);
  });

  it.each<Partial<EntryForm>>([{ impact: 'x' }, { feelings: 'y' }])(
    'hasEffect is true with %o',
    (changes) => {
      expect(hasEffect(form(changes))).toBe(true);
    },
  );
});
