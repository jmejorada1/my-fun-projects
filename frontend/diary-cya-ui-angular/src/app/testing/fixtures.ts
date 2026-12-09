import { EntryData } from '../diary/diary-schema';
import { Context, DiaryEntry, Person } from '../diary/timeline';

export const WORK: Context = { id: 1501, name: 'work', displayName: 'Work' };
export const FAMILY: Context = { id: 1551, name: 'family', displayName: 'Family' };

export const ALEX: Person = { id: 10, displayName: 'Alex Chen', context: WORK };
export const SAM: Person = { id: 11, displayName: 'Sam Ortiz', context: WORK };
export const MOM: Person = { id: 12, displayName: 'Mom', context: FAMILY };

export const ME = { id: 552, username: 'me', email: 'me@example.com' };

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

export function diaryEntry(overrides: Partial<Omit<DiaryEntry, 'data'>> = {}, data: Partial<EntryData> = {}): DiaryEntry {
  return {
    id: 1,
    personId: ALEX.id,
    bodyText: 'Rejected the caching PR in review.',
    createdAt: '2026-11-20T19:35:00Z',
    data: entryData(data),
    ...overrides,
  };
}

export function peopleMap(...people: Person[]): ReadonlyMap<number, Person> {
  return new Map(people.map((p) => [p.id, p]));
}
