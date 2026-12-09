import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { DiaryStore } from '../core/diary-store.service';
import { AppHttpError } from '../core/error.interceptor';
import { Person } from '../diary/timeline';
import { ALEX, FAMILY, MOM, SAM, WORK } from '../testing/fixtures';
import { PersonPickerComponent } from './person-picker.component';

describe('PersonPickerComponent', () => {
  let store: { people: ReturnType<typeof signal<Person[]>>; contexts: unknown; addPerson: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    store = {
      people: signal([ALEX, SAM, MOM]),
      contexts: signal([WORK, FAMILY]),
      addPerson: vi.fn(),
    };
    TestBed.configureTestingModule({ providers: [{ provide: DiaryStore, useValue: store }] });
  });

  function create(exclude: number[] = []) {
    const fixture = TestBed.createComponent(PersonPickerComponent);
    fixture.componentRef.setInput('inputId', 'who');
    fixture.componentRef.setInput('exclude', exclude);
    const picked: Person[] = [];
    fixture.componentInstance.picked.subscribe((p) => picked.push(p));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const type = (text: string) => {
      const input = el.querySelector<HTMLInputElement>('#who')!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, component: fixture.componentInstance, el, picked, type };
  }

  it('shows nothing until you type', () => {
    const { el } = create();

    expect(el.querySelector('.matches')).toBeNull();
    expect(el.querySelector('.add')).toBeNull();
  });

  it('matches names case-insensitively, leaving out excluded people', () => {
    const { el, type } = create([SAM.id]);

    type('  a ');

    const names = [...el.querySelectorAll('.matches button')].map((b) => b.textContent!.trim());
    expect(names).toEqual(['Alex Chen Work']);
  });

  it('shows at most 8 matches', () => {
    store.people.set(Array.from({ length: 12 }, (_, i) => ({ id: 100 + i, displayName: `Pat ${i}`, context: WORK })));
    const { el, type } = create();

    type('pat');

    expect(el.querySelectorAll('.matches button').length).toBe(8);
  });

  it('clears an earlier error when you add again or pick someone', () => {
    store.addPerson.mockReturnValue(throwError(() => new AppHttpError('Conflict', 409)));
    const { component, type } = create();
    type('Jo');
    component.contextId.setValue(WORK.id);
    component.add();
    expect(component.errorMessage()).toBe('Conflict');

    store.addPerson.mockReturnValue(of());
    component.add();
    expect(component.errorMessage()).toBeNull();
    expect(component.adding()).toBe(true);

    component.errorMessage.set('old');
    component.choose(ALEX);
    expect(component.errorMessage()).toBeNull();
  });

  it('emits the person you click and clears the box', () => {
    const { component, el, picked, type } = create();
    type('mom');

    el.querySelector<HTMLButtonElement>('.matches button')!.click();

    expect(picked).toEqual([MOM]);
    expect(component.query.value).toBe('');
  });

  it('does not offer to add a name that already exists', () => {
    const { el, type } = create();

    type('alex chen');

    expect(el.querySelector('.add')).toBeNull();
  });

  it('adds a new person with a context, then picks them', () => {
    const jo: Person = { id: 30, displayName: 'Jo', context: FAMILY };
    store.addPerson.mockReturnValue(of(jo));
    const { fixture, component, el, picked, type } = create();
    type(' Jo ');
    expect(el.querySelector('.add')!.textContent).toContain('Add “Jo” as');

    component.contextId.setValue(FAMILY.id);
    el.querySelector<HTMLButtonElement>('.add button')!.click();
    fixture.detectChanges();

    expect(store.addPerson).toHaveBeenCalledWith('Jo', FAMILY.id);
    expect(picked).toEqual([jo]);
    expect(component.contextId.value).toBeNull();
    expect(component.adding()).toBe(false);
  });

  it('asks for a context before adding', () => {
    const { component, type } = create();
    type('Jo');

    component.add();

    expect(store.addPerson).not.toHaveBeenCalled();
    expect(component.errorMessage()).toBe('Pick a context for the new person.');
  });

  it('ignores a second add while one is in flight', () => {
    store.addPerson.mockReturnValue(of());
    const { component, type } = create();
    type('Jo');
    component.contextId.setValue(WORK.id);
    component.adding.set(true);

    component.add();

    expect(store.addPerson).not.toHaveBeenCalled();
  });

  it('shows why adding failed', () => {
    store.addPerson.mockReturnValue(throwError(() => new AppHttpError('Conflict', 409)));
    const { fixture, component, el, picked, type } = create();
    type('Jo');
    component.contextId.setValue(WORK.id);

    component.add();
    fixture.detectChanges();

    expect(el.querySelector('[role=alert]')!.textContent).toContain('Conflict');
    expect(picked).toEqual([]);
    expect(component.adding()).toBe(false);
  });

  it('falls back to a generic message for a non-HTTP failure', () => {
    store.addPerson.mockReturnValue(throwError(() => new Error('boom')));
    const { component, type } = create();
    type('Jo');
    component.contextId.setValue(WORK.id);

    component.add();

    expect(component.errorMessage()).toBe('Could not add the person.');
  });

  it('renders a name containing markup as text', () => {
    store.people.set([{ id: 40, displayName: '<b>Bold</b>', context: WORK }]);
    const { el, type } = create();

    type('bold');

    expect(el.querySelector('.matches b')).toBeNull();
    expect(el.querySelector('.matches button')!.textContent).toContain('<b>Bold</b>');
  });
});
