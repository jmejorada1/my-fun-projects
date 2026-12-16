import { CATEGORIES, SETTINGS, SOURCES } from '../../diary/diary-schema';
import { type DiaryEntry, type Person, daysLate, needsDetails } from '../../diary/timeline';
import styles from './EntryCard.module.css';

interface EntryCardProps {
  entry: DiaryEntry;
  people: ReadonlyMap<number, Person>;
  deleting: boolean;
  onDelete: (entry: DiaryEntry) => void;
}

export function EntryCard({ entry, people, deleting, onDelete }: EntryCardProps) {
  const { data } = entry;
  const name = (id: number) => people.get(id)?.displayName ?? `Unknown person #${id}`;
  const person = people.get(entry.personId);
  const late = daysLate(entry);
  const toldBy = data.toldById ? name(data.toldById) : null;
  const feedback =
    data.actionableFeedback === undefined ? null : data.actionableFeedback ? 'Yes' : 'No';
  const hasMore = Boolean(
    data.source ||
    data.involvedIds.length ||
    data.witnessIds.length ||
    data.quotes.length ||
    feedback ||
    data.impact ||
    data.feelings,
  );

  return (
    <article className={styles.card}>
      <header className={styles.header}>
        <div className={styles.row}>
          <strong>{name(entry.personId)}</strong>
          {person && <span className={styles.muted}>· {person.context.displayName}</span>}
          {data.setting && <span className={styles.muted}>· {SETTINGS[data.setting]}</span>}
        </div>
        <div className={styles.row}>
          <time dateTime={data.occurredAt}>{formatDateTime(data.occurredAt)}</time>
          {late !== null && (
            <span className={styles.badge} title={`Recorded ${formatDateTime(entry.createdAt)}`}>
              logged {late} {late === 1 ? 'day' : 'days'} later
            </span>
          )}
          {needsDetails(entry) && (
            <span className={`${styles.badge} ${styles.needsDetails}`}>needs details</span>
          )}
        </div>
      </header>

      <p className={styles.body}>{entry.bodyText}</p>

      {(data.categories.length > 0 || data.severity) && (
        <ul className={styles.tags}>
          {data.categories.map((c) => (
            <li key={c} className={styles.chip}>
              {CATEGORIES[c]}
            </li>
          ))}
          {data.severity && <li className={styles.chip}>Severity {data.severity}/5</li>}
        </ul>
      )}

      {hasMore && (
        <details>
          <summary>More</summary>
          <dl className={styles.details}>
            {data.source && (
              <>
                <dt>How I know</dt>
                <dd>
                  {SOURCES[data.source]}
                  {toldBy && ` (told by ${toldBy})`}
                </dd>
              </>
            )}
            {data.involvedIds.length > 0 && (
              <>
                <dt>Others involved</dt>
                <dd>{data.involvedIds.map(name).join(', ')}</dd>
              </>
            )}
            {data.witnessIds.length > 0 && (
              <>
                <dt>Witnesses</dt>
                <dd>{data.witnessIds.map(name).join(', ')}</dd>
              </>
            )}
            {data.quotes.length > 0 && (
              <>
                <dt>Exact words</dt>
                {data.quotes.map((quote, i) => (
                  <dd key={i}>“{quote}”</dd>
                ))}
              </>
            )}
            {feedback && (
              <>
                <dt>Actionable or positive feedback given</dt>
                <dd>{feedback}</dd>
              </>
            )}
            {data.impact && (
              <>
                <dt>Impact</dt>
                <dd>{data.impact}</dd>
              </>
            )}
            {data.feelings && (
              <>
                <dt>How it made me feel</dt>
                <dd>{data.feelings}</dd>
              </>
            )}
          </dl>
        </details>
      )}

      <footer className={styles.header}>
        <span className={styles.muted}>Recorded {formatDateTime(entry.createdAt)}</span>
        <button
          type="button"
          className={styles.delete}
          disabled={deleting}
          onClick={() => onDelete(entry)}
        >
          {deleting ? 'Deleting…' : 'Delete'}
        </button>
      </footer>
    </article>
  );
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
