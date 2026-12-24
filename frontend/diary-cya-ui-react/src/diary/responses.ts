/**
 * Responses (spec §4.4, §4.7): my actions and reactions to an entry, its
 * status, and the lessons they hold. Plain functions, no framework.
 */
import {
  type Outcome,
  RESPONSE_STATUSES,
  type ResponseData,
  type ResponseStatus,
} from './diary-schema';
import type { DiaryEntry } from './timeline';

/** A reply to an entry whose data parsed as a response. */
export interface DiaryResponse {
  id: number;
  entryId: number;
  bodyText: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  data: ResponseData;
}

export const ENTRY_STATUSES = { open: 'Open', ...RESPONSE_STATUSES } as const;
export type EntryStatus = keyof typeof ENTRY_STATUSES;

export const NO_RESPONSES: readonly DiaryResponse[] = [];

/** Each entry's responses, oldest first by when I did them, so they read as a story. */
export function responsesByEntry(
  responses: DiaryResponse[],
): ReadonlyMap<number, readonly DiaryResponse[]> {
  const byEntry = new Map<number, DiaryResponse[]>();
  for (const response of [...responses].sort(byOccurredAt)) {
    byEntry.set(response.entryId, [...(byEntry.get(response.entryId) ?? []), response]);
  }
  return byEntry;
}

/** The status of the latest response that has one, by when I did it, else open. */
export function entryStatus(responses: readonly DiaryResponse[]): EntryStatus {
  const withStatus = responses.filter((r) => r.data.status !== undefined);
  const latest = [...withStatus].sort(byOccurredAt).at(-1);
  return latest?.data.status ?? 'open';
}

/** An outcome or "next time" note from an earlier response. */
export interface Lesson {
  responseId: number;
  entryId: number;
  occurredAt: string;
  bodyText: string;
  outcome?: Outcome;
  nextTime?: string;
}

export const LESSON_LIMIT = 5;

/**
 * The newest outcomes and "next time" notes from my responses to entries
 * where this person was primary or involved (spec §4.7, D8), and how many
 * there are in all.
 */
export function lessonsFor(
  personId: number,
  entries: DiaryEntry[],
  byEntry: ReadonlyMap<number, readonly DiaryResponse[]>,
): { lessons: Lesson[]; total: number } {
  const theirs = entries.filter(
    (e) => e.personId === personId || e.data.involvedIds.includes(personId),
  );
  const all = theirs
    .flatMap((entry) => byEntry.get(entry.id) ?? [])
    .filter((r) => r.data.outcome !== undefined || r.data.nextTime !== undefined)
    .sort(byOccurredAt)
    .reverse()
    .map(toLesson);
  return { lessons: all.slice(0, LESSON_LIMIT), total: all.length };
}

/** Whether a response's status asks who it went to. */
export function namesWhoItWentTo(status: ResponseStatus | undefined | null): boolean {
  return status === 'reported' || status === 'escalated';
}

function toLesson(response: DiaryResponse): Lesson {
  const { outcome, nextTime, occurredAt } = response.data;
  return {
    responseId: response.id,
    entryId: response.entryId,
    occurredAt,
    bodyText: response.bodyText,
    ...(outcome && { outcome }),
    ...(nextTime && { nextTime }),
  };
}

function byOccurredAt(a: DiaryResponse, b: DiaryResponse): number {
  return Date.parse(a.data.occurredAt) - Date.parse(b.data.occurredAt) || a.id - b.id;
}
