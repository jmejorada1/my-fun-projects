import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppComponent } from './app.component';
import { appConfig } from './app.config';
import { routes } from './app.routes';
import { AuthService } from './core/auth.service';
import { AppHttpError } from './core/error.interceptor';

describe('app routes', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => localStorage.clear());

  it('renders the login screen when nobody is logged in', async () => {
    const harness = await RouterTestingHarness.create('/');

    expect(harness.routeNativeElement!.querySelector('h1')!.textContent).toBe('CYA Diary');
    expect(harness.routeNativeElement!.querySelector('#username')).not.toBeNull();
  });

  it('shows the timeline as home once logged in', async () => {
    TestBed.inject(AuthService).setCurrentUser({ id: 1, username: 'me', email: 'me@example.com' });

    const harness = await RouterTestingHarness.create('/');

    expect(harness.routeNativeElement!.querySelector('h1')!.textContent).toBe('Timeline');
  });

  it('the real app config renders the login screen and wires both interceptors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ apiBaseUrl: 'http://api.test' })));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(AppComponent);
    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();

    let error: unknown;
    TestBed.inject(HttpClient).get('http://api.test/x').subscribe({ error: (e) => (error = e) });
    const req = TestBed.inject(HttpTestingController).expectOne('http://api.test/x');
    req.flush({ detail: 'nope' }, { status: 400, statusText: 'Bad Request' });

    expect((fixture.nativeElement as HTMLElement).querySelector('#username')).not.toBeNull();
    expect(req.request.headers.get('X-Domain')).toBe('diary/cya');
    expect(error).toBeInstanceOf(AppHttpError);
    vi.unstubAllGlobals();
  });

  it('sends unknown paths home', async () => {
    TestBed.inject(AuthService).setCurrentUser({ id: 1, username: 'me', email: 'me@example.com' });

    const harness = await RouterTestingHarness.create('/no-such-page');

    expect(harness.routeNativeElement!.querySelector('h1')!.textContent).toBe('Timeline');
  });
});
