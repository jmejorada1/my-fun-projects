import { useEffect, useState } from 'react';
import { listRevisions } from '../../api/posts';
import { messageOf } from '../../core/http';
import type { Revision } from '../../diary/history';

/** Loads a post's earlier versions. `postId` null loads nothing, e.g. for an entry never edited. */
export function useRevisions(postId: number | null) {
  const [revisions, setRevisions] = useState<Revision[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (postId === null) {
      return;
    }
    let active = true;
    listRevisions(postId)
      .then((loaded) => active && setRevisions(loaded))
      .catch((err: unknown) => active && setError(messageOf(err, 'Could not load the history.')));
    return () => {
      active = false;
    };
  }, [postId]);

  return { revisions, error };
}
