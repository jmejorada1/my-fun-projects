import { describe, expect, it } from 'vitest';
import { ALEX, MOM, SAM, diaryEntry, diaryResponse } from '../test/fixtures';
import {
  LESSON_LIMIT,
  entryStatus,
  lessonsFor,
  namesWhoItWentTo,
  responsesByEntry,
} from './responses';

describe('responsesByEntry', () => {
  it('groups responses by entry, oldest first by when I did them', () => {
    const late = diaryResponse({ id: 1, entryId: 5 }, { occurredAt: '2026-11-22T10:00:00Z' });
    const early = diaryResponse({ id: 2, entryId: 5 }, { occurredAt: '2026-11-21T10:00:00Z' });
    const other = diaryResponse({ id: 3, entryId: 6 });

    const byEntry = responsesByEntry([late, other, early]);

    expect(byEntry.get(5)?.map((r) => r.id)).toEqual([2, 1]);
    expect(byEntry.get(6)?.map((r) => r.id)).toEqual([3]);
    expect(byEntry.get(7)).toBeUndefined();
  });
});

describe('entryStatus', () => {
  it('is open with no responses, or none that has a status', () => {
    expect(entryStatus([])).toBe('open');
    expect(entryStatus([diaryResponse({}, { tags: ['anger'] })])).toBe('open');
  });

  it('comes from the latest response that has one, by occurredAt, not by save order', () => {
    const reported = diaryResponse(
      { id: 9 },
      { status: 'reported', occurredAt: '2026-11-25T10:00:00Z' },
    );
    const resolved = diaryResponse(
      { id: 1 },
      { status: 'resolved', occurredAt: '2026-11-24T10:00:00Z' },
    );
    const newerWithout = diaryResponse({ id: 3 }, { occurredAt: '2026-11-26T10:00:00Z' });

    expect(entryStatus([reported, resolved, newerWithout])).toBe('reported');
  });

  it('breaks a tie in occurredAt by the later post', () => {
    const at = '2026-11-25T10:00:00Z';
    const first = diaryResponse({ id: 1 }, { status: 'reported', occurredAt: at });
    const second = diaryResponse({ id: 2 }, { status: 'escalated', occurredAt: at });

    expect(entryStatus([second, first])).toBe('escalated');
  });
});

describe('lessonsFor', () => {
  const alexEntry = diaryEntry({ id: 1, personId: ALEX.id });
  const alexInvolved = diaryEntry({ id: 2, personId: MOM.id }, { involvedIds: [ALEX.id] });
  const alexWitness = diaryEntry({ id: 3, personId: SAM.id }, { witnessIds: [ALEX.id] });
  const entries = [alexEntry, alexInvolved, alexWitness];

  it('takes outcomes and notes from entries where the person was primary or involved', () => {
    const byEntry = responsesByEntry([
      diaryResponse(
        { id: 11, entryId: 1, bodyText: 'Snapped back' },
        { outcome: 'made-worse', occurredAt: '2026-11-10T10:00:00Z' },
      ),
      diaryResponse(
        { id: 21, entryId: 2 },
        { nextTime: 'Ask first', occurredAt: '2026-11-12T10:00:00Z' },
      ),
      diaryResponse({ id: 22, entryId: 2 }, { tags: ['anger'] }),
      diaryResponse({ id: 31, entryId: 3 }, { outcome: 'helped' }),
    ]);

    const { lessons, total } = lessonsFor(ALEX.id, entries, byEntry);

    expect(total).toBe(2);
    expect(lessons).toEqual([
      {
        responseId: 21,
        entryId: 2,
        occurredAt: '2026-11-12T10:00:00Z',
        bodyText: 'Raised it with my manager.',
        nextTime: 'Ask first',
      },
      {
        responseId: 11,
        entryId: 1,
        occurredAt: '2026-11-10T10:00:00Z',
        bodyText: 'Snapped back',
        outcome: 'made-worse',
      },
    ]);
  });

  it('keeps the newest five, and counts the rest', () => {
    const many = Array.from({ length: 7 }, (_, i) =>
      diaryResponse(
        { id: 100 + i, entryId: 1 },
        { outcome: 'helped', occurredAt: `2026-11-0${i + 1}T10:00:00Z` },
      ),
    );

    const { lessons, total } = lessonsFor(ALEX.id, entries, responsesByEntry(many));

    expect(total).toBe(7);
    expect(lessons).toHaveLength(LESSON_LIMIT);
    expect(lessons.map((l) => l.responseId)).toEqual([106, 105, 104, 103, 102]);
  });

  it('has nothing for a new person', () => {
    const byEntry = responsesByEntry([diaryResponse({ entryId: 1 }, { outcome: 'helped' })]);

    expect(lessonsFor(999, entries, byEntry)).toEqual({ lessons: [], total: 0 });
  });
});

describe('namesWhoItWentTo', () => {
  it('is true only for reported and escalated', () => {
    expect(namesWhoItWentTo('reported')).toBe(true);
    expect(namesWhoItWentTo('escalated')).toBe(true);
    expect(namesWhoItWentTo('resolved')).toBe(false);
    expect(namesWhoItWentTo(null)).toBe(false);
  });
});
