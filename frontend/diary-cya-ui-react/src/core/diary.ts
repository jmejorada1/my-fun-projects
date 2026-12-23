import { type PostResponse, listAllPostsByUser } from '../api/posts';
import { listAllPeople, listContexts } from '../api/resources';
import { parseData } from '../diary/diary-schema';
import type { Context, DiaryEntry, Person } from '../diary/timeline';

/** The logged-in user's diary: people, contexts and entries, loaded together. */
export interface Diary {
  people: Person[];
  contexts: Context[];
  entries: DiaryEntry[];
  /** Entries this version can't read, e.g. saved by a newer schemaVersion. */
  unreadableCount: number;
}

export const EMPTY_DIARY: Diary = { people: [], contexts: [], entries: [], unreadableCount: 0 };

export async function loadDiary(userId: number): Promise<Diary> {
  const [people, contexts, posts] = await Promise.all([
    listAllPeople(),
    listContexts(),
    listAllPostsByUser(userId),
  ]);
  return { people, contexts, ...toEntries(posts) };
}

/** Top-level posts whose data is an entry. Replies and other kinds are skipped. */
export function toEntries(posts: PostResponse[]): Pick<Diary, 'entries' | 'unreadableCount'> {
  const entries: DiaryEntry[] = [];
  let unreadableCount = 0;
  for (const post of posts.filter((p) => p.parentPostId === null)) {
    const parsed = parseData(post.data);
    if (parsed.status === 'entry') {
      entries.push({
        id: post.id,
        personId: post.resourceId,
        bodyText: post.bodyText,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
        revision: post.revision,
        data: parsed.entry,
      });
    } else if (parsed.status === 'unreadable') {
      unreadableCount++;
    }
  }
  return { entries, unreadableCount };
}
