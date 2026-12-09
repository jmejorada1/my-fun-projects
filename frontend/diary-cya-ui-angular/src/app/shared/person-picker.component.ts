import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { DiaryStore } from '../core/diary-store.service';
import { AppHttpError } from '../core/error.interceptor';
import { Person } from '../diary/timeline';

const MAX_MATCHES = 8;

/** Finds a person by name, or adds one inline with a context. Emits the chosen person. */
@Component({
  selector: 'app-person-picker',
  imports: [ReactiveFormsModule],
  templateUrl: './person-picker.component.html',
  styleUrl: './person-picker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonPickerComponent {
  private readonly store = inject(DiaryStore);

  readonly inputId = input.required<string>();
  readonly placeholder = input('Type a name');
  /** People already chosen elsewhere, left out of the matches. */
  readonly exclude = input<readonly number[]>([]);
  readonly picked = output<Person>();

  readonly query = new FormControl('', { nonNullable: true });
  readonly contextId = new FormControl<number | null>(null);
  readonly contexts = this.store.contexts;
  readonly adding = signal(false);
  readonly errorMessage = signal<string | null>(null);

  private readonly term = toSignal(this.query.valueChanges, { initialValue: '' });
  readonly trimmed = computed(() => this.term().trim());
  readonly matches = computed<Person[]>(() => {
    const term = this.trimmed().toLowerCase();
    if (!term) {
      return [];
    }
    const excluded = new Set(this.exclude());
    return this.store
      .people()
      .filter((p) => !excluded.has(p.id) && p.displayName.toLowerCase().includes(term))
      .slice(0, MAX_MATCHES);
  });
  readonly canAdd = computed(() => {
    const term = this.trimmed().toLowerCase();
    return term !== '' && !this.store.people().some((p) => p.displayName.toLowerCase() === term);
  });

  choose(person: Person): void {
    this.picked.emit(person);
    this.query.setValue('');
    this.errorMessage.set(null);
  }

  add(): void {
    const contextId = this.contextId.value;
    if (contextId === null) {
      this.errorMessage.set('Pick a context for the new person.');
      return;
    }
    if (this.adding()) {
      return;
    }
    this.adding.set(true);
    this.errorMessage.set(null);
    this.store.addPerson(this.trimmed(), contextId).subscribe({
      next: (person) => {
        this.adding.set(false);
        this.contextId.setValue(null);
        this.choose(person);
      },
      error: (err: unknown) => {
        this.adding.set(false);
        this.errorMessage.set(err instanceof AppHttpError ? err.message : 'Could not add the person.');
      },
    });
  }
}
