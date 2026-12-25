import { useId, useState } from 'react';
import { Link } from 'react-router';
import { messageOf } from '../../core/http';
import { useDiary } from '../../core/useDiary';
import { CATEGORIES, type Category, OUTCOMES, type Outcome } from '../../diary/diary-schema';
import { ENTRY_STATUSES, type EntryStatus, NO_RESPONSES } from '../../diary/responses';
import { evidenceCount } from '../../diary/screenshots';
import { usedTags } from '../../diary/tags';
import {
  type DiaryEntry,
  NO_FILTERS,
  type TimelineFilters,
  filterEntries,
  newestFirst,
} from '../../diary/timeline';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { Notice } from '../../shared/ui/Notice';
import text from '../../shared/ui/Text.module.css';
import { EntryCard } from './EntryCard';
import styles from './TimelinePage.module.css';

/** Spec Q4: deleting is allowed, but the user is told what it costs. */
export const DELETE_TITLE = 'Delete this entry and its responses?';
export const DELETE_WARNING =
  'It disappears from the diary but stays in the database. ' +
  'A record that can lose entries is weaker evidence, so prefer adding details or a correction.';

const CATEGORY_OPTIONS = Object.entries(CATEGORIES) as [Category, string][];
const OUTCOME_OPTIONS = Object.entries(OUTCOMES) as [Outcome, string][];
const STATUS_OPTIONS = Object.entries(ENTRY_STATUSES) as [EntryStatus, string][];
const FILTER_KEYS = Object.keys(NO_FILTERS) as (keyof TimelineFilters)[];

/** Home: every entry, newest first by when it happened, with filters and search. */
export function TimelinePage() {
  const diary = useDiary();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const moreFiltersId = useId();
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DiaryEntry | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const visible = filterEntries(
    newestFirst(diary.entries),
    filters,
    diary.peopleById,
    diary.responsesOf,
    diary.attachmentsOf,
  );
  const total = diary.entries.length;
  const filtering = FILTER_KEYS.some((key) => filters[key] !== NO_FILTERS[key]);
  const foldedCount = FILTER_KEYS.filter(
    (key) => key !== 'text' && filters[key] !== NO_FILTERS[key],
  ).length;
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
      return (
        <div className={styles.loading}>
          <p className={text.muted}>Loading…</p>
          <div className={styles.placeholder} aria-hidden="true" />
          <div className={styles.placeholder} aria-hidden="true" />
        </div>
      );
    }
    if (total === 0) {
      return (
        <div className={styles.empty}>
          <h2>No entries yet</h2>
          <p className={text.muted}>
            Write down who, what and when while it’s fresh.{' '}
            <Link to="/entries/new">Log the first one.</Link>
          </p>
        </div>
      );
    }
    return (
      <>
        {filtering && (
          <p className={text.muted} role="status">
            Showing {visible.length} of {total} entries.
          </p>
        )}
        {visible.length === 0 && (
          <div className={styles.empty}>
            <p className={text.muted}>No entries match these filters.</p>
          </div>
        )}
        <ol className={styles.entries}>
          {visible.map((entry) => (
            <li key={entry.id}>
              <EntryCard
                entry={entry}
                people={diary.peopleById}
                responses={diary.responsesOf.get(entry.id) ?? NO_RESPONSES}
                evidence={evidenceCount(
                  entry.id,
                  diary.responsesOf.get(entry.id) ?? NO_RESPONSES,
                  diary.attachmentsOf,
                )}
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
    <div className={styles.timeline}>
      <h1>Timeline</h1>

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
        {/* Shown at phone width only, where the other filters fold away. */}
        <Button
          className={styles.toggle}
          aria-expanded={filtersOpen}
          aria-controls={moreFiltersId}
          onClick={() => setFiltersOpen((open) => !open)}
        >
          Filters{foldedCount > 0 && ` (${foldedCount})`}
        </Button>
        <div id={moreFiltersId} className={styles.more} data-open={filtersOpen || undefined}>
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
          <select
            aria-label="Response tag"
            value={filters.tag ?? ''}
            onChange={(e) => setFilter('tag', e.target.value || null)}
          >
            <option value="">Any response tag</option>
            {usedTags(diary.responses).map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
          <select
            aria-label="Outcome"
            value={filters.outcome ?? ''}
            onChange={(e) => setFilter('outcome', (e.target.value || null) as Outcome | null)}
          >
            <option value="">Any outcome</option>
            {OUTCOME_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Status"
            value={filters.status ?? ''}
            onChange={(e) => setFilter('status', (e.target.value || null) as EntryStatus | null)}
          >
            <option value="">Any status</option>
            {STATUS_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Screenshots"
            value={filters.evidence ? 'with' : ''}
            onChange={(e) => setFilter('evidence', e.target.value === 'with')}
          >
            <option value="">With or without screenshots</option>
            <option value="with">With screenshots</option>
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
        </div>
        {filtering && (
          <Button variant="quiet" className={styles.clear} onClick={() => setFilters(NO_FILTERS)}>
            Clear filters
          </Button>
        )}
      </form>

      {errorMessage && <Notice tone="error">{errorMessage}</Notice>}
      {diary.unreadableCount > 0 && (
        <Notice>
          {diary.unreadableCount}{' '}
          {diary.unreadableCount === 1 ? 'entry or response' : 'entries or responses'} couldn’t be
          read by this version of the app. They’re still in the database.
        </Notice>
      )}

      {renderEntries()}

      <ConfirmDialog
        isOpen={pendingDelete !== null}
        title={DELETE_TITLE}
        message={DELETE_WARNING}
        confirmLabel="Delete entry"
        onConfirm={() => pendingDelete && deleteEntry(pendingDelete)}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
