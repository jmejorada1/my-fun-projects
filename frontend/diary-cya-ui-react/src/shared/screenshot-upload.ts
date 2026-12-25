import { uploadAttachment } from '../api/attachments';
import { messageOf } from '../core/http';

/** Screenshots a saved post doesn't have yet, because an upload failed. */
export interface UnsavedScreenshots {
  postId: number;
  files: readonly File[];
  error: string;
}

/**
 * Uploads in order, stopping at the first failure. Returns what's left to
 * retry, with the failure's message, or null once all are attached.
 */
export async function uploadScreenshots(
  postId: number,
  files: readonly File[],
): Promise<UnsavedScreenshots | null> {
  for (const [i, file] of files.entries()) {
    try {
      await uploadAttachment(postId, file);
    } catch (err) {
      return {
        postId,
        files: files.slice(i),
        error: messageOf(err, 'Could not upload it.'),
      };
    }
  }
  return null;
}
