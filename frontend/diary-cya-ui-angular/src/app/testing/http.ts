import { HttpTestingController } from '@angular/common/http/testing';
import { API_BASE_URL } from '../core/api-config';
import { PostResponse } from '../api/post.service';
import { DiaryEntry, Person } from '../diary/timeline';
import { FAMILY, ME, WORK } from './fixtures';

/** Answers the three requests DiaryStore.load() makes, each as a single page. */
export function flushDiaryLoad(
  httpMock: HttpTestingController,
  people: Person[] = [],
  posts: PostResponse[] = [],
): void {
  httpMock
    .expectOne((r) => r.method === 'GET' && r.url === `${API_BASE_URL}/resources`)
    .flush({
      content: people.map((p) => ({ id: p.id, displayName: p.displayName, category: p.context })),
      number: 0,
      totalPages: 1,
    });
  httpMock.expectOne(`${API_BASE_URL}/resource-categories`).flush([WORK, FAMILY]);
  httpMock
    .expectOne((r) => r.url === `${API_BASE_URL}/users/${ME.id}/posts`)
    .flush({ content: posts, number: 0, totalPages: 1 });
}

export function toPost(entry: DiaryEntry): PostResponse {
  return {
    id: entry.id,
    resourceId: entry.personId,
    parentPostId: null,
    bodyText: entry.bodyText,
    data: entry.data,
    createdAt: entry.createdAt,
  };
}

/** Answers DiaryStore.load()'s paged requests, then fails the contexts request as if offline. */
export function failDiaryLoad(httpMock: HttpTestingController): void {
  const empty = { content: [], number: 0, totalPages: 0 };
  httpMock.expectOne((r) => r.url === `${API_BASE_URL}/resources`).flush(empty);
  httpMock.expectOne((r) => r.url === `${API_BASE_URL}/users/${ME.id}/posts`).flush(empty);
  httpMock
    .expectOne(`${API_BASE_URL}/resource-categories`)
    .error(new ProgressEvent('error'), { status: 0 });
}
