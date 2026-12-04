import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { TimelineComponent } from './timeline.component';

describe('TimelineComponent', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [TimelineComponent],
      providers: [provideRouter([])],
    }).compileComponents();
    TestBed.inject(AuthService).setCurrentUser({ id: 1, username: 'me', email: 'me@example.com' });
  });

  afterEach(() => localStorage.clear());

  it('shows who is logged in and an empty timeline', () => {
    const fixture = TestBed.createComponent(TimelineComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.toolbar')!.textContent).toContain('me');
    expect(el.querySelector('h1')!.textContent).toBe('Timeline');
    expect(el.textContent).toContain('No entries yet.');
  });

  it('logs out and goes to /login', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(TimelineComponent);
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement).querySelector('button')!.click();

    expect(TestBed.inject(AuthService).currentUser()).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});
