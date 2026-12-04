import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../core/api-config';
import { UserService } from './user.service';

describe('UserService', () => {
  let service: UserService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(UserService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('finds a user by username, URL-encoding it', () => {
    let found: unknown;
    service.findByUsername('a b/c').subscribe((user) => (found = user));

    const req = httpMock.expectOne(`${API_BASE_URL}/dev/users/by-username/a%20b%2Fc`);
    expect(req.request.method).toBe('GET');
    req.flush({ id: 1, username: 'a b/c', email: 'x@example.com' });

    expect(found).toEqual({ id: 1, username: 'a b/c', email: 'x@example.com' });
  });

  it('registers with the username and email', () => {
    service.register('me', 'me@example.com').subscribe();

    const req = httpMock.expectOne(`${API_BASE_URL}/dev/users`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ username: 'me', email: 'me@example.com' });
    req.flush({ id: 2, username: 'me', email: 'me@example.com' });
  });
});
