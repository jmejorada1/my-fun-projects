import { useState } from 'react';
import { Link } from 'react-router';
import { messageOf } from '../../core/http';
import { useDiary } from '../../core/useDiary';
import { CATEGORIES, type Category } from '../../diary/diary-schema';
import {
  type DiaryEntry,
  NO_FILTERS,
  type TimelineFilters,
  filterEntries,
  newestFirst,
} from '../../diary/timeline';
import { AppHeader } from '../../shared/AppHeader';
import { Button, buttonClassName } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { EntryCard } from './EntryCard';
import styles from './TimelinePage.module.css';

/** Spec Q4: deleting is allowed, but the user is told what it costs. */
export const DELETE_TITLE = 'Delete this entry and its responses?';
export const DELETE_WARNING =
  'It disappears from the diary but stays in the database. ' +
  'A record that can lose entries is weaker evidence, so prefer adding details or a correction.';

const CATEGORY_OPTIONS = Object.entries(CATEGORIES) as [Category, string][];
const FILTER_KEYS = Object.keys(NO_FILTERS) as (keyof TimelineFilters)[];

/** Home: every entry, newest first by when it happened, with filters and search. */
export function TimelinePage() {
  const diary = useDiary();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DiaryEntry | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const visible = filterEntries(newestFirst(diary.entries), filters, diary.peopleById);
  const total = diary.entries.length;
  const filtering = FILTER_KEYS.some((key) => filters[key] !== NO_FILTERS[key]);
  const errorMessage = deleteError ?? diary.loadError;

  function setFilter<K extends keyof TimelineFilters>(key: K, value: TimelineFilters[K]) {
    setFilters((f) => ({ ...f, [key]: value }));
  }

  function askToDelete(entry: DiaryEntry) {
    if (deletingId === null) {
      setPendingDelete(entry);
    }
  }

  async function deleteEntry(entry: DiaryEntry) {
    setPendingDelete(null);
    setDeletingId(entry.id);
    setDeleteError(null);
    try {
      await diary.deleteEntry(entry.id);
    } catch (err) {
      setDeleteError(messageOf(err, 'Could not delete the entry.'));
    } finally {
      setDeletingId(null);
    }
  }

  function renderEntries() {
    if (diary.loading) {
      return <p className={styles.muted}>Loading…</p>;
    }
    if (total === 0) {
      return (
        <p className={styles.muted}>
          No entries yet. <Link to="/entries/new">Log the first one.</Link>
        </p>
      );
    }
    return (
      <>
        {filtering && (
          <p className={styles.muted} role="status">
            Showing {visible.length} of {total} entries.
          </p>
        )}
        <ol className={styles.entries}>
          {visible.map((entry) => (
            <li key={entry.id}>
              <EntryCard
                entry={entry}
                people={diary.peopleById}
                deleting={deletingId === entry.id}
                onDelete={askToDelete}
              />
            </li>
          ))}
        </ol>
      </>
    );
  }

  return (
    <>
      <AppHeader />
      <main className={styles.timeline}>
        <div className={styles.heading}>
          <h1>Timeline</h1>
          <Link to="/entries/new" className={buttonClassName('primary')}>
            Log entry
          </Link>
        </div>

        <form
          className={styles.filters}
          aria-label="Filter entries"
          onSubmit={(e) => e.preventDefault()}
        >
          <input
            type="search"
            className={styles.search}
            placeholder="Search entries"
            aria-label="Search entries"
            value={filters.text}
            onChange={(e) => setFilter('text', e.target.value)}
          />
          <select
            aria-label="Person"
            value={filters.personId ?? ''}
            onChange={(e) => setFilter('personId', e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Anyone</option>
            {diary.people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.displayName}
              </option>
            ))}
          </select>
          <select
            aria-label="Context"
            value={filters.context ?? ''}
            onChange={(e) => setFilter('context', e.target.value || null)}
          >
            <option value="">Any context</option>
            {diary.contexts.map((context) => (
              <option key={context.id} value={context.name}>
                {context.displayName}
              </option>
            ))}
          </select>
          <select
            aria-label="Category"
            value={filters.category ?? ''}
            onChange={(e) => setFilter('category', (e.target.value || null) as Category | null)}
          >
            <option value="">Any category</option>
            {CATEGORY_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <label className={styles.date}>
            From
            <input
              type="date"
              value={filters.from ?? ''}
              onChange={(e) => setFilter('from', e.target.value || null)}
            />
          </label>
          <label className={styles.date}>
            To
            <input
              type="date"
              value={filters.to ?? ''}
              onChange={(e) => setFilter('to', e.target.value || null)}
            />
          </label>
          {filtering && (
            <Button variant="quiet" className={styles.clear} onClick={() => setFilters(NO_FILTERS)}>
              Clear filters
            </Button>
          )}
        </form>

        {errorMessage && (
          <p className={styles.fieldError} role="alert">
            {errorMessage}
          </p>
        )}
        {diary.unreadableCount > 0 && (
          <p className={styles.notice} role="status">
            {diary.unreadableCount} {diary.unreadableCount === 1 ? 'entry' : 'entries'} couldn’t be
            read by this version of the app. They’re still in the database.
          </p>
        )}

        {renderEntries()}
      </main>

      <ConfirmDialog
        isOpen={pendingDelete !== null}
        title={DELETE_TITLE}
        message={DELETE_WARNING}
        confirmLabel="Delete entry"
        onConfirm={() => pendingDelete && deleteEntry(pendingDelete)}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
