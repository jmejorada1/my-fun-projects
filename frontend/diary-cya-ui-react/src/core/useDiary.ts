import { useEffect, useMemo, useState } from 'react';
import { deleteAttachment } from '../api/attachments';
import { deletePost } from '../api/posts';
import { createPerson } from '../api/resources';
import { responsesByEntry } from '../diary/responses';
import { attachmentsByPost } from '../diary/screenshots';
import type { Person } from '../diary/timeline';
import { EMPTY_DIARY, loadDiary } from './diary';
import { messageOf } from './http';
import { useCurrentUser } from './session';

/** Loads the logged-in user's diary on mount, and keeps it in step with adds and deletes. */
export function useDiary() {
  const userId = useCurrentUser()?.id;
  const [diary, setDiary] = useState(EMPTY_DIARY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (userId === undefined) {
      return;
    }
    let active = true;
    loadDiary(userId)
      .then((loaded) => active && setDiary(loaded))
      .catch((err: unknown) => active && setLoadError(messageOf(err, 'Could not load the diary.')))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [userId]);

  const peopleById = useMemo(
    () => new Map(diary.people.map((p) => [p.id, p])) as ReadonlyMap<number, Person>,
    [diary.people],
  );

  const responsesOf = useMemo(() => responsesByEntry(diary.responses), [diary.responses]);

  const attachmentsOf = useMemo(() => attachmentsByPost(diary.attachments), [diary.attachments]);

  async function addPerson(displayName: string, contextId: number): Promise<Person> {
    const person = await createPerson(displayName, contextId);
    setDiary((d) => ({ ...d, people: [...d.people, person] }));
    return person;
  }

  async function deleteEntry(id: number): Promise<void> {
    await deletePost(id);
    setDiary((d) => ({ ...d, entries: d.entries.filter((e) => e.id !== id) }));
  }

  async function removeAttachment(id: number): Promise<void> {
    await deleteAttachment(id);
    setDiary((d) => ({ ...d, attachments: d.attachments.filter((a) => a.id !== id) }));
  }

  return {
    ...diary,
    peopleById,
    responsesOf,
    attachmentsOf,
    loading,
    loadError,
    addPerson,
    deleteEntry,
    removeAttachment,
  };
}
