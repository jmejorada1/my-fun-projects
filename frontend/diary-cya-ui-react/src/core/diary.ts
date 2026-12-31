import { listAllAttachmentsByUser } from '../api/attachments';
import { type PostResponse, listAllPostsByUser } from '../api/posts';
import { listAllPeople, listContexts } from '../api/resources';
import { parseData } from '../diary/diary-schema';
import type { DiaryResponse } from '../diary/responses';
import type { Attachment } from '../diary/screenshots';
import type { Context, DiaryEntry, Person } from '../diary/timeline';

/** The logged-in user's diary: people, contexts, entries, responses and screenshots, loaded together. */
export interface Diary {
  people: Person[];
  contexts: Context[];
  entries: DiaryEntry[];
  responses: DiaryResponse[];
  /** Metadata only; the bytes load when a screenshot is shown. */
  attachments: Attachment[];
  /** Entries and responses this version can't read, e.g. saved by a newer schemaVersion. */
  unreadableCount: number;
}

export const EMPTY_DIARY: Diary = {
  people: [],
  contexts: [],
  entries: [],
  responses: [],
  attachments: [],
  unreadableCount: 0,
};

export async function loadDiary(userId: number): Promise<Diary> {
  const [people, contexts, posts, attachments] = await Promise.all([
    listAllPeople(),
    listContexts(),
    listAllPostsByUser(userId),
    listAllAttachmentsByUser(userId),
  ]);
  return { people, contexts, attachments, ...toDiaryPosts(posts) };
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
