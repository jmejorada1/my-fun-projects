import type { DiaryUser } from '../core/session';
import type { EntryData, ResponseData } from '../diary/diary-schema';
import type { DiaryResponse } from '../diary/responses';
import type { Attachment } from '../diary/screenshots';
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

export function responseData(overrides: Partial<ResponseData> = {}): ResponseData {
  return {
    schemaVersion: 1,
    kind: 'response',
    occurredAt: '2026-11-21T09:00:00-05:00',
    tags: [],
    tagGroups: {},
    ...overrides,
  };
}

export function diaryResponse(
  overrides: Partial<Omit<DiaryResponse, 'data'>> = {},
  data: Partial<ResponseData> = {},
): DiaryResponse {
  return {
    id: 101,
    entryId: 1,
    bodyText: 'Raised it with my manager.',
    createdAt: '2026-11-21T14:05:00Z',
    updatedAt: '2026-11-21T14:05:00Z',
    revision: 1,
    data: responseData(data),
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

/** A response as `GET /users/{id}/posts` returns it: a reply to its entry. */
export function replyJson(response: DiaryResponse, personId = ALEX.id) {
  return {
    id: response.id,
    resourceId: personId,
    parentPostId: response.entryId,
    bodyText: response.bodyText,
    data: response.data,
    createdAt: response.createdAt,
    updatedAt: response.updatedAt,
    revision: response.revision,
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

/** The four responses a diary page loads, in request order: people, contexts, posts, screenshots. */
export function diaryResponses({
  people = [ALEX, SAM, MOM],
  contexts = [WORK, FAMILY],
  posts = [] as unknown[],
  attachments = [] as Attachment[],
} = {}): Response[] {
  return [
    pageResponse(people.map(resourceJson)),
    jsonResponse(contexts),
    pageResponse(posts),
    pageResponse(attachments),
  ];
}

/** A screenshot's metadata, as the API returns it. */
export function attachment(overrides: Partial<Attachment> = {}): Attachment {
  return {
    id: 900,
    postId: 1,
    originalFilename: 'Screenshot 2026-11-20 at 2.31.07 PM.png',
    contentType: 'image/png',
    sizeBytes: 482_113,
    sha256: 'a3f1c2'.padEnd(64, '0'),
    createdAt: '2026-11-20T19:40:00Z',
    ...overrides,
  };
}

/** A PNG's signature and a little more: enough for the picker's type check. */
export function pngFile(name = 'shot.png', size = 64): File {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new File([bytes], name, { type: 'image/png' });
}
