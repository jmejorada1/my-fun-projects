/**
 * The history of an entry or a response (spec §4.6, §4.7): its earlier
 * versions, newest first, each with what the edit that replaced it changed.
 */
import { parseData } from './diary-schema';
import { type DisplayField, type EntryContent, type NameOf, allEntryFields } from './entry-fields';
import { type ResponseContent, allResponseFields } from './response-fields';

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
   * replaced it isn't something this version of the app can read.
   */
  changes: FieldChange[] | null;
}

export function entryHistory(
  current: EntryContent,
  revisions: Revision[],
  name: NameOf,
): HistoryItem[] {
  return history(current, revisions, entryContentOf, (content) => allEntryFields(content, name));
}

export function responseHistory(current: ResponseContent, revisions: Revision[]): HistoryItem[] {
  return history(current, revisions, responseContentOf, allResponseFields);
}

/** The fields whose text differs between two versions of an entry, in display order. */
export function changedFields(
  before: EntryContent,
  after: EntryContent,
  name: NameOf,
): FieldChange[] {
  return changes(allEntryFields(before, name), allEntryFields(after, name));
}

/** `fields` must list every field, set or not, in a fixed order, so two versions line up. */
function history<T>(
  current: T,
  revisions: Revision[],
  read: (revision: Revision) => T | null,
  fields: (content: T) => DisplayField[],
): HistoryItem[] {
  const newestFirst = [...revisions].sort((a, b) => b.revisionNumber - a.revisionNumber);
  const contents = newestFirst.map(read);
  return newestFirst.map((revision, i) => {
    const before = contents[i] ?? null;
    const after = i === 0 ? current : (contents[i - 1] ?? null);
    return {
      revisionNumber: revision.revisionNumber,
      bodyText: revision.bodyText,
      createdAt: revision.createdAt,
      supersededAt: revision.supersededAt,
      changes: before && after ? changes(fields(before), fields(after)) : null,
    };
  });
}

function changes(before: DisplayField[], after: DisplayField[]): FieldChange[] {
  return before.flatMap((field, i) => {
    const next = after[i]!;
    return sameValues(field.values, next.values)
      ? []
      : [{ label: field.label, before: field.values, after: next.values }];
  });
}

function entryContentOf(revision: Revision): EntryContent | null {
  const parsed = parseData(revision.data);
  return parsed.status === 'entry' ? { bodyText: revision.bodyText, data: parsed.entry } : null;
}

function responseContentOf(revision: Revision): ResponseContent | null {
  const parsed = parseData(revision.data);
  return parsed.status === 'response'
    ? { bodyText: revision.bodyText, data: parsed.response }
    : null;
}

function sameValues(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}
