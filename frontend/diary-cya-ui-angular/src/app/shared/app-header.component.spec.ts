import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ME } from '../testing/fixtures';
import { AppHeaderComponent } from './app-header.component';

describe('AppHeaderComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(AuthService).setCurrentUser(ME);
  });

  afterEach(() => localStorage.clear());

  it('shows who is logged in and links to the timeline and the entry form', () => {
    const fixture = TestBed.createComponent(AppHeaderComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.username')!.textContent).toBe('me');
    expect(el.querySelector('a.title')!.getAttribute('href')).toBe('/');
    expect(el.querySelector('a.log-entry')!.getAttribute('href')).toBe('/entries/new');
  });

  it('logs out and goes to /login', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AppHeaderComponent);
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement).querySelector('button')!.click();

    expect(TestBed.inject(AuthService).currentUser()).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});
