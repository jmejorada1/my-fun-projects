import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../core/api-config';
import { errorInterceptor } from '../core/error.interceptor';
import { Person } from '../diary/timeline';
import { WORK } from '../testing/fixtures';
import { ResourceService } from './resource.service';

const URL = `${API_BASE_URL}/resources`;
const conflict = { status: 409, statusText: 'Conflict' };
const resource = (id: number, displayName: string) => ({
  id,
  name: `n${id}`,
  displayName,
  category: WORK,
  postCount: 0,
});

describe('ResourceService', () => {
  let service: ResourceService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    service = TestBed.inject(ResourceService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('loads every page of people, 100 at a time, as Person', () => {
    let people: Person[] = [];
    service.listAll().subscribe((p) => (people = p));

    const first = httpMock.expectOne((r) => r.url === URL && r.params.get('page') === '0');
    expect(first.request.params.get('size')).toBe('100');
    expect(first.request.params.get('sort')).toBe('id');
    first.flush({ content: [resource(1, 'Alex')], number: 0, totalPages: 2 });
    httpMock
      .expectOne((r) => r.url === URL && r.params.get('page') === '1')
      .flush({ content: [resource(2, 'Sam')], number: 1, totalPages: 2 });

    expect(people).toEqual([
      { id: 1, displayName: 'Alex', context: WORK },
      { id: 2, displayName: 'Sam', context: WORK },
    ]);
  });

  it('lists the contexts', () => {
    let contexts: unknown;
    service.listContexts().subscribe((c) => (contexts = c));

    httpMock.expectOne(`${API_BASE_URL}/resource-categories`).flush([WORK]);

    expect(contexts).toEqual([WORK]);
  });

  it('creates a person with a slug name', () => {
    let person: Person | undefined;
    service.create('Alex Chen', WORK.id).subscribe((p) => (person = p));

    const req = httpMock.expectOne(URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ name: 'alex-chen', displayName: 'Alex Chen', categoryId: WORK.id });
    req.flush(resource(7, 'Alex Chen'));

    expect(person).toEqual({ id: 7, displayName: 'Alex Chen', context: WORK });
  });

  it('retries a slug conflict with -2, then -3', () => {
    let person: Person | undefined;
    service.create('Alex', WORK.id).subscribe((p) => (person = p));

    httpMock.expectOne((r) => r.body.name === 'alex').flush({ detail: 'taken' }, conflict);
    httpMock.expectOne((r) => r.body.name === 'alex-2').flush({ detail: 'taken' }, conflict);
    httpMock.expectOne((r) => r.body.name === 'alex-3').flush(resource(8, 'Alex'));

    expect(person?.id).toBe(8);
  });

  it('gives up after 20 conflicting names', () => {
    let error: { status?: number } | undefined;
    service.create('Alex', WORK.id).subscribe({ error: (e) => (error = e) });

    for (let n = 1; n <= 20; n++) {
      httpMock.expectOne(URL).flush({ detail: 'taken' }, conflict);
    }

    httpMock.expectNone(URL);
    expect(error?.status).toBe(409);
  });

  it('does not retry other errors', () => {
    let error: { status?: number } | undefined;
    service.create('Alex', WORK.id).subscribe({ error: (e) => (error = e) });

    httpMock.expectOne(URL).flush({ detail: 'bad' }, { status: 400, statusText: 'Bad Request' });

    httpMock.expectNone(URL);
    expect(error?.status).toBe(400);
  });
});
