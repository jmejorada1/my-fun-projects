/** Timeline logic (spec §4.7): plain functions over loaded entries, no framework. */
import { type Category, type EntryData, type Outcome, localDate } from './diary-schema';
import { type DiaryResponse, type EntryStatus, NO_RESPONSES, entryStatus } from './responses';
import { type Attachment, evidenceCount } from './screenshots';

/** A context a person belongs to: one of the diary domain's resource categories. */
export interface Context {
  id: number;
  name: string;
  displayName: string;
}

export interface Person {
  id: number;
  displayName: string;
  context: Context;
}

/** A top-level diary post whose data parsed as an entry. */
export interface DiaryEntry {
  id: number;
  personId: number;
  bodyText: string;
  /** Recorded at: set by the server. */
  createdAt: string;
  /** When the current version was saved: createdAt until the first edit. */
  updatedAt: string;
  /** Starts at 1; each edit that changes something adds one. */
  revision: number;
  data: EntryData;
}

export interface TimelineFilters {
  personId: number | null;
  /** A context's name, matched against the primary person. */
  context: string | null;
  category: Category | null;
  /** A tag on any of the entry's responses. */
  tag: string | null;
  /** An outcome of any of the entry's responses. */
  outcome: Outcome | null;
  status: EntryStatus | null;
  /** Only entries with a screenshot, on the entry or on one of its responses. */
  evidence: boolean;
  /** Inclusive local dates, `YYYY-MM-DD`. */
  from: string | null;
  to: string | null;
  text: string;
}

export const NO_FILTERS: TimelineFilters = {
  personId: null,
  context: null,
  category: null,
  tag: null,
  outcome: null,
  status: null,
  evidence: false,
  from: null,
  to: null,
  text: '',
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days between when it happened and when it was recorded, or null under a day (A2). */
export function daysLate(entry: DiaryEntry): number | null {
  const days = Math.floor(
    (Date.parse(entry.createdAt) - Date.parse(entry.data.occurredAt)) / DAY_MS,
  );
  return days >= 1 ? days : null;
}

/** A quick note still missing its categories or setting (A4). */
export function needsDetails(entry: DiaryEntry): boolean {
  return entry.data.categories.length === 0 || entry.data.setting === undefined;
}

/** Everyone the entry mentions, in any role. */
export function peopleIn(entry: DiaryEntry): number[] {
  const { involvedIds, witnessIds, toldById } = entry.data;
  return [entry.personId, ...involvedIds, ...witnessIds, ...(toldById ? [toldById] : [])];
}

export function newestFirst(entries: DiaryEntry[]): DiaryEntry[] {
  return [...entries].sort(
    (a, b) => Date.parse(b.data.occurredAt) - Date.parse(a.data.occurredAt) || b.id - a.id,
  );
}

const NO_ATTACHMENTS_BY_POST: ReadonlyMap<number, readonly Attachment[]> = new Map();

/** Applies every set filter; they combine with AND. */
export function filterEntries(
  entries: DiaryEntry[],
  filters: TimelineFilters,
  people: ReadonlyMap<number, Person>,
  responses: ReadonlyMap<number, readonly DiaryResponse[]>,
  attachments: ReadonlyMap<number, readonly Attachment[]> = NO_ATTACHMENTS_BY_POST,
): DiaryEntry[] {
  const text = filters.text.trim().toLowerCase();
  return entries.filter((entry) => {
    const day = localDate(new Date(entry.data.occurredAt));
    const theirs = responses.get(entry.id) ?? NO_RESPONSES;
    return (
      (filters.personId === null || peopleIn(entry).includes(filters.personId)) &&
      (filters.context === null || people.get(entry.personId)?.context.name === filters.context) &&
      (filters.category === null || entry.data.categories.includes(filters.category)) &&
      (filters.tag === null || theirs.some((r) => r.data.tags.includes(filters.tag!))) &&
      (filters.outcome === null || theirs.some((r) => r.data.outcome === filters.outcome)) &&
      (filters.status === null || entryStatus(theirs) === filters.status) &&
      (!filters.evidence || evidenceCount(entry.id, theirs, attachments) > 0) &&
      (filters.from === null || day >= filters.from) &&
      (filters.to === null || day <= filters.to) &&
      (text === '' || searchableText(entry, theirs, people).includes(text))
    );
  });
}

function searchableText(
  entry: DiaryEntry,
  responses: readonly DiaryResponse[],
  people: ReadonlyMap<number, Person>,
): string {
  const { quotes, impact, feelings } = entry.data;
  const names = peopleIn(entry).map((id) => people.get(id)?.displayName ?? '');
  const said = responses.flatMap((r) => [
    r.bodyText,
    r.data.reportedTo ?? '',
    r.data.nextTime ?? '',
    ...r.data.tags,
  ]);
  return [entry.bodyText, ...quotes, impact ?? '', feelings ?? '', ...names, ...said]
    .join('\n')
    .toLowerCase();
}
