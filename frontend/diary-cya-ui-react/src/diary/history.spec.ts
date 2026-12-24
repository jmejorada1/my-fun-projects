import { describe, expect, it } from 'vitest';
import { entryData, responseData } from '../test/fixtures';
import { type Revision, changedFields, entryHistory, responseHistory } from './history';

const name = (id: number) => (id === 10 ? 'Alex Chen' : `Unknown person #${id}`);

function revision(revisionNumber: number, bodyText: string, data: unknown): Revision {
  return {
    revisionNumber,
    bodyText,
    data,
    createdAt: `2026-12-0${revisionNumber}T10:00:00Z`,
    supersededAt: `2026-12-0${revisionNumber + 1}T10:00:00Z`,
  };
}

describe('entryHistory', () => {
  const current = { bodyText: 'Third', data: entryData({ severity: 4, impact: 'Lost a day' }) };
  const second = revision(2, 'Second', entryData({ severity: 4 }));
  const first = revision(1, 'First', entryData({ severity: 2 }));

  it('lists earlier versions newest first, each with what the next edit changed', () => {
    const history = entryHistory(current, [first, second], name);

    expect(history.map((h) => h.revisionNumber)).toEqual([2, 1]);
    expect(history[0]!.changes).toEqual([
      { label: 'What happened', before: ['Second'], after: ['Third'] },
      { label: 'Impact', before: [], after: ['Lost a day'] },
    ]);
    expect(history[1]!.changes).toEqual([
      { label: 'What happened', before: ['First'], after: ['Second'] },
      { label: 'Severity', before: ['2/5'], after: ['4/5'] },
    ]);
    expect(history[1]).toMatchObject({
      bodyText: 'First',
      createdAt: first.createdAt,
      supersededAt: first.supersededAt,
    });
  });

  it('has no changes to show for a version this app cannot read, or the one before it', () => {
    const unreadable = revision(2, 'Newer kind', { kind: 'entry', schemaVersion: 2 });

    const history = entryHistory(current, [first, unreadable], name);

    expect(history[0]!.changes).toBeNull();
    expect(history[0]!.bodyText).toBe('Newer kind');
    expect(history[1]!.changes).toBeNull();
  });

  it('has no history for an entry never edited', () => {
    expect(entryHistory(current, [], name)).toEqual([]);
  });
});

describe('changedFields', () => {
  it('is empty when only something this app does not show changed', () => {
    const before = { bodyText: 'Same', data: entryData({ toldById: null }) };
    const after = { bodyText: 'Same', data: entryData() };

    expect(changedFields(before, after, name)).toEqual([]);
  });

  it('shows a field that was cleared', () => {
    const before = { bodyText: 'x', data: entryData({ involvedIds: [10] }) };
    const after = { bodyText: 'x', data: entryData() };

    expect(changedFields(before, after, name)).toEqual([
      { label: 'Others involved', before: ['Alex Chen'], after: [] },
    ]);
  });
});

describe('responseHistory', () => {
  it('shows the outcome and note an edit added, and the version without them', () => {
    const current = {
      bodyText: 'Snapped back',
      data: responseData({ tags: ['anger'], outcome: 'made-worse', nextTime: 'Wait a day' }),
    };
    const earlier = revision(1, 'Snapped back', responseData({ tags: ['anger'] }));

    const [item] = responseHistory(current, [earlier]);

    expect(item!.changes).toEqual([
      { label: 'Outcome', before: [], after: ['Made it worse'] },
      { label: 'Next time', before: [], after: ['Wait a day'] },
    ]);
  });

  it('compares tags with their groups', () => {
    const current = {
      bodyText: 'Left',
      data: responseData({ tags: ['walked-out'], tagGroups: { 'walked-out': 'avoiding' } }),
    };
    const earlier = revision(1, 'Left', responseData({ tags: ['anger'] }));

    expect(responseHistory(current, [earlier])[0]!.changes).toEqual([
      { label: 'Tags', before: ['anger (Negative)'], after: ['walked-out (avoiding)'] },
    ]);
  });

  it('cannot compare a version that is not a response', () => {
    const current = { bodyText: 'Now', data: responseData() };

    const [item] = responseHistory(current, [revision(1, 'Then', entryData())]);

    expect(item!.changes).toBeNull();
    expect(item!.bodyText).toBe('Then');
  });
});
