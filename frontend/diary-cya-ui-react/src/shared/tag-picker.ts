/** The tag picker's logic (spec §4.4, Q19): what it offers, and picking or adding a tag. */
import {
  BUILT_IN_GROUPS,
  MAX_TAGS,
  STARTER_TAGS,
  isStarterTag,
  normalizeTag,
  tagGroupOf,
} from '../diary/diary-schema';

/** The tags picked for one response, and the group of each added one. */
export interface TagSelection {
  tags: string[];
  tagGroups: Record<string, string>;
}

export const NO_TAGS: TagSelection = { tags: [], tagGroups: {} };

/** One group of the picker, and the tags it offers. */
export interface PickerSection {
  group: string;
  tags: string[];
}

/**
 * Every group with a tag to offer: the built-in groups first, then the added
 * ones by name. Starter tags, tags used before (in the group they were last
 * saved with) and this response's own tags.
 */
export function pickerSections(
  selection: TagSelection,
  lastGroups: ReadonlyMap<string, string>,
): PickerSection[] {
  const offered = new Map<string, string>(Object.entries(STARTER_TAGS));
  for (const [tag, group] of lastGroups) {
    offered.set(tag, group);
  }
  for (const tag of selection.tags) {
    offered.set(tag, tagGroupOf(tag, selection.tagGroups));
  }
  const byGroup = new Map<string, string[]>();
  for (const [tag, group] of offered) {
    byGroup.set(group, [...(byGroup.get(group) ?? []), tag]);
  }
  const added = [...byGroup.keys()].filter((g) => !Object.hasOwn(BUILT_IN_GROUPS, g)).sort();
  return [...Object.keys(BUILT_IN_GROUPS), ...added]
    .filter((group) => byGroup.has(group))
    .map((group) => ({ group, tags: starterFirst(byGroup.get(group)!) }));
}

/** Picks or unpicks a tag the picker offers. An added tag keeps the group it was offered in. */
export function toggleTag(
  selection: TagSelection,
  tag: string,
  group: string,
  picked: boolean,
): TagSelection {
  if (!picked) {
    const { [tag]: _removed, ...tagGroups } = selection.tagGroups;
    return { tags: selection.tags.filter((t) => t !== tag), tagGroups };
  }
  if (selection.tags.includes(tag) || selection.tags.length >= MAX_TAGS) {
    return selection;
  }
  return withTag(selection, tag, group);
}

/**
 * Adds a typed tag in the chosen group, or moves it there if it's already
 * picked. A starter tag always goes in its own group. Returns an error to
 * show instead when it can't.
 */
export function addTypedTag(
  selection: TagSelection,
  typed: string,
  group: string,
): { selection: TagSelection } | { error: string } {
  const tag = normalizeTag(typed);
  if (tag === '') {
    return { error: 'Type a tag with at least one letter or digit.' };
  }
  if (!selection.tags.includes(tag) && selection.tags.length >= MAX_TAGS) {
    return { error: `A response can have at most ${MAX_TAGS} tags.` };
  }
  const normalizedGroup = normalizeTag(group);
  if (!isStarterTag(tag) && normalizedGroup === '') {
    return { error: 'Pick a group for this tag, or name a new one.' };
  }
  const others = { ...selection, tags: selection.tags.filter((t) => t !== tag) };
  return { selection: withTag(others, tag, normalizedGroup) };
}

/** The group to suggest for a typed tag: a starter tag's own, or the one it was last saved with. */
export function suggestedGroup(
  typed: string,
  lastGroups: ReadonlyMap<string, string>,
): string | null {
  const tag = normalizeTag(typed);
  return isStarterTag(tag) ? tagGroupOf(tag, {}) : (lastGroups.get(tag) ?? null);
}

function withTag(selection: TagSelection, tag: string, group: string): TagSelection {
  const tags = [...selection.tags, tag];
  return isStarterTag(tag)
    ? { tags, tagGroups: selection.tagGroups }
    : { tags, tagGroups: { ...selection.tagGroups, [tag]: group } };
}

function starterFirst(tags: string[]): string[] {
  const starters = tags.filter(isStarterTag);
  const added = tags.filter((t) => !isStarterTag(t)).sort();
  return [...starters, ...added];
}
