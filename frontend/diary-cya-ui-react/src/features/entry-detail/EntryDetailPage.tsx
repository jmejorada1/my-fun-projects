import { useId } from 'react';
import { Link, useParams } from 'react-router';
import { useDiary } from '../../core/useDiary';
import { type NameOf, entryFields, formatDateTime } from '../../diary/entry-fields';
import { type Revision, entryHistory } from '../../diary/history';
import { NO_RESPONSES } from '../../diary/responses';
import { NO_ATTACHMENTS } from '../../diary/screenshots';
import { type DiaryEntry, daysLate } from '../../diary/timeline';
import { EntryFieldList } from '../../shared/EntryFieldList';
import { ScreenshotList } from '../../shared/ScreenshotList';
import { buttonClassName } from '../../shared/ui/Button';
import { Notice } from '../../shared/ui/Notice';
import text from '../../shared/ui/Text.module.css';
import { EntryNotFound } from './EntryNotFound';
import { ResponseList } from './ResponseList';
import { useRevisions } from './useRevisions';
import { VersionList } from './VersionList';
import styles from './EntryDetailPage.module.css';

/** Every field of one entry, my responses to it, and its earlier versions (spec §4.7, screen 4). */
export function EntryDetailPage() {
  const entryId = Number(useParams().id);
  const diary = useDiary();
  const entry = diary.entries.find((e) => e.id === entryId);
  const history = useRevisions(entry && entry.revision > 1 ? entry.id : null);
  const name: NameOf = (id) => diary.peopleById.get(id)?.displayName ?? `Unknown person #${id}`;

  if (diary.loading) {
    return <p className={text.muted}>Loading…</p>;
  }
  if (!entry) {
    return <EntryNotFound loadError={diary.loadError} />;
  }

  const person = diary.peopleById.get(entry.personId);
  const late = daysLate(entry);
  const fields = entryFields(entry, name).filter(
    (f) => f.key !== 'bodyText' && f.key !== 'occurredAt',
  );

  return (
    <>
      <p className={styles.back}>
        <Link to="/">← Timeline</Link>
      </p>

      <article className={styles.card}>
        <header className={styles.header}>
          <h1 className={styles.title}>{name(entry.personId)}</h1>
          {person && <span className={text.muted}>{person.context.displayName}</span>}
        </header>

        <dl className={styles.times}>
          <div>
            <dt>Happened</dt>
            <dd>
              <time dateTime={entry.data.occurredAt}>{formatDateTime(entry.data.occurredAt)}</time>
            </dd>
          </div>
          <div>
            <dt>Recorded</dt>
            <dd>
              <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time>
              {late !== null && ` · logged ${late} ${late === 1 ? 'day' : 'days'} later`}
            </dd>
          </div>
          {entry.revision > 1 && (
            <div>
              <dt>Last edited</dt>
              <dd>
                <time dateTime={entry.updatedAt}>{formatDateTime(entry.updatedAt)}</time>
              </dd>
            </div>
          )}
        </dl>

        <p className={styles.body}>{entry.bodyText}</p>

        {fields.length > 0 && <EntryFieldList fields={fields} />}

        <ScreenshotList
          attachments={diary.attachmentsOf.get(entry.id) ?? NO_ATTACHMENTS}
          label="Screenshots of the entry"
          onRemove={(a) => diary.removeAttachment(a.id)}
        />

        <footer className={styles.footer}>
          <Link to={`/entries/${entry.id}/edit`} className={buttonClassName('secondary')}>
            Edit entry
          </Link>
        </footer>
      </article>

      <ResponseList
        entryId={entry.id}
        responses={diary.responsesOf.get(entry.id) ?? NO_RESPONSES}
        attachmentsOf={diary.attachmentsOf}
        onRemoveAttachment={(a) => diary.removeAttachment(a.id)}
      />

      <History entry={entry} name={name} {...history} />
    </>
  );
}

interface HistoryProps {
  entry: DiaryEntry;
  name: NameOf;
  revisions: Revision[] | null;
  error: string | null;
}

function History(props: HistoryProps) {
  const headingId = useId();
  return (
    <section className={styles.history} aria-labelledby={headingId}>
      <h2 id={headingId}>History</h2>
      <HistoryBody {...props} />
    </section>
  );
}

function HistoryBody({ entry, name, revisions, error }: HistoryProps) {
  if (entry.revision === 1) {
    return (
      <p className={text.muted}>No edits yet. Each edit keeps the version it replaces here.</p>
    );
  }
  if (error) {
    return <Notice tone="error">{error}</Notice>;
  }
  if (!revisions) {
    return <p className={text.muted}>Loading the history…</p>;
  }
  return (
    <VersionList
      items={entryHistory(entry, revisions, name)}
      label="Earlier versions, newest first"
      level={3}
      textLabel="What it said happened"
    />
  );
}
