import { describe, expect, it } from 'vitest';
import { ALEX, MOM, SAM, diaryEntry, peopleMap } from '../test/fixtures';
import {
  NO_FILTERS,
  type TimelineFilters,
  daysLate,
  filterEntries,
  needsDetails,
  newestFirst,
  peopleIn,
} from './timeline';

const people = peopleMap(ALEX, SAM, MOM);
const filters = (f: Partial<TimelineFilters>): TimelineFilters => ({ ...NO_FILTERS, ...f });

describe('daysLate', () => {
  it.each([
    ['2026-11-20T15:00:00Z', null],
    ['2026-11-21T14:29:59Z', null],
    ['2026-11-21T14:30:00Z', 1],
    ['2026-11-22T20:00:00Z', 2],
  ])('recorded at %s gives %s', (createdAt, expected) => {
    expect(daysLate(diaryEntry({ createdAt }, { occurredAt: '2026-11-20T14:30:00Z' }))).toBe(
      expected,
    );
  });

  it('is null when the entry was back-dated into the future', () => {
    expect(
      daysLate(
        diaryEntry({ createdAt: '2026-11-20T00:00:00Z' }, { occurredAt: '2026-11-25T00:00:00Z' }),
      ),
    ).toBeNull();
  });
});

describe('needsDetails', () => {
  it('is true without categories or without a setting', () => {
    expect(needsDetails(diaryEntry({}, { categories: [], setting: 'chat' }))).toBe(true);
    expect(needsDetails(diaryEntry({}, { categories: ['hostile'] }))).toBe(true);
    expect(needsDetails(diaryEntry({}, { categories: ['hostile'], setting: 'chat' }))).toBe(false);
  });
});

describe('peopleIn', () => {
  it('lists the primary person and every other role', () => {
    const entry = diaryEntry({}, { involvedIds: [SAM.id], witnessIds: [20], toldById: MOM.id });

    expect(peopleIn(entry)).toEqual([ALEX.id, SAM.id, 20, MOM.id]);
    expect(peopleIn(diaryEntry())).toEqual([ALEX.id]);
  });
});

describe('newestFirst', () => {
  it('sorts by when it happened, not when it was recorded, then by ID', () => {
    const older = diaryEntry(
      { id: 1, createdAt: '2026-11-30T00:00:00Z' },
      { occurredAt: '2026-11-01T00:00:00Z' },
    );
    const newer = diaryEntry(
      { id: 2, createdAt: '2026-11-02T00:00:00Z' },
      { occurredAt: '2026-11-02T00:00:00Z' },
    );
    const sameTime = diaryEntry({ id: 3 }, { occurredAt: '2026-11-02T00:00:00Z' });

    expect(newestFirst([older, newer, sameTime]).map((e) => e.id)).toEqual([3, 2, 1]);
  });
});

describe('filterEntries', () => {
  const alexChat = diaryEntry(
    { id: 1, bodyText: 'Dismissed my design in standup' },
    {
      occurredAt: '2026-11-10T10:00:00',
      setting: 'chat',
      categories: ['devalued'],
      witnessIds: [SAM.id],
    },
  );
  const alexHostile = diaryEntry(
    { id: 2, bodyText: 'Shouted at me' },
    { occurredAt: '2026-11-20T10:00:00', categories: ['hostile'], quotes: ['You never listen'] },
  );
  const momDinner = diaryEntry(
    { id: 3, personId: MOM.id, bodyText: 'Fine dinner' },
    { occurredAt: '2026-11-25T19:00:00', categories: ['positive'], feelings: 'Relieved' },
  );
  const all = [alexChat, alexHostile, momDinner];
  const ids = (f: Partial<TimelineFilters>) =>
    filterEntries(all, filters(f), people).map((e) => e.id);

  it('returns everything with no filters', () => {
    expect(ids({})).toEqual([1, 2, 3]);
  });

  it('matches a person in any role', () => {
    expect(ids({ personId: ALEX.id })).toEqual([1, 2]);
    expect(ids({ personId: SAM.id })).toEqual([1]);
  });

  it('matches the primary person’s context', () => {
    expect(ids({ context: 'family' })).toEqual([3]);
  });

  it('matches a category', () => {
    expect(ids({ category: 'hostile' })).toEqual([2]);
  });

  it('includes both ends of the date range', () => {
    expect(ids({ from: '2026-11-20', to: '2026-11-25' })).toEqual([2, 3]);
    expect(ids({ to: '2026-11-10' })).toEqual([1]);
  });

  it('searches body, quotes, feelings and names, ignoring case', () => {
    expect(ids({ text: 'STANDUP' })).toEqual([1]);
    expect(ids({ text: 'never listen' })).toEqual([2]);
    expect(ids({ text: 'relieved' })).toEqual([3]);
    expect(ids({ text: 'sam ortiz' })).toEqual([1]);
    expect(ids({ text: '   ' })).toEqual([1, 2, 3]);
  });

  it('combines filters with AND', () => {
    expect(ids({ personId: ALEX.id, context: 'work', category: 'devalued' })).toEqual([1]);
    expect(ids({ context: 'work', from: '2026-11-15', text: 'shouted' })).toEqual([2]);
    expect(ids({ context: 'family', category: 'hostile' })).toEqual([]);
  });

  it('does not crash on an entry whose person is unknown', () => {
    const orphan = diaryEntry({ id: 9, personId: 999 }, { occurredAt: '2026-11-11T00:00:00' });

    expect(filterEntries([orphan], filters({ context: 'work', text: 'x' }), people)).toEqual([]);
  });
});
