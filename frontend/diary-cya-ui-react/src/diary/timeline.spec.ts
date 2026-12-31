import { describe, expect, it } from 'vitest';
import { ALEX, MOM, SAM, attachment, diaryEntry, diaryResponse, peopleMap } from '../test/fixtures';
import { responsesByEntry } from './responses';
import { attachmentsByPost } from './screenshots';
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
  const responses = responsesByEntry([
    diaryResponse(
      { id: 11, entryId: 1, bodyText: 'Snapped back at them' },
      { tags: ['anger'], outcome: 'made-worse', occurredAt: '2026-11-10T10:05:00' },
    ),
    diaryResponse(
      { id: 12, entryId: 1, bodyText: 'Went to HR' },
      { status: 'reported', reportedTo: 'Priya in HR', occurredAt: '2026-11-11T09:00:00' },
    ),
    diaryResponse(
      { id: 13, entryId: 1 },
      { status: 'resolved', occurredAt: '2026-11-12T09:00:00', nextTime: 'Breathe first' },
    ),
    diaryResponse(
      { id: 21, entryId: 2 },
      { tags: ['honesty', 'anger'], outcome: 'helped', status: 'escalated' },
    ),
  ]);
  const ids = (f: Partial<TimelineFilters>) =>
    filterEntries(all, filters(f), people, responses).map((e) => e.id);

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

  it('matches a tag on any of the entry’s responses', () => {
    expect(ids({ tag: 'anger' })).toEqual([1, 2]);
    expect(ids({ tag: 'honesty' })).toEqual([2]);
    expect(ids({ tag: 'love' })).toEqual([]);
  });

  it('matches an outcome of any of the entry’s responses', () => {
    expect(ids({ outcome: 'made-worse' })).toEqual([1]);
    expect(ids({ outcome: 'helped' })).toEqual([2]);
    expect(ids({ outcome: 'no-change' })).toEqual([]);
  });

  it('matches the entry’s status, open when no response has one', () => {
    expect(ids({ status: 'resolved' })).toEqual([1]);
    expect(ids({ status: 'escalated' })).toEqual([2]);
    expect(ids({ status: 'open' })).toEqual([3]);
    expect(ids({ status: 'reported' })).toEqual([]);
  });

  it('searches responses too: what I did, who I told, next time and tags', () => {
    expect(ids({ text: 'snapped' })).toEqual([1]);
    expect(ids({ text: 'priya' })).toEqual([1]);
    expect(ids({ text: 'breathe' })).toEqual([1]);
    expect(ids({ text: 'honesty' })).toEqual([2]);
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

  it('combines the response filters with the others', () => {
    expect(ids({ tag: 'anger', outcome: 'helped' })).toEqual([2]);
    expect(ids({ tag: 'anger', category: 'devalued', status: 'resolved' })).toEqual([1]);
    expect(ids({ tag: 'anger', from: '2026-11-20' })).toEqual([2]);
    expect(ids({ outcome: 'made-worse', status: 'escalated' })).toEqual([]);
  });

  it('keeps only entries with a screenshot, on the entry or on a response', () => {
    const evidence = attachmentsByPost([
      attachment({ id: 1, postId: 3 }),
      attachment({ id: 2, postId: 11 }),
    ]);
    const withEvidence = (f: Partial<TimelineFilters>) =>
      filterEntries(all, filters(f), people, responses, evidence).map((e) => e.id);

    expect(withEvidence({ evidence: true })).toEqual([1, 3]);
    expect(withEvidence({ evidence: true, personId: MOM.id })).toEqual([3]);
    expect(withEvidence({ evidence: false })).toEqual([1, 2, 3]);
    expect(ids({ evidence: true })).toEqual([]);
  });

  it('does not crash on an entry whose person is unknown', () => {
    const orphan = diaryEntry({ id: 9, personId: 999 }, { occurredAt: '2026-11-11T00:00:00' });

    expect(
      filterEntries([orphan], filters({ context: 'work', text: 'x' }), people, new Map()),
    ).toEqual([]);
  });
});
