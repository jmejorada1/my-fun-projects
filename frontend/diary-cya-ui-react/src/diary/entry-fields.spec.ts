import { describe, expect, it } from 'vitest';
import { entryData } from '../test/fixtures';
import { allEntryFields, entryFields, formatDateTime } from './entry-fields';

const NAMES: Record<number, string> = { 10: 'Alex Chen', 11: 'Sam Ortiz', 12: 'Mom' };
const name = (id: number) => NAMES[id] ?? `Unknown person #${id}`;

describe('entryFields', () => {
  it('lists every set field as text, in display order', () => {
    const fields = entryFields(
      {
        bodyText: 'Rejected the PR',
        data: entryData({
          setting: 'code-review',
          categories: ['devalued', 'ganged-up'],
          severity: 3,
          source: 'secondhand',
          toldById: 12,
          involvedIds: [10, 11],
          witnessIds: [99],
          quotes: ['Start over.', 'No.'],
          actionableFeedback: false,
          impact: 'Lost two days',
          feelings: 'Embarrassed',
        }),
      },
      name,
    );

    expect(fields.map((f) => [f.label, f.values])).toEqual([
      ['What happened', ['Rejected the PR']],
      ['When it happened', [formatDateTime('2026-11-20T14:30:00-05:00')]],
      ['Setting', ['Code review']],
      [
        'Categories',
        [
          'Work or contribution dismissed or devalued',
          'People teamed up to discredit me or my work',
        ],
      ],
      ['Severity', ['3/5']],
      ['How I know', ['Secondhand: someone told me (told by Mom)']],
      ['Others involved', ['Alex Chen, Sam Ortiz']],
      ['Witnesses', ['Unknown person #99']],
      ['Exact words', ['“Start over.”', '“No.”']],
      ['Actionable or positive feedback given', ['No']],
      ['Impact', ['Lost two days']],
      ['How it made me feel', ['Embarrassed']],
    ]);
  });

  it('leaves out fields that are not set', () => {
    const fields = entryFields({ bodyText: 'Quick note', data: entryData() }, name);

    expect(fields.map((f) => f.key)).toEqual(['bodyText', 'occurredAt']);
  });

  it('says Yes for feedback given', () => {
    const fields = entryFields(
      { bodyText: 'x', data: entryData({ actionableFeedback: true }) },
      name,
    );

    expect(fields.find((f) => f.key === 'actionableFeedback')?.values).toEqual(['Yes']);
  });
});

describe('allEntryFields', () => {
  it('always has every field, so two versions line up', () => {
    const sparse = allEntryFields({ bodyText: 'x', data: entryData() }, name);
    const full = allEntryFields(
      { bodyText: 'x', data: entryData({ severity: 2, impact: 'y' }) },
      name,
    );

    expect(sparse.map((f) => f.key)).toEqual(full.map((f) => f.key));
    expect(sparse).toHaveLength(12);
    expect(sparse.find((f) => f.key === 'severity')?.values).toEqual([]);
  });
});
