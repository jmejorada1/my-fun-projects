import { describe, expect, it, vi } from 'vitest';
import {
  DiaryDataError,
  type EntryData,
  type EntryInput,
  localDate,
  localDateTime,
  localIsoString,
  parseData,
  serializeEntry,
} from './diary-schema';

const FULL: EntryInput = {
  occurredAt: '2026-11-20T14:30:00-05:00',
  setting: 'code-review',
  categories: ['devalued', 'ganged-up'],
  severity: 3,
  source: 'secondhand',
  toldById: 9,
  involvedIds: [412],
  witnessIds: [415],
  quotes: ['This whole approach is wrong, start over.'],
  actionableFeedback: false,
  impact: 'PR blocked for two days; missed the sprint demo.',
  feelings: 'Embarrassed in front of the team.',
};

describe('serializeEntry and parseData', () => {
  it('round-trips every field through JSON', () => {
    const data = serializeEntry(FULL);

    const parsed = parseData(JSON.parse(JSON.stringify(data)));

    expect(data).toEqual({ schemaVersion: 1, kind: 'entry', ...FULL });
    expect(parsed).toEqual({ status: 'entry', entry: data });
  });

  it('writes the arrays even when empty, and leaves unset optional fields out', () => {
    const data = serializeEntry({ occurredAt: '2026-11-20T14:30:00-05:00' });

    expect(data).toEqual({
      schemaVersion: 1,
      kind: 'entry',
      occurredAt: '2026-11-20T14:30:00-05:00',
      categories: [],
      involvedIds: [],
      witnessIds: [],
      quotes: [],
    });
  });

  it('trims text, drops blank quotes and empty text, and de-duplicates', () => {
    const data = serializeEntry({
      occurredAt: '2026-11-20T14:30:00-05:00',
      categories: ['hostile', 'hostile'],
      involvedIds: [4, 4],
      quotes: ['  "start over" ', '', '   '],
      impact: '   ',
      feelings: ' upset ',
    });

    expect(data.categories).toEqual(['hostile']);
    expect(data.involvedIds).toEqual([4]);
    expect(data.quotes).toEqual(['"start over"']);
    expect(data).not.toHaveProperty('impact');
    expect(data.feelings).toBe('upset');
  });

  it('keeps toldById only for a secondhand entry', () => {
    expect(serializeEntry({ ...FULL, source: 'firsthand' })).not.toHaveProperty('toldById');
    expect(serializeEntry({ ...FULL, source: undefined })).not.toHaveProperty('toldById');
    expect(serializeEntry({ ...FULL, toldById: null })).not.toHaveProperty('toldById');
  });

  it.each([0, 6, 2.5, -1])('rejects severity %s', (severity) => {
    expect(() => serializeEntry({ ...FULL, severity: severity as EntryData['severity'] })).toThrow(
      DiaryDataError,
    );
  });

  it.each<[string, Partial<EntryInput>]>([
    ['an unknown setting', { setting: 'zoom' as EntryData['setting'] }],
    ['an unknown category', { categories: ['rude' as EntryData['categories'][number]] }],
    ['an unknown source', { source: 'rumor' as EntryData['source'] }],
    ['a non-integer person ID', { involvedIds: [1.5] }],
    ['a missing occurredAt', { occurredAt: '' }],
    ['an unparseable occurredAt', { occurredAt: 'yesterday' }],
  ])('rejects %s', (_, change) => {
    expect(() => serializeEntry({ ...FULL, ...change })).toThrow(DiaryDataError);
  });
});

describe('parseData', () => {
  it('ignores other kinds, so later responses do not break this version', () => {
    expect(parseData({ schemaVersion: 1, kind: 'response', occurredAt: '2026-11-22' })).toEqual({
      status: 'other',
    });
    expect(parseData({ schemaVersion: 7, kind: 'something-new' })).toEqual({ status: 'other' });
  });

  it('fills in missing optional fields', () => {
    const parsed = parseData({
      schemaVersion: 1,
      kind: 'entry',
      occurredAt: '2026-11-20T14:30:00Z',
    });

    expect(parsed).toEqual({
      status: 'entry',
      entry: {
        schemaVersion: 1,
        kind: 'entry',
        occurredAt: '2026-11-20T14:30:00Z',
        categories: [],
        involvedIds: [],
        witnessIds: [],
        quotes: [],
      },
    });
  });

  it('drops invalid optional values instead of failing', () => {
    const parsed = parseData({
      schemaVersion: 1,
      kind: 'entry',
      occurredAt: '2026-11-20T14:30:00Z',
      setting: 'zoom',
      categories: ['hostile', 'rude', 3],
      severity: 9,
      source: 'rumor',
      toldById: 'nine',
      involvedIds: [4, '5', 4.5],
      witnessIds: 'all of them',
      quotes: ['ok', 7],
      actionableFeedback: 'maybe',
      impact: 12,
      feelings: null,
    });

    expect(parsed).toEqual({
      status: 'entry',
      entry: {
        schemaVersion: 1,
        kind: 'entry',
        occurredAt: '2026-11-20T14:30:00Z',
        categories: ['hostile'],
        involvedIds: [4],
        witnessIds: [],
        quotes: ['ok'],
      },
    });
  });

  it.each<[string, unknown]>([
    [
      'a newer schemaVersion',
      { schemaVersion: 2, kind: 'entry', occurredAt: '2026-11-20T14:30:00Z' },
    ],
    ['no schemaVersion', { kind: 'entry', occurredAt: '2026-11-20T14:30:00Z' }],
    ['no occurredAt', { schemaVersion: 1, kind: 'entry' }],
    ['a bad occurredAt', { schemaVersion: 1, kind: 'entry', occurredAt: 'last week' }],
    ['no data', null],
    ['data without a kind', { schemaVersion: 1 }],
    ['an array', []],
  ])('marks an entry with %s unreadable, rather than guessing', (_, data) => {
    expect(parseData(data)).toEqual({ status: 'unreadable' });
  });
});

describe('local date helpers', () => {
  it('formats a date with its local offset, as occurredAt stores it', () => {
    const date = new Date(2026, 10, 20, 9, 5, 7);
    const iso = localIsoString(date);

    expect(iso).toMatch(/^2026-11-20T09:05:07[+-]\d{2}:\d{2}$/);
    expect(Date.parse(iso)).toBe(date.getTime());
  });

  it.each([
    [-330, '+05:30'],
    [0, '+00:00'],
    [300, '-05:00'],
    [570, '-09:30'],
  ])('writes a timezone offset of %i minutes as %s', (minutes, suffix) => {
    const date = new Date(2026, 10, 20, 9, 5, 7);
    vi.spyOn(date, 'getTimezoneOffset').mockReturnValue(minutes);

    expect(localIsoString(date)).toBe(`2026-11-20T09:05:07${suffix}`);
  });

  it('formats a datetime-local value and a local date', () => {
    const date = new Date(2026, 0, 3, 18, 4);

    expect(localDateTime(date)).toBe('2026-01-03T18:04');
    expect(localDate(date)).toBe('2026-01-03');
  });
});
