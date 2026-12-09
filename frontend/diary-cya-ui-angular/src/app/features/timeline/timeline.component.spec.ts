import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_BASE_URL } from '../../core/api-config';
import { AuthService } from '../../core/auth.service';
import { errorInterceptor } from '../../core/error.interceptor';
import { ALEX, ME, MOM, SAM, diaryEntry } from '../../testing/fixtures';
import { failDiaryLoad, flushDiaryLoad, toPost } from '../../testing/http';
import { DELETE_WARNING, TimelineComponent } from './timeline.component';

const older = diaryEntry(
  { id: 1, bodyText: 'Dismissed my design' },
  { occurredAt: '2026-11-10T10:00:00', categories: ['devalued'], setting: 'meeting' },
);
const newer = diaryEntry(
  { id: 2, bodyText: 'Shouted in standup' },
  { occurredAt: '2026-11-20T10:00:00', categories: ['hostile'], witnessIds: [SAM.id] },
);
const family = diaryEntry(
  { id: 3, personId: MOM.id, bodyText: 'Good dinner' },
  { occurredAt: '2026-11-15T19:00:00', categories: ['positive'] },
);

describe('TimelineComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    TestBed.inject(AuthService).setCurrentUser(ME);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  function create(entries = [older, newer, family], extraPosts: ReturnType<typeof toPost>[] = []) {
    const fixture = TestBed.createComponent(TimelineComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Loading…');
    flushDiaryLoad(httpMock, [ALEX, SAM, MOM], [...entries.map(toPost), ...extraPosts]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const shown = () => [...el.querySelectorAll('.body')].map((b) => b.textContent);
    return { fixture, component: fixture.componentInstance, el, shown };
  }

  it('lists entries newest first by when they happened', () => {
    const { shown } = create();

    expect(shown()).toEqual(['Shouted in standup', 'Good dinner', 'Dismissed my design']);
  });

  it('combines filters, says how many are shown, and clears them', () => {
    const { fixture, component, el, shown } = create();

    component.filters.patchValue({ context: 'work', from: '2026-11-12' });
    fixture.detectChanges();
    expect(shown()).toEqual(['Shouted in standup']);
    expect(el.textContent).toContain('Showing 1 of 3 entries.');

    component.filters.patchValue({ personId: SAM.id, category: 'devalued' });
    fixture.detectChanges();
    expect(shown()).toEqual([]);

    el.querySelector<HTMLButtonElement>('.filters button')!.click();
    fixture.detectChanges();
    expect(shown().length).toBe(3);
    expect(el.querySelector('.filters button')).toBeNull();
  });

  it('filters by person on its own', () => {
    const { fixture, component, shown } = create();

    component.filters.patchValue({ personId: MOM.id });
    fixture.detectChanges();

    expect(shown()).toEqual(['Good dinner']);
  });

  it('searches as you type', () => {
    const { fixture, el, shown } = create();
    const search = el.querySelector<HTMLInputElement>('input[type=search]')!;

    search.value = 'dinner';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(shown()).toEqual(['Good dinner']);
  });

  it('deletes an entry after the warning', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { fixture, el, shown } = create();

    el.querySelector<HTMLButtonElement>('.delete')!.click();
    fixture.detectChanges();
    expect(confirmSpy).toHaveBeenCalledWith(DELETE_WARNING);
    expect(el.querySelector<HTMLButtonElement>('.delete')!.disabled).toBe(true);
    httpMock.expectOne(`${API_BASE_URL}/posts/2`).flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(shown()).toEqual(['Good dinner', 'Dismissed my design']);
    expect(fixture.componentInstance.deletingId()).toBeNull();
  });

  it('keeps the entry when the warning is cancelled', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { component } = create();

    component.deleteEntry(newer);

    httpMock.expectNone(`${API_BASE_URL}/posts/2`);
  });

  it('ignores a second delete while one is in flight', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { component } = create();

    component.deleteEntry(newer);
    component.deleteEntry(older);

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    httpMock.expectOne(`${API_BASE_URL}/posts/2`).flush(null);
  });

  it('shows why a delete failed and keeps the entry', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { fixture, component, el, shown } = create();

    component.deleteEntry(newer);
    httpMock
      .expectOne(`${API_BASE_URL}/posts/2`)
      .flush({ detail: 'Only the author can delete' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();

    expect(el.querySelector('[role=alert]')!.textContent).toContain('Only the author can delete');
    expect(shown().length).toBe(3);
    expect(component.deletingId()).toBeNull();

    component.deleteEntry(newer);
    expect(component.errorMessage()).toBeNull();
    httpMock.expectOne(`${API_BASE_URL}/posts/2`).flush(null);
  });

  it('invites the first entry when there are none', () => {
    const { el } = create([]);

    expect(el.querySelector('.empty')!.textContent).toContain('No entries yet.');
  });

  it('says how many entries it could not read', () => {
    const unreadable = { ...toPost(older), id: 9, data: { schemaVersion: 2, kind: 'entry', occurredAt: '2026-11-01' } };
    const { el } = create([older], [unreadable]);

    expect(el.querySelector('.notice')!.textContent).toContain('1 entry couldn’t be read');
  });

  it('shows an error when the diary cannot load', () => {
    const fixture = TestBed.createComponent(TimelineComponent);
    fixture.detectChanges();
    failDiaryLoad(httpMock);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('[role=alert]')!.textContent).toContain('Could not reach the server');
    expect(el.textContent).not.toContain('Loading…');
  });
});
