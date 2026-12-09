import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { API_BASE_URL } from '../../core/api-config';
import { AuthService } from '../../core/auth.service';
import { errorInterceptor } from '../../core/error.interceptor';
import { ALEX, ME, MOM, SAM, WORK } from '../../testing/fixtures';
import { failDiaryLoad, flushDiaryLoad } from '../../testing/http';
import { LogEntryComponent } from './log-entry.component';

const ENTRY_URL = (personId: number) => `${API_BASE_URL}/resources/${personId}/posts`;

describe('LogEntryComponent', () => {
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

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
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  function create() {
    const fixture = TestBed.createComponent(LogEntryComponent);
    fixture.detectChanges();
    flushDiaryLoad(httpMock, [ALEX, SAM, MOM]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, component: fixture.componentInstance, el };
  }

  it('defaults "when it happened" to now', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 4, 9, 30), toFake: ['Date'] });
    const { component } = create();
    vi.useRealTimers();

    expect(component.controls.occurredAt.value).toBe('2026-12-04T09:30');
  });

  it('saves with only the three required fields', () => {
    const { component } = create();
    component.setPerson('personId', ALEX);
    component.controls.bodyText.setValue('  Rejected the PR in review.  ');
    component.controls.occurredAt.setValue('2026-11-20T14:30');

    component.save();

    const req = httpMock.expectOne(ENTRY_URL(ALEX.id));
    const { userId, bodyText, data } = req.request.body;
    expect(userId).toBe(ME.id);
    expect(bodyText).toBe('Rejected the PR in review.');
    expect(data).toEqual({
      schemaVersion: 1,
      kind: 'entry',
      occurredAt: expect.stringMatching(/^2026-11-20T14:30:00[+-]\d{2}:\d{2}$/),
      categories: [],
      involvedIds: [],
      witnessIds: [],
      quotes: [],
    });
    expect(component.saving()).toBe(true);
    req.flush({ id: 1, resourceId: ALEX.id, parentPostId: null, bodyText, data, createdAt: '2026-12-01T00:00:00Z' });
    expect(navigate).toHaveBeenCalledWith('/');
    expect(component.saving()).toBe(false);
  });

  it('saves every field of a full entry', () => {
    const { component } = create();
    component.setPerson('personId', ALEX);
    component.controls.bodyText.setValue('Rejected the caching PR.');
    component.controls.setting.setValue('code-review');
    component.toggleCategory('devalued', true);
    component.toggleCategory('ganged-up', true);
    component.toggleCategory('hostile', true);
    component.toggleCategory('hostile', false);
    component.controls.severity.setValue(3);
    component.controls.source.setValue('secondhand');
    component.setPerson('toldById', MOM);
    component.addPerson('involvedIds', SAM);
    component.addPerson('witnessIds', MOM);
    component.addPerson('witnessIds', ALEX);
    component.removePerson('witnessIds', ALEX.id);
    component.controls.quotes.setValue('Start over.\n\nThis is wrong.');
    component.controls.actionableFeedback.setValue(false);
    component.controls.impact.setValue('Missed the demo.');
    component.controls.feelings.setValue('Embarrassed.');

    component.save();

    expect(httpMock.expectOne(ENTRY_URL(ALEX.id)).request.body.data).toEqual({
      schemaVersion: 1,
      kind: 'entry',
      occurredAt: expect.any(String),
      setting: 'code-review',
      categories: ['devalued', 'ganged-up'],
      severity: 3,
      source: 'secondhand',
      toldById: MOM.id,
      involvedIds: [SAM.id],
      witnessIds: [MOM.id],
      quotes: ['Start over.', 'This is wrong.'],
      actionableFeedback: false,
      impact: 'Missed the demo.',
      feelings: 'Embarrassed.',
    });
  });

  it('does not save without a person or with a blank description', () => {
    const { fixture, component, el } = create();
    component.controls.bodyText.setValue('   ');

    component.save();
    fixture.detectChanges();

    httpMock.expectNone(ENTRY_URL(ALEX.id));
    expect(el.textContent).toContain('Pick the person this entry is about.');
    expect(el.textContent).toContain('Describe what happened.');
  });

  it('shows the error when "when it happened" is cleared', () => {
    const { fixture, component, el } = create();
    component.controls.occurredAt.setValue('');

    component.save();
    fixture.detectChanges();

    expect(el.textContent).toContain('Enter when it happened.');
  });

  it('refuses a date it cannot read', () => {
    const { component } = create();
    component.setPerson('personId', ALEX);
    component.controls.bodyText.setValue('x');
    component.controls.occurredAt.setValue('not a date');

    component.save();

    expect(component.errorMessage()).toBe('When it happened must be a valid date and time.');
  });

  it('adds a person inline, retrying a taken slug with a suffix', () => {
    const { fixture, component, el } = create();
    const input = el.querySelector<HTMLInputElement>('#person')!;
    input.value = 'Alex';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const select = el.querySelector<HTMLSelectElement>('.add select')!;
    select.value = select.options[1].value;
    select.dispatchEvent(new Event('change'));
    el.querySelector<HTMLButtonElement>('.add button')!.click();

    const url = `${API_BASE_URL}/resources`;
    httpMock
      .expectOne((r) => r.method === 'POST' && r.url === url && r.body.name === 'alex')
      .flush({ detail: 'taken' }, { status: 409, statusText: 'Conflict' });
    const retry = httpMock.expectOne((r) => r.method === 'POST' && r.body.name === 'alex-2');
    expect(retry.request.body).toEqual({ name: 'alex-2', displayName: 'Alex', categoryId: WORK.id });
    retry.flush({ id: 77, displayName: 'Alex', category: WORK });
    fixture.detectChanges();

    expect(component.controls.personId.value).toBe(77);
    expect(el.querySelector('.chosen')!.textContent).toContain('Alex · Work');
  });

  it('changes the chosen person', () => {
    const { fixture, component, el } = create();
    component.setPerson('personId', MOM);
    fixture.detectChanges();
    expect(el.querySelector('.chosen')!.textContent).toContain('Mom · Family');

    el.querySelector<HTMLButtonElement>('.chosen button')!.click();
    fixture.detectChanges();

    expect(component.controls.personId.value).toBeNull();
    expect(el.querySelector('#person')).not.toBeNull();
  });

  it('asks who told me only for a secondhand entry, and lists chosen people', () => {
    const { fixture, component, el } = create();
    expect(el.querySelector('#toldBy')).toBeNull();

    component.controls.source.setValue('secondhand');
    component.addPerson('involvedIds', SAM);
    component.addPerson('witnessIds', MOM);
    fixture.detectChanges();
    expect(el.querySelector('#toldBy')).not.toBeNull();
    const chips = [...el.querySelectorAll('.chips')].map((c) => c.textContent);
    expect(chips[0]).toContain('Sam Ortiz');
    expect(chips[1]).toContain('Mom');

    component.setPerson('toldById', ALEX);
    fixture.detectChanges();
    expect(el.textContent).toContain('Alex Chen');
    expect(component.onEntry()).toEqual([ALEX.id, SAM.id, MOM.id]);
  });

  it('shows the server error and stays on the form', () => {
    const { component } = create();
    component.setPerson('personId', ALEX);
    component.controls.bodyText.setValue('x');

    component.save();
    httpMock
      .expectOne(ENTRY_URL(ALEX.id))
      .flush({ detail: 'Resource not found' }, { status: 404, statusText: 'Not Found' });

    expect(component.errorMessage()).toBe('Resource not found');
    expect(component.saving()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('clears the previous error when saving again', () => {
    const { component } = create();
    component.setPerson('personId', ALEX);
    component.controls.bodyText.setValue('x');
    component.save();
    httpMock.expectOne(ENTRY_URL(ALEX.id)).flush({ detail: 'nope' }, { status: 500, statusText: 'Error' });

    component.save();

    expect(component.errorMessage()).toBeNull();
    httpMock.expectOne(ENTRY_URL(ALEX.id)).flush({ id: 1, resourceId: ALEX.id, createdAt: '2026-12-01T00:00:00Z' });
  });

  it('ignores a second save while one is in flight', () => {
    const { component } = create();
    component.setPerson('personId', ALEX);
    component.controls.bodyText.setValue('x');

    component.save();
    component.save();

    httpMock.expectOne(ENTRY_URL(ALEX.id)).flush({ id: 1, resourceId: ALEX.id, createdAt: '2026-12-01T00:00:00Z' });
  });

  it('says when people could not be loaded', () => {
    const fixture = TestBed.createComponent(LogEntryComponent);
    fixture.detectChanges();
    failDiaryLoad(httpMock);
    fixture.detectChanges();

    expect(fixture.componentInstance.loadError()).toContain('Could not reach the server');
  });
});
