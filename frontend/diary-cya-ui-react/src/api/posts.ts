import { apiRequest } from '../core/http';
import type { Revision } from '../diary/history';
import { type Page, fetchAllPages, pageQuery } from './page';

/** The fields of the posts API's PostResponse that the diary reads. */
export interface PostResponse {
  id: number;
  resourceId: number;
  parentPostId: number | null;
  bodyText: string;
  data: unknown;
  createdAt: string;
  updatedAt: string;
  revision: number;
}

/** Every post by the user, top-level and replies. */
export function listAllPostsByUser(userId: number): Promise<PostResponse[]> {
  return fetchAllPages((page) =>
    apiRequest<Page<PostResponse>>(`/users/${userId}/posts?${pageQuery(page)}`),
  );
}

export function createTopLevelPost(
  resourceId: number,
  userId: number,
  bodyText: string,
  data: object,
): Promise<PostResponse> {
  return apiRequest(`/resources/${resourceId}/posts`, {
    method: 'POST',
    body: { userId, bodyText, data },
  });
}

/** A reply to a post: in the diary, a response to an entry. */
export function createReply(
  parentPostId: number,
  userId: number,
  bodyText: string,
  data: object,
): Promise<PostResponse> {
  return apiRequest(`/posts/${parentPostId}/replies`, {
    method: 'POST',
    body: { userId, bodyText, data },
  });
}

/**
 * An edit. `data` replaces the post's whole data, so send all of it. The API
 * keeps the version it replaces, unless nothing changed.
 */
export function updatePost(
  postId: number,
  userId: number,
  bodyText: string,
  data: object,
): Promise<PostResponse> {
  return apiRequest(`/posts/${postId}`, { method: 'PATCH', body: { userId, bodyText, data } });
}

/** A post's earlier versions, newest first. */
export function listRevisions(postId: number): Promise<Revision[]> {
  return apiRequest(`/posts/${postId}/revisions`);
}

/** A soft delete; the API also hides the post's replies. */
export function deletePost(postId: number): Promise<void> {
  return apiRequest(`/posts/${postId}`, { method: 'DELETE' });
}
