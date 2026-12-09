import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiConfigService } from '../core/api-config';
import { MAX_PAGE_SIZE, Page, fetchAllPages } from './page';

/** The fields of the posts API's PostResponse that the diary reads. */
export interface PostResponse {
  id: number;
  resourceId: number;
  parentPostId: number | null;
  bodyText: string;
  data: unknown;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class PostService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(ApiConfigService);

  /** Every post by the user, top-level and replies, oldest first. */
  listAllByUser(userId: number): Observable<PostResponse[]> {
    const url = `${this.apiConfig.baseUrl()}/users/${userId}/posts`;
    return fetchAllPages((page) =>
      this.http.get<Page<PostResponse>>(url, {
        params: { page, size: MAX_PAGE_SIZE, sort: 'id' },
      }),
    );
  }

  createTopLevel(
    resourceId: number,
    userId: number,
    bodyText: string,
    data: object,
  ): Observable<PostResponse> {
    return this.http.post<PostResponse>(
      `${this.apiConfig.baseUrl()}/resources/${resourceId}/posts`,
      { userId, bodyText, data },
    );
  }

  /** A soft delete; the API also hides the post's replies. X-User-Id comes from the interceptor. */
  delete(postId: number): Observable<void> {
    return this.http
      .delete(`${this.apiConfig.baseUrl()}/posts/${postId}`)
      .pipe(map(() => undefined));
  }
}
