import { TestBed } from '@angular/core/testing';
import { DiaryEntry } from '../../diary/timeline';
import { ALEX, MOM, SAM, diaryEntry, peopleMap } from '../../testing/fixtures';
import { EntryCardComponent } from './entry-card.component';

describe('EntryCardComponent', () => {
  function render(entry: DiaryEntry, deleting = false) {
    const fixture = TestBed.createComponent(EntryCardComponent);
    fixture.componentRef.setInput('entry', entry);
    fixture.componentRef.setInput('people', peopleMap(ALEX, SAM, MOM));
    fixture.componentRef.setInput('deleting', deleting);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('shows the person, context, setting, categories and severity', () => {
    const { el } = render(diaryEntry({}, { setting: 'code-review', categories: ['devalued'], severity: 3 }));

    expect(el.querySelector('.who')!.textContent).toContain('Alex Chen');
    expect(el.querySelector('.who')!.textContent).toContain('Work');
    expect(el.querySelector('.who')!.textContent).toContain('Code review');
    expect(el.querySelector('.tags')!.textContent).toContain('Work or contribution dismissed or devalued');
    expect(el.querySelector('.severity')!.textContent).toBe('Severity 3/5');
  });

  it('shows "logged N days later" only for a gap of a day or more', () => {
    const late = render(diaryEntry({ createdAt: '2026-11-22T20:00:00Z' }, { occurredAt: '2026-11-20T14:30:00Z' }));
    const sameDay = render(diaryEntry({ createdAt: '2026-11-20T20:00:00Z' }, { occurredAt: '2026-11-20T14:30:00Z' }));
    const oneDay = render(diaryEntry({ createdAt: '2026-11-21T15:00:00Z' }, { occurredAt: '2026-11-20T14:30:00Z' }));

    expect(late.el.querySelector('.late')!.textContent!.trim()).toBe('logged 2 days later');
    expect(oneDay.el.querySelector('.late')!.textContent!.trim()).toBe('logged 1 day later');
    expect(sameDay.el.querySelector('.late')).toBeNull();
  });

  it('shows the "needs details" badge until categories and setting are set', () => {
    expect(render(diaryEntry()).el.querySelector('.needs-details')).not.toBeNull();
    expect(
      render(diaryEntry({}, { categories: ['hostile'], setting: 'chat' })).el.querySelector('.needs-details'),
    ).toBeNull();
  });

  it('renders an entry containing <script> as text', () => {
    const { el } = render(
      diaryEntry({ bodyText: '<script>alert(1)</script>' }, { quotes: ['<img src=x onerror=alert(1)>'] }),
    );

    expect(el.querySelector('script')).toBeNull();
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('.body')!.textContent).toBe('<script>alert(1)</script>');
    expect(el.querySelector('.quote')!.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('lists the other details under "More" only when there are any', () => {
    expect(render(diaryEntry()).el.querySelector('details')).toBeNull();

    const { el } = render(
      diaryEntry(
        {},
        {
          source: 'secondhand',
          toldById: MOM.id,
          involvedIds: [SAM.id],
          witnessIds: [999],
          quotes: ['Start over.'],
          actionableFeedback: false,
          impact: 'Missed the demo.',
          feelings: 'Embarrassed.',
        },
      ),
    );
    const more = el.querySelector('details')!.textContent!;

    expect(more).toContain('Secondhand: someone told me (told by Mom)');
    expect(more).toContain('Sam Ortiz');
    expect(more).toContain('Unknown person #999');
    expect(more).toContain('“Start over.”');
    expect(more).toContain('No');
    expect(more).toContain('Missed the demo.');
    expect(more).toContain('Embarrassed.');
  });

  it.each([
    ['only others involved', { involvedIds: [SAM.id] }, 'Sam Ortiz'],
    ['only witnesses', { witnessIds: [SAM.id] }, 'Sam Ortiz'],
    ['only quotes', { quotes: ['Start over.'] }, 'Start over.'],
  ])('shows "More" with %s', (_, data, text) => {
    expect(render(diaryEntry({}, data)).el.querySelector('details')!.textContent).toContain(text);
  });

  it('shows "Yes" for actionable feedback', () => {
    const { el } = render(diaryEntry({}, { actionableFeedback: true }));

    expect(el.querySelector('details')!.textContent).toContain('Yes');
  });

  it('emits delete, and disables the button while deleting', () => {
    const entry = diaryEntry();
    const { fixture, el } = render(entry);
    const emitted: DiaryEntry[] = [];
    fixture.componentInstance.delete.subscribe((e) => emitted.push(e));

    el.querySelector<HTMLButtonElement>('.delete')!.click();

    expect(emitted).toEqual([entry]);
    const busy = render(entry, true).el.querySelector<HTMLButtonElement>('.delete')!;
    expect(busy.disabled).toBe(true);
    expect(busy.textContent!.trim()).toBe('Deleting…');
  });
});
