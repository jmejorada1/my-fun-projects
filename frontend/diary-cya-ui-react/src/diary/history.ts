/**
 * An entry's history (spec §4.6, §4.7): its earlier versions, newest
 * first, each with what the edit that replaced it changed.
 */
import { parseData } from './diary-schema';
import { type EntryContent, type NameOf, allEntryFields } from './entry-fields';

/** An earlier version as the posts API returns it (`GET /posts/{id}/revisions`). */
export interface Revision {
  revisionNumber: number;
  bodyText: string;
  data: unknown;
  /** When this version became current. */
  createdAt: string;
  /** When an edit replaced it. */
  supersededAt: string;
}

export interface FieldChange {
  label: string;
  /** Empty when the field wasn't set. */
  before: string[];
  after: string[];
}

export interface HistoryItem {
  revisionNumber: number;
  bodyText: string;
  createdAt: string;
  supersededAt: string;
  /**
   * What the next edit changed, or null when this version or the one that
   * replaced it isn't an entry this version of the app can read.
   */
  changes: FieldChange[] | null;
}

export function entryHistory(
  current: EntryContent,
  revisions: Revision[],
  name: NameOf,
): HistoryItem[] {
  const newestFirst = [...revisions].sort((a, b) => b.revisionNumber - a.revisionNumber);
  const contents = newestFirst.map(contentOf);
  return newestFirst.map((revision, i) => {
    const before = contents[i] ?? null;
    const after = i === 0 ? current : (contents[i - 1] ?? null);
    return {
      revisionNumber: revision.revisionNumber,
      bodyText: revision.bodyText,
      createdAt: revision.createdAt,
      supersededAt: revision.supersededAt,
      changes: before && after ? changedFields(before, after, name) : null,
    };
  });
}

/** The fields whose text differs between two versions, in display order. */
export function changedFields(
  before: EntryContent,
  after: EntryContent,
  name: NameOf,
): FieldChange[] {
  const afterFields = allEntryFields(after, name);
  return allEntryFields(before, name).flatMap((field, i) => {
    const next = afterFields[i]!;
    return sameValues(field.values, next.values)
      ? []
      : [{ label: field.label, before: field.values, after: next.values }];
  });
}

function contentOf(revision: Revision): EntryContent | null {
  const parsed = parseData(revision.data);
  return parsed.status === 'entry' ? { bodyText: revision.bodyText, data: parsed.entry } : null;
}

function sameValues(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}
