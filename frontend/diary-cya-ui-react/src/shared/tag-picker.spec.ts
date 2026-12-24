import { describe, expect, it } from 'vitest';
import {
  NO_TAGS,
  type TagSelection,
  addTypedTag,
  pickerSections,
  suggestedGroup,
  toggleTag,
} from './tag-picker';

const TEN: TagSelection = {
  tags: Array.from({ length: 10 }, (_, i) => `t${i}`),
  tagGroups: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`t${i}`, 'neutral'])),
};

describe('pickerSections', () => {
  it('shows each group apart: built-ins first with their starter tags, then added groups', () => {
    const sections = pickerSections(NO_TAGS, new Map([['stayed-calm', 'self-control']]));

    expect(sections.map((s) => s.group)).toEqual(['positive', 'negative', 'self-control']);
    expect(sections[0]!.tags).toContain('honesty');
    expect(sections[1]!.tags).toContain('anger');
    expect(sections[2]!.tags).toEqual(['stayed-calm']);
  });

  it('offers a tag used before in the group it was last saved with, and the response’s own', () => {
    const selection = { tags: ['sulked'], tagGroups: { sulked: 'neutral' } };

    const sections = pickerSections(selection, new Map([['walked-out', 'avoiding']]));

    expect(sections.find((s) => s.group === 'neutral')?.tags).toEqual(['sulked']);
    expect(sections.find((s) => s.group === 'avoiding')?.tags).toEqual(['walked-out']);
  });

  it('shows a picked tag in the group picked for it, not the one it was last saved with', () => {
    const selection = { tags: ['calm'], tagGroups: { calm: 'positive' } };

    const sections = pickerSections(selection, new Map([['calm', 'self-control']]));

    expect(sections.find((s) => s.group === 'positive')?.tags).toContain('calm');
    expect(sections.find((s) => s.group === 'self-control')).toBeUndefined();
  });
});

describe('toggleTag', () => {
  it('picks a starter tag without a group, and an added tag with its group', () => {
    const one = toggleTag(NO_TAGS, 'anger', 'negative', true);
    const two = toggleTag(one, 'calm', 'self-control', true);

    expect(two).toEqual({ tags: ['anger', 'calm'], tagGroups: { calm: 'self-control' } });
  });

  it('unpicks a tag and its group', () => {
    const selection = { tags: ['anger', 'calm'], tagGroups: { calm: 'self-control' } };

    expect(toggleTag(selection, 'calm', 'self-control', false)).toEqual({
      tags: ['anger'],
      tagGroups: {},
    });
  });

  it('does not pick a tag twice, or an eleventh', () => {
    const one = toggleTag(NO_TAGS, 'anger', 'negative', true);

    expect(toggleTag(one, 'anger', 'negative', true)).toBe(one);
    expect(toggleTag(TEN, 'love', 'positive', true)).toBe(TEN);
  });
});

describe('addTypedTag', () => {
  it('normalizes the tag and the new group’s name', () => {
    expect(addTypedTag(NO_TAGS, 'Stayed Calm!', 'Self Control')).toEqual({
      selection: { tags: ['stayed-calm'], tagGroups: { 'stayed-calm': 'self-control' } },
    });
  });

  it('keeps a typed starter tag in its own group, whatever group was chosen', () => {
    expect(addTypedTag(NO_TAGS, 'Anger', '')).toEqual({
      selection: { tags: ['anger'], tagGroups: {} },
    });
  });

  it('moves a picked tag to the newly chosen group', () => {
    const selection = { tags: ['calm', 'love'], tagGroups: { calm: 'neutral' } };

    expect(addTypedTag(selection, 'calm', 'positive')).toEqual({
      selection: { tags: ['love', 'calm'], tagGroups: { calm: 'positive' } },
    });
  });

  it.each<[string, TagSelection, string, string, string]>([
    ['a tag with nothing left', NO_TAGS, '!!!', 'neutral', 'at least one letter'],
    ['no group for an added tag', NO_TAGS, 'calm', '', 'Pick a group'],
    ['a group name with nothing left', NO_TAGS, 'calm', '???', 'Pick a group'],
    ['an eleventh tag', TEN, 'love', '', 'at most 10'],
  ])('refuses %s', (_, selection, typed, group, message) => {
    const result = addTypedTag(selection, typed, group);

    expect(result).toEqual({ error: expect.stringContaining(message) });
  });

  it('lets a full response move one of its own tags', () => {
    expect('selection' in addTypedTag(TEN, 't3', 'positive')).toBe(true);
  });
});

describe('suggestedGroup', () => {
  const last = new Map([['stayed-calm', 'self-control']]);

  it('suggests a starter tag’s group, and the group a tag was last saved with', () => {
    expect(suggestedGroup('Anger', last)).toBe('negative');
    expect(suggestedGroup('Stayed calm', last)).toBe('self-control');
  });

  it('suggests nothing for a tag never used', () => {
    expect(suggestedGroup('brand-new', last)).toBeNull();
  });
});
