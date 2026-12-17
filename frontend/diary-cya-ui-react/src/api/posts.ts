import { apiRequest } from '../core/http';
import { type Page, fetchAllPages, pageQuery } from './page';

/** The fields of the posts API's PostResponse that the diary reads. */
export interface PostResponse {
  id: number;
  resourceId: number;
  parentPostId: number | null;
  bodyText: string;
  data: unknown;
  createdAt: string;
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

/** A soft delete; the API also hides the post's replies. */
export function deletePost(postId: number): Promise<void> {
  return apiRequest(`/posts/${postId}`, { method: 'DELETE' });
}
