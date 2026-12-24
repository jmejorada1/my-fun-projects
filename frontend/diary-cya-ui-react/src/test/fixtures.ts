import type { DiaryUser } from '../core/session';
import type { EntryData } from '../diary/diary-schema';
import type { Context, DiaryEntry, Person } from '../diary/timeline';
import { jsonResponse } from './fetch';

export const ALICE: DiaryUser = { id: 7, username: 'alice', email: 'alice@example.com' };

export const WORK: Context = { id: 1501, name: 'work', displayName: 'Work' };
export const FAMILY: Context = { id: 1551, name: 'family', displayName: 'Family' };

export const ALEX: Person = { id: 10, displayName: 'Alex Chen', context: WORK };
export const SAM: Person = { id: 11, displayName: 'Sam Ortiz', context: WORK };
export const MOM: Person = { id: 12, displayName: 'Mom', context: FAMILY };

export function entryData(overrides: Partial<EntryData> = {}): EntryData {
  return {
    schemaVersion: 1,
    kind: 'entry',
    occurredAt: '2026-11-20T14:30:00-05:00',
    categories: [],
    involvedIds: [],
    witnessIds: [],
    quotes: [],
    ...overrides,
  };
}

export function diaryEntry(
  overrides: Partial<Omit<DiaryEntry, 'data'>> = {},
  data: Partial<EntryData> = {},
): DiaryEntry {
  return {
    id: 1,
    personId: ALEX.id,
    bodyText: 'Rejected the caching PR in review.',
    createdAt: '2026-11-20T19:35:00Z',
    updatedAt: '2026-11-20T19:35:00Z',
    revision: 1,
    data: entryData(data),
    ...overrides,
  };
}

export function peopleMap(...people: Person[]): ReadonlyMap<number, Person> {
  return new Map(people.map((p) => [p.id, p]));
}

/** A Spring Data page as the posts API returns it. */
export function pageResponse(content: unknown[], number = 0, totalPages = 1): Response {
  return jsonResponse({ content, number, totalPages });
}

/** A person as `GET /resources` returns them. */
export function resourceJson(person: Person) {
  return {
    id: person.id,
    name: `n${person.id}`,
    displayName: person.displayName,
    category: person.context,
    postCount: 0,
  };
}

/** An entry as `GET /users/{id}/posts` returns it. */
export function postJson(entry: DiaryEntry) {
  return {
    id: entry.id,
    resourceId: entry.personId,
    parentPostId: null,
    bodyText: entry.bodyText,
    data: entry.data,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    revision: entry.revision,
  };
}

/** The three responses a diary page loads, in request order: people, contexts, posts. */
export function diaryResponses({
  people = [ALEX, SAM, MOM],
  contexts = [WORK, FAMILY],
  posts = [] as unknown[],
} = {}): Response[] {
  return [pageResponse(people.map(resourceJson)), jsonResponse(contexts), pageResponse(posts)];
}
