/**
 * Response tags and their groups (spec §4.4, Q19, Q20). A group exists
 * while any response uses it; there is no list of groups to manage.
 */
import {
  BUILT_IN_GROUPS,
  type BuiltInGroup,
  type ResponseData,
  isStarterTag,
  tagGroupOf,
} from './diary-schema';
import type { DiaryResponse } from './responses';

export interface TagUse {
  tag: string;
  group: string;
}

/** A built-in group's own color, or one of six for an added group. */
export type GroupPalette = BuiltInGroup | '1' | '2' | '3' | '4' | '5' | '6';

const ADDED_GROUP_COLORS = 6;

export function responseTags(data: ResponseData): TagUse[] {
  return data.tags.map((tag) => ({ tag, group: tagGroupOf(tag, data.tagGroups) }));
}

/** The tags on an entry's responses, each once per group, in the order first used. */
export function entryTags(responses: readonly DiaryResponse[]): TagUse[] {
  const seen = new Map<string, TagUse>();
  for (const use of responses.flatMap((r) => responseTags(r.data))) {
    seen.set(`${use.group}/${use.tag}`, seen.get(`${use.group}/${use.tag}`) ?? use);
  }
  return [...seen.values()];
}

/** Every tag on any response, sorted. */
export function usedTags(responses: readonly DiaryResponse[]): string[] {
  return [...new Set(responses.flatMap((r) => r.data.tags))].sort();
}

/** The groups users added, sorted. */
export function addedGroups(responses: readonly DiaryResponse[]): string[] {
  const groups = responses.flatMap((r) => Object.values(r.data.tagGroups));
  return [...new Set(groups)].filter((g) => !isBuiltInGroup(g)).sort();
}

/**
 * Each added tag's group as last saved, so reusing a tag suggests it. The
 * response saved most recently wins.
 */
export function lastGroups(responses: readonly DiaryResponse[]): ReadonlyMap<string, string> {
  const bySaved = [...responses].sort(
    (a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt) || a.id - b.id,
  );
  const groups = new Map<string, string>();
  for (const response of bySaved) {
    for (const [tag, group] of Object.entries(response.data.tagGroups)) {
      if (!isStarterTag(tag)) {
        groups.set(tag, group);
      }
    }
  }
  return groups;
}

export function isBuiltInGroup(group: string): group is BuiltInGroup {
  return Object.hasOwn(BUILT_IN_GROUPS, group);
}

export function groupLabel(group: string): string {
  return isBuiltInGroup(group) ? BUILT_IN_GROUPS[group] : group;
}

/** The sign a chip carries, so positive and negative never rely on color alone. */
export function groupSign(group: string): '+' | '−' | null {
  if (group === 'positive') {
    return '+';
  }
  return group === 'negative' ? '−' : null;
}

/** An added group's color comes from its name, so it never changes. */
export function groupPalette(group: string): GroupPalette {
  if (isBuiltInGroup(group)) {
    return group;
  }
  let hash = 0;
  for (const char of group) {
    hash = (hash * 31 + char.codePointAt(0)!) % 1_000_003;
  }
  return String((hash % ADDED_GROUP_COLORS) + 1) as GroupPalette;
}
