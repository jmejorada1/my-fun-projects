import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DiaryStore } from '../../core/diary-store.service';
import { AppHttpError } from '../../core/error.interceptor';
import { CATEGORIES, Category } from '../../diary/diary-schema';
import { DiaryEntry, TimelineFilters, filterEntries, newestFirst } from '../../diary/timeline';
import { AppHeaderComponent } from '../../shared/app-header.component';
import { EntryCardComponent } from './entry-card.component';

/** Spec Q4: deleting is allowed, but the user is told what it costs. */
export const DELETE_WARNING =
  'Delete this entry and its responses? It disappears from the diary but stays in the database. ' +
  'A record that can lose entries is weaker evidence, so prefer adding details or a correction.';

/** Home: every entry, newest first by when it happened, with filters and search. */
@Component({
  selector: 'app-timeline',
  imports: [ReactiveFormsModule, RouterLink, AppHeaderComponent, EntryCardComponent],
  templateUrl: './timeline.component.html',
  styleUrl: './timeline.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimelineComponent implements OnInit {
  private readonly store = inject(DiaryStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly categories = Object.entries(CATEGORIES) as [Category, string][];
  readonly people = this.store.people;
  readonly peopleById = this.store.peopleById;
  readonly contexts = this.store.contexts;
  readonly unreadableCount = this.store.unreadableCount;

  readonly filters = new FormGroup({
    personId: new FormControl<number | null>(null),
    context: new FormControl<string | null>(null),
    category: new FormControl<Category | null>(null),
    from: new FormControl('', { nonNullable: true }),
    to: new FormControl('', { nonNullable: true }),
    text: new FormControl('', { nonNullable: true }),
  });

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly deletingId = signal<number | null>(null);

  private readonly filterValue = toSignal(this.filters.valueChanges, {
    initialValue: this.filters.getRawValue(),
  });
  readonly visible = computed(() =>
    filterEntries(newestFirst(this.store.entries()), this.toFilters(), this.peopleById()),
  );
  readonly total = computed(() => this.store.entries().length);
  readonly filtered = computed(() => this.visible().length !== this.total());

  ngOnInit(): void {
    this.store
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loading.set(false),
        error: (err: unknown) => {
          this.loading.set(false);
          this.errorMessage.set(messageOf(err, 'Could not load the diary.'));
        },
      });
  }

  clearFilters(): void {
    this.filters.reset();
  }

  deleteEntry(entry: DiaryEntry): void {
    if (this.deletingId() !== null || !confirm(DELETE_WARNING)) {
      return;
    }
    this.deletingId.set(entry.id);
    this.errorMessage.set(null);
    this.store.deleteEntry(entry.id).subscribe({
      next: () => this.deletingId.set(null),
      error: (err: unknown) => {
        this.deletingId.set(null);
        this.errorMessage.set(messageOf(err, 'Could not delete the entry.'));
      },
    });
  }

  private toFilters(): TimelineFilters {
    const v = this.filterValue();
    return {
      personId: v.personId ?? null,
      context: v.context ?? null,
      category: v.category ?? null,
      from: v.from || null,
      to: v.to || null,
      text: v.text ?? '',
    };
  }
}

function messageOf(err: unknown, fallback: string): string {
  return err instanceof AppHttpError ? err.message : fallback;
}
