/**
 * Screenshots attached to entries and responses (spec §4.5): the rules the
 * API enforces, checked early so a bad file is refused when it's picked.
 * Plain functions, no framework.
 */
import type { DiaryResponse } from './responses';

/** An attachment's metadata, as the posts API returns it. */
export interface Attachment {
  id: number;
  postId: number;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
}

/** 10 MB as the API counts it (MiB). */
export const MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024;
export const MAX_SCREENSHOTS = 10;
/** The bytes `imageTypeOf` needs to read. */
export const SIGNATURE_LENGTH = 12;
export const SCREENSHOT_TYPES = 'image/png,image/jpeg,image/webp';

export const NO_ATTACHMENTS: readonly Attachment[] = [];

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

/** PNG, JPEG or WebP from a file's first bytes, as the API decides it; null for anything else. */
export function imageTypeOf(head: Uint8Array): string | null {
  if (startsWith(head, 0, PNG)) {
    return 'image/png';
  }
  if (startsWith(head, 0, JPEG)) {
    return 'image/jpeg';
  }
  if (startsWith(head, 0, RIFF) && startsWith(head, 8, WEBP)) {
    return 'image/webp';
  }
  return null;
}

function startsWith(bytes: Uint8Array, offset: number, prefix: number[]): boolean {
  return prefix.every((byte, i) => bytes[offset + i] === byte);
}

/** Each post's attachments, oldest first, so they read in the order they were added. */
export function attachmentsByPost(
  attachments: readonly Attachment[],
): ReadonlyMap<number, readonly Attachment[]> {
  const byPost = new Map<number, Attachment[]>();
  const sorted = [...attachments].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id,
  );
  for (const attachment of sorted) {
    byPost.set(attachment.postId, [...(byPost.get(attachment.postId) ?? []), attachment]);
  }
  return byPost;
}

/** Screenshots on an entry and on its responses together. */
export function evidenceCount(
  entryId: number,
  responses: readonly DiaryResponse[],
  byPost: ReadonlyMap<number, readonly Attachment[]>,
): number {
  return [entryId, ...responses.map((r) => r.id)].reduce(
    (count, postId) => count + (byPost.get(postId)?.length ?? 0),
    0,
  );
}

/** "340 KB" or "2.4 MB", counted as the API counts its limit. */
export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
