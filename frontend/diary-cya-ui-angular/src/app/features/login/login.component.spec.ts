import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { throwError } from 'rxjs';
import { UserService } from '../../api/user.service';
import { API_BASE_URL } from '../../core/api-config';
import { AuthService } from '../../core/auth.service';
import { errorInterceptor } from '../../core/error.interceptor';
import { LoginComponent } from './login.component';

const FIND_URL = (name: string) => `${API_BASE_URL}/dev/users/by-username/${name}`;
const REGISTER_URL = `${API_BASE_URL}/dev/users`;
const me = { id: 3, username: 'me', email: 'me@example.com' };
const notFound = { detail: "AppUser with username 'me' not found" };

describe('LoginComponent', () => {
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  function create() {
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  function lookUpMissingUser(component: LoginComponent) {
    component.username.setValue('me');
    component.submit();
    httpMock.expectOne(FIND_URL('me')).flush(notFound, { status: 404, statusText: 'Not Found' });
  }

  it('submits through the real form and logs in an existing user', () => {
    const { fixture, el } = create();
    const input = el.querySelector<HTMLInputElement>('#username')!;
    input.value = '  me ';
    input.dispatchEvent(new Event('input'));

    el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    httpMock.expectOne(FIND_URL('me')).flush(me);
    fixture.detectChanges();

    expect(TestBed.inject(AuthService).currentUser()).toEqual(me);
    expect(navigate).toHaveBeenCalledWith('/');
    expect(fixture.componentInstance.submitting()).toBe(false);
  });

  it('does not look up a blank username', () => {
    const { component } = create();

    component.submit();

    httpMock.expectNone(() => true);
    expect(component.username.touched).toBe(true);
  });

  it('ignores a second submit while one is in flight', () => {
    const { component } = create();
    component.username.setValue('me');

    component.submit();
    component.submit();

    httpMock.expectOne(FIND_URL('me')).flush(me);
  });

  it('offers to register when the username is unknown', () => {
    const { fixture, component, el } = create();

    lookUpMissingUser(component);
    fixture.detectChanges();

    expect(component.registering()).toBe(true);
    expect(component.errorMessage()).toBeNull();
    expect(el.querySelector('#email')).not.toBeNull();
    expect(el.textContent).toContain('No account is called “me” yet');
    expect(el.querySelector('button[type=submit]')!.textContent).toContain('Create account');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('registers with the email, then logs in', () => {
    const { component } = create();
    lookUpMissingUser(component);
    component.email.setValue('me@example.com');

    component.submit();

    const req = httpMock.expectOne(REGISTER_URL);
    expect(req.request.body).toEqual({ username: 'me', email: 'me@example.com' });
    req.flush(me);
    expect(TestBed.inject(AuthService).currentUser()).toEqual(me);
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('does not register without a valid email', () => {
    const { component } = create();
    lookUpMissingUser(component);
    component.email.setValue('not-an-email');

    component.submit();

    httpMock.expectNone(REGISTER_URL);
    expect(component.email.touched).toBe(true);
  });

  it('shows the server message when registering fails', () => {
    const { fixture, component, el } = create();
    lookUpMissingUser(component);
    component.email.setValue('me@example.com');

    component.submit();
    httpMock
      .expectOne(REGISTER_URL)
      .flush({ detail: 'Email already in use' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(el.querySelector('[role=alert]')!.textContent).toContain('Email already in use');
    expect(component.registering()).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows the error when the lookup fails for another reason', () => {
    const { component } = create();
    component.username.setValue('me');

    component.submit();
    httpMock.expectOne(FIND_URL('me')).error(new ProgressEvent('error'), { status: 0 });

    expect(component.registering()).toBe(false);
    expect(component.errorMessage()).toContain('Could not reach the server');
  });

  it('falls back to a generic message for a non-HTTP error', () => {
    const { component } = create();
    vi.spyOn(TestBed.inject(UserService), 'findByUsername').mockReturnValue(
      throwError(() => new Error('boom')),
    );
    component.username.setValue('me');

    component.submit();

    expect(component.errorMessage()).toBe('Login failed.');
    expect(component.submitting()).toBe(false);
  });

  it('goes back to signing in with "Use a different username", clearing the error', () => {
    const { fixture, component, el } = create();
    lookUpMissingUser(component);
    component.email.setValue('me@example.com');
    component.submit();
    httpMock
      .expectOne(REGISTER_URL)
      .flush({ detail: 'Email already in use' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    el.querySelector<HTMLButtonElement>('button.link')!.click();
    fixture.detectChanges();

    expect(component.registering()).toBe(false);
    expect(component.errorMessage()).toBeNull();
    expect(el.querySelector('#email')).toBeNull();
  });

  it('trims the username when registering too', () => {
    const { component } = create();
    component.username.setValue('  me ');
    component.submit();
    httpMock.expectOne(FIND_URL('me')).flush(notFound, { status: 404, statusText: 'Not Found' });
    component.email.setValue('me@example.com');

    component.submit();

    expect(httpMock.expectOne(REGISTER_URL).request.body.username).toBe('me');
  });

  it('falls back to a generic message when registering fails without an HTTP error', () => {
    const { component } = create();
    lookUpMissingUser(component);
    vi.spyOn(TestBed.inject(UserService), 'register').mockReturnValue(
      throwError(() => new Error('boom')),
    );
    component.email.setValue('me@example.com');

    component.submit();

    expect(component.errorMessage()).toBe('Registration failed.');
  });

  it('clears the previous error when submitting again', () => {
    const { component } = create();
    component.username.setValue('me');
    component.submit();
    httpMock.expectOne(FIND_URL('me')).error(new ProgressEvent('error'), { status: 0 });
    expect(component.errorMessage()).not.toBeNull();

    component.submit();

    expect(component.errorMessage()).toBeNull();
    expect(component.submitting()).toBe(true);
    httpMock.expectOne(FIND_URL('me')).flush(me);
  });

  it('renders a username containing markup as text', () => {
    const { fixture, component, el } = create();
    component.username.setValue('<img src=x onerror=alert(1)>');
    component.submit();
    httpMock
      .expectOne(FIND_URL('%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E'))
      .flush(notFound, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});
