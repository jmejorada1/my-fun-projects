import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../core/api-config';
import { PostResponse, PostService } from './post.service';

describe('PostService', () => {
  let service: PostService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PostService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('loads every page of the user’s posts', () => {
    const url = `${API_BASE_URL}/users/5/posts`;
    let posts: PostResponse[] = [];
    service.listAllByUser(5).subscribe((p) => (posts = p));

    const first = httpMock.expectOne((r) => r.url === url && r.params.get('page') === '0');
    expect(first.request.params.get('size')).toBe('100');
    expect(first.request.params.get('sort')).toBe('id');
    first.flush({ content: [{ id: 1 }], number: 0, totalPages: 2 });
    httpMock
      .expectOne((r) => r.url === url && r.params.get('page') === '1')
      .flush({ content: [{ id: 2 }], number: 1, totalPages: 2 });

    expect(posts.map((p) => p.id)).toEqual([1, 2]);
  });

  it('creates a top-level post on the person', () => {
    service.createTopLevel(10, 5, 'What happened', { kind: 'entry' }).subscribe();

    const req = httpMock.expectOne(`${API_BASE_URL}/resources/10/posts`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ userId: 5, bodyText: 'What happened', data: { kind: 'entry' } });
    req.flush({ id: 1 });
  });

  it('deletes a post', () => {
    let done = false;
    service.delete(3).subscribe(() => (done = true));

    const req = httpMock.expectOne(`${API_BASE_URL}/posts/3`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });

    expect(done).toBe(true);
  });
});
