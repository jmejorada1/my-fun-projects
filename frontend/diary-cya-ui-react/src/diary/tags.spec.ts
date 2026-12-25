import { describe, expect, it } from 'vitest';
import { diaryResponse } from '../test/fixtures';
import {
  addedGroups,
  entryTags,
  groupLabel,
  groupPalette,
  groupSign,
  lastGroups,
  responseTags,
  usedTags,
} from './tags';

describe('responseTags and entryTags', () => {
  it('gives each tag its group: starter tags their own, added ones as saved', () => {
    const data = diaryResponse(
      {},
      {
        tags: ['anger', 'stayed-calm', 'sulked'],
        tagGroups: { 'stayed-calm': 'self-control', sulked: 'neutral' },
      },
    ).data;

    expect(responseTags(data)).toEqual([
      { tag: 'anger', group: 'negative' },
      { tag: 'stayed-calm', group: 'self-control' },
      { tag: 'sulked', group: 'neutral' },
    ]);
  });

  it('lists an entry’s tags once per group, in the order first used', () => {
    const responses = [
      diaryResponse({ id: 1 }, { tags: ['anger', 'calm'], tagGroups: { calm: 'self-control' } }),
      diaryResponse({ id: 2 }, { tags: ['calm', 'anger'], tagGroups: { calm: 'positive' } }),
    ];

    expect(entryTags(responses)).toEqual([
      { tag: 'anger', group: 'negative' },
      { tag: 'calm', group: 'self-control' },
      { tag: 'calm', group: 'positive' },
    ]);
  });
});

describe('usedTags and addedGroups', () => {
  const responses = [
    diaryResponse({ id: 1 }, { tags: ['love', 'calm'], tagGroups: { calm: 'self-control' } }),
    diaryResponse({ id: 2 }, { tags: ['anger', 'walked'], tagGroups: { walked: 'avoiding' } }),
    diaryResponse({ id: 3 }, { tags: ['sulked'], tagGroups: { sulked: 'neutral' } }),
  ];

  it('lists every tag used, sorted', () => {
    expect(usedTags(responses)).toEqual(['anger', 'calm', 'love', 'sulked', 'walked']);
  });

  it('lists only the groups users added, sorted', () => {
    expect(addedGroups(responses)).toEqual(['avoiding', 'self-control']);
  });
});

describe('lastGroups', () => {
  it('keeps the group each added tag was last saved with', () => {
    const older = diaryResponse(
      { id: 5, updatedAt: '2026-11-20T10:00:00Z' },
      { tags: ['calm'], tagGroups: { calm: 'self-control' } },
    );
    const newer = diaryResponse(
      { id: 1, updatedAt: '2026-11-22T10:00:00Z' },
      { tags: ['calm'], tagGroups: { calm: 'positive' } },
    );

    expect(lastGroups([newer, older]).get('calm')).toBe('positive');
  });

  it('has no entry for a starter tag', () => {
    const response = diaryResponse({}, { tags: ['anger'], tagGroups: { anger: 'positive' } });

    expect(lastGroups([response]).has('anger')).toBe(false);
  });
});

describe('group display', () => {
  it('labels built-in groups and shows added ones by name', () => {
    expect(groupLabel('positive')).toBe('Positive');
    expect(groupLabel('neutral')).toBe('Neutral');
    expect(groupLabel('self-control')).toBe('self-control');
  });

  it('signs positive and negative only', () => {
    expect(groupSign('positive')).toBe('+');
    expect(groupSign('negative')).toBe('−');
    expect(groupSign('neutral')).toBeNull();
    expect(groupSign('self-control')).toBeNull();
  });

  it('gives built-in groups their own color, and an added group a fixed one by name', () => {
    expect(groupPalette('positive')).toBe('positive');
    expect(groupPalette('negative')).toBe('negative');
    expect(groupPalette('neutral')).toBe('neutral');
    const color = groupPalette('self-control');
    expect(['1', '2', '3', '4', '5', '6']).toContain(color);
    expect(groupPalette('self-control')).toBe(color);
  });

  it('spreads added groups over the palette', () => {
    const names = [
      'work',
      'home',
      'calm',
      'avoiding',
      'self-control',
      'boundaries',
      'listening',
      'humor',
    ];

    expect(new Set(names.map(groupPalette)).size).toBeGreaterThan(2);
  });
});
