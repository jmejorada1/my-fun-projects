import { useEffect, useState } from 'react';
import { fetchAttachmentContent } from '../api/attachments';
import { messageOf } from '../core/http';

/** Loads a screenshot's bytes. An `<img>` can't send `X-Domain`, so they come through fetch. */
export function useAttachmentContent(attachmentId: number) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetchAttachmentContent(attachmentId)
      .then((loaded) => active && setBlob(loaded))
      .catch((err: unknown) => active && setError(messageOf(err, 'Could not load it.')));
    return () => {
      active = false;
    };
  }, [attachmentId]);
  return { blob, error };
}
