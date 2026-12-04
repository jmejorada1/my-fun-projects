import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AppHttpError, errorInterceptor } from './error.interceptor';

describe('errorInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  function failWith(body: object | null, status: number, statusText = 'Error'): AppHttpError {
    let captured: unknown;
    http.get('/x').subscribe({ error: (err) => (captured = err) });
    httpMock.expectOne('/x').flush(body, { status, statusText });
    expect(captured).toBeInstanceOf(AppHttpError);
    return captured as AppHttpError;
  }

  it('uses the ProblemDetail detail as the message and keeps the status', () => {
    const err = failWith({ detail: 'AppUser not found', status: 404, title: 'Not Found' }, 404);

    expect(err.message).toBe('AppUser not found');
    expect(err.status).toBe(404);
  });

  it('carries field errors from a validation failure', () => {
    const err = failWith(
      { detail: 'Validation failed', errors: { email: 'must be a well-formed email address' } },
      400,
    );

    expect(err.fieldErrors).toEqual({ email: 'must be a well-formed email address' });
  });

  it('falls back to the status when the body has no detail', () => {
    const err = failWith(null, 500);

    expect(err.message).toBe('Request failed (500).');
    expect(err.fieldErrors).toBeUndefined();
  });

  it('explains a network failure, which has status 0', () => {
    let captured: unknown;
    http.get('/x').subscribe({ error: (err) => (captured = err) });
    httpMock.expectOne('/x').error(new ProgressEvent('error'), { status: 0 });

    expect((captured as AppHttpError).status).toBe(0);
    expect((captured as AppHttpError).message).toContain('Could not reach the server');
  });

  it('passes successful responses through untouched', () => {
    let body: unknown;
    http.get('/x').subscribe((res) => (body = res));
    httpMock.expectOne('/x').flush({ ok: true });

    expect(body).toEqual({ ok: true });
  });
});
