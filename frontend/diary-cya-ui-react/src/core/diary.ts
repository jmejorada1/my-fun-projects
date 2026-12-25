import { type PostResponse, listAllPostsByUser } from '../api/posts';
import { listAllPeople, listContexts } from '../api/resources';
import { parseData } from '../diary/diary-schema';
import type { DiaryResponse } from '../diary/responses';
import type { Context, DiaryEntry, Person } from '../diary/timeline';

/** The logged-in user's diary: people, contexts, entries and responses, loaded together. */
export interface Diary {
  people: Person[];
  contexts: Context[];
  entries: DiaryEntry[];
  responses: DiaryResponse[];
  /** Entries and responses this version can't read, e.g. saved by a newer schemaVersion. */
  unreadableCount: number;
}

export const EMPTY_DIARY: Diary = {
  people: [],
  contexts: [],
  entries: [],
  responses: [],
  unreadableCount: 0,
};

export async function loadDiary(userId: number): Promise<Diary> {
  const [people, contexts, posts] = await Promise.all([
    listAllPeople(),
    listContexts(),
    listAllPostsByUser(userId),
  ]);
  return { people, contexts, ...toDiaryPosts(posts) };
}

type DiaryPosts = Pick<Diary, 'entries' | 'responses' | 'unreadableCount'>;

/**
 * Top-level posts whose data is an entry, and replies to them whose data is
 * a response. Other kinds are skipped.
 */
export function toDiaryPosts(posts: PostResponse[]): DiaryPosts {
  const entries: DiaryEntry[] = [];
  const replies: DiaryResponse[] = [];
  let unreadableCount = 0;
  for (const post of posts) {
    const parsed = parseData(post.data);
    const version = {
      id: post.id,
      bodyText: post.bodyText,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
      revision: post.revision,
    };
    if (parsed.status === 'unreadable') {
      unreadableCount++;
    } else if (parsed.status === 'entry' && post.parentPostId === null) {
      entries.push({ ...version, personId: post.resourceId, data: parsed.entry });
    } else if (parsed.status === 'response' && post.parentPostId !== null) {
      replies.push({ ...version, entryId: post.parentPostId, data: parsed.response });
    }
  }
  const entryIds = new Set(entries.map((e) => e.id));
  const responses = replies.filter((r) => entryIds.has(r.entryId));
  return { entries, responses, unreadableCount };
}
