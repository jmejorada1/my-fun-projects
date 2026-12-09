import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { DiaryStore } from '../../core/diary-store.service';
import { AppHttpError } from '../../core/error.interceptor';
import {
  CATEGORIES,
  Category,
  DiaryDataError,
  EntryData,
  SETTINGS,
  SEVERITIES,
  SOURCES,
  Setting,
  Severity,
  Source,
  localDateTime,
  localIsoString,
  serializeEntry,
} from '../../diary/diary-schema';
import { Person } from '../../diary/timeline';
import { AppHeaderComponent } from '../../shared/app-header.component';
import { PersonPickerComponent } from '../../shared/person-picker.component';

type PeopleField = 'involvedIds' | 'witnessIds';

/** Quick capture: only who, what happened and when are required (A4). */
@Component({
  selector: 'app-log-entry',
  imports: [ReactiveFormsModule, AppHeaderComponent, PersonPickerComponent],
  templateUrl: './log-entry.component.html',
  styleUrl: './log-entry.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogEntryComponent implements OnInit {
  private readonly store = inject(DiaryStore);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly settings = Object.entries(SETTINGS) as [Setting, string][];
  readonly categories = Object.entries(CATEGORIES) as [Category, string][];
  readonly sources = Object.entries(SOURCES) as [Source, string][];
  readonly severities = SEVERITIES;

  readonly form = new FormGroup({
    personId: new FormControl<number | null>(null, Validators.required),
    occurredAt: new FormControl(localDateTime(new Date()), {
      nonNullable: true,
      validators: Validators.required,
    }),
    bodyText: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/)],
    }),
    setting: new FormControl<Setting | null>(null),
    categories: new FormControl<Category[]>([], { nonNullable: true }),
    severity: new FormControl<Severity | null>(null),
    source: new FormControl<Source | null>(null),
    toldById: new FormControl<number | null>(null),
    involvedIds: new FormControl<number[]>([], { nonNullable: true }),
    witnessIds: new FormControl<number[]>([], { nonNullable: true }),
    quotes: new FormControl('', { nonNullable: true }),
    actionableFeedback: new FormControl<boolean | null>(null),
    impact: new FormControl('', { nonNullable: true }),
    feelings: new FormControl('', { nonNullable: true }),
  });
  readonly controls = this.form.controls;

  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  readonly isSecondhand = computed(() => this.value().source === 'secondhand');
  readonly chosen = computed(() => {
    const people = this.store.peopleById();
    const v = this.value();
    const find = (id: number | null | undefined) => (id ? people.get(id) : undefined);
    return {
      person: find(v.personId),
      toldBy: find(v.toldById),
      involvedIds: (v.involvedIds ?? []).map(find).filter((p): p is Person => !!p),
      witnessIds: (v.witnessIds ?? []).map(find).filter((p): p is Person => !!p),
    };
  });
  /** Everyone already on the entry, so a picker doesn't offer them twice. */
  readonly onEntry = computed(() => {
    const v = this.value();
    return [v.personId, v.toldById, ...(v.involvedIds ?? []), ...(v.witnessIds ?? [])].filter(
      (id): id is number => !!id,
    );
  });

  ngOnInit(): void {
    this.store
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: (err: unknown) => this.loadError.set(messageOf(err, 'Could not load people.')) });
  }

  setPerson(field: 'personId' | 'toldById', person: Person | null): void {
    this.controls[field].setValue(person?.id ?? null);
  }

  addPerson(field: PeopleField, person: Person): void {
    this.controls[field].setValue([...this.controls[field].value, person.id]);
  }

  removePerson(field: PeopleField, id: number): void {
    this.controls[field].setValue(this.controls[field].value.filter((p) => p !== id));
  }

  toggleCategory(category: Category, checked: boolean): void {
    const current = this.controls.categories.value.filter((c) => c !== category);
    this.controls.categories.setValue(checked ? [...current, category] : current);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.saving()) {
      return;
    }
    let data: EntryData;
    try {
      data = this.toEntryData();
    } catch (err) {
      this.errorMessage.set(err instanceof DiaryDataError ? err.message : 'Check the form.');
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    const { personId, bodyText } = this.form.getRawValue();
    this.store.addEntry(personId!, bodyText.trim(), data).subscribe({
      next: () => {
        this.saving.set(false);
        this.router.navigateByUrl('/');
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.errorMessage.set(messageOf(err, 'Could not save the entry.'));
      },
    });
  }

  private toEntryData(): EntryData {
    const v = this.form.getRawValue();
    return serializeEntry({
      occurredAt: localIsoString(new Date(v.occurredAt)),
      setting: v.setting ?? undefined,
      categories: v.categories,
      severity: v.severity ?? undefined,
      source: v.source ?? undefined,
      toldById: v.toldById,
      involvedIds: v.involvedIds,
      witnessIds: v.witnessIds,
      quotes: v.quotes.split('\n'),
      actionableFeedback: v.actionableFeedback ?? undefined,
      impact: v.impact,
      feelings: v.feelings,
    });
  }
}

function messageOf(err: unknown, fallback: string): string {
  return err instanceof AppHttpError ? err.message : fallback;
}
