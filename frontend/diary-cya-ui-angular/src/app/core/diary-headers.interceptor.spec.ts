import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';
import { DIARY_DOMAIN, diaryHeadersInterceptor } from './diary-headers.interceptor';

describe('diaryHeadersInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([diaryHeadersInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('sends X-Domain: diary/cya and no X-User-Id when nobody is logged in', () => {
    http.get('/resources').subscribe();

    const req = httpMock.expectOne('/resources');
    expect(DIARY_DOMAIN).toBe('diary/cya');
    expect(req.request.headers.get('X-Domain')).toBe('diary/cya');
    expect(req.request.headers.has('X-User-Id')).toBe(false);
    req.flush([]);
  });

  it('adds X-User-Id once a user is logged in', () => {
    auth.setCurrentUser({ id: 42, username: 'me', email: 'me@example.com' });

    http.post('/posts', {}).subscribe();

    const req = httpMock.expectOne('/posts');
    expect(req.request.headers.get('X-Domain')).toBe('diary/cya');
    expect(req.request.headers.get('X-User-Id')).toBe('42');
    req.flush({});
  });

  it('stops sending X-User-Id after logout', () => {
    auth.setCurrentUser({ id: 42, username: 'me', email: 'me@example.com' });
    auth.logout();

    http.get('/resources').subscribe();

    const req = httpMock.expectOne('/resources');
    expect(req.request.headers.has('X-User-Id')).toBe(false);
    req.flush([]);
  });
});
