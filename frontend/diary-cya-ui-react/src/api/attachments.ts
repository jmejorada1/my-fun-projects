import { apiBlob, apiRequest } from '../core/http';
import type { Attachment } from '../diary/screenshots';
import { type Page, fetchAllPages, pageQuery } from './page';

/** Attaches a screenshot to a post. The API checks its type from its bytes and hashes them. */
export function uploadAttachment(postId: number, file: File): Promise<Attachment> {
  const form = new FormData();
  form.append('file', file, file.name);
  return apiRequest(`/posts/${postId}/attachments`, { method: 'POST', form });
}

/** The metadata of every screenshot the user attached, to any post. */
export function listAllAttachmentsByUser(userId: number): Promise<Attachment[]> {
  return fetchAllPages((page) =>
    apiRequest<Page<Attachment>>(`/users/${userId}/attachments?${pageQuery(page)}`),
  );
}

/** A screenshot's stored bytes, to show through a blob URL (react-security.md). */
export function fetchAttachmentContent(attachmentId: number): Promise<Blob> {
  return apiBlob(`/attachments/${attachmentId}/content`);
}

/** A soft delete: the bytes stay in the database. */
export function deleteAttachment(attachmentId: number): Promise<void> {
  return apiRequest(`/attachments/${attachmentId}`, { method: 'DELETE' });
}
