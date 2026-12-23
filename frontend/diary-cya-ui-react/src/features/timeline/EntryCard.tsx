import { Link } from 'react-router';
import { CATEGORIES, SETTINGS, SEVERITIES, type Severity } from '../../diary/diary-schema';
import { type EntryFieldKey, entryFields, formatDateTime } from '../../diary/entry-fields';
import { type DiaryEntry, type Person, daysLate, needsDetails } from '../../diary/timeline';
import { EntryFieldList } from '../../shared/EntryFieldList';
import { Button, buttonClassName } from '../../shared/ui/Button';
import { Chip } from '../../shared/ui/Chip';
import text from '../../shared/ui/Text.module.css';
import styles from './EntryCard.module.css';

/** What "More" shows: everything the card's header and tags don't. */
const MORE_FIELDS = new Set<EntryFieldKey>([
  'source',
  'involvedIds',
  'witnessIds',
  'quotes',
  'actionableFeedback',
  'impact',
  'feelings',
]);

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
  const more = entryFields(entry, name).filter((f) => MORE_FIELDS.has(f.key));

  return (
    <article className={styles.card}>
      <header className={styles.header}>
        <div className={styles.who}>
          <strong className={styles.name}>{name(entry.personId)}</strong>
          {person && <span className={text.muted}>· {person.context.displayName}</span>}
          {data.setting && <span className={text.muted}>· {SETTINGS[data.setting]}</span>}
        </div>
        <div className={styles.when}>
          <time dateTime={data.occurredAt}>{formatDateTime(data.occurredAt)}</time>
          {late !== null && (
            <span className={styles.badge} title={`Recorded ${formatDateTime(entry.createdAt)}`}>
              logged {late} {late === 1 ? 'day' : 'days'} later
            </span>
          )}
          {needsDetails(entry) && (
            <span className={`${styles.badge} ${styles.needsDetails}`}>needs details</span>
          )}
          {entry.revision > 1 && (
            <span className={styles.badge} title={`Last edited ${formatDateTime(entry.updatedAt)}`}>
              edited
            </span>
          )}
        </div>
      </header>

      <p className={styles.body}>{entry.bodyText}</p>

      {(data.categories.length > 0 || data.severity) && (
        <ul className={styles.tags}>
          {data.categories.map((c) => (
            <li key={c}>
              <Chip>{CATEGORIES[c]}</Chip>
            </li>
          ))}
          {data.severity && <SeverityMeter level={data.severity} />}
        </ul>
      )}

      {more.length > 0 && (
        <details>
          <summary>More</summary>
          <div className={styles.more}>
            <EntryFieldList fields={more} />
          </div>
        </details>
      )}

      <footer className={styles.footer}>
        <span className={text.muted}>Recorded {formatDateTime(entry.createdAt)}</span>
        <span className={styles.actions}>
          <Link
            to={`/entries/${entry.id}`}
            className={buttonClassName('quiet')}
            aria-label={`Details: ${name(entry.personId)}, ${formatDateTime(entry.data.occurredAt)}`}
          >
            Details
          </Link>
          <Button variant="quietDanger" disabled={deleting} onClick={() => onDelete(entry)}>
            {deleting ? 'Deleting…' : 'Delete'}
          </Button>
        </span>
      </footer>
    </article>
  );
}

/** The level as text, with a meter beside it that adds nothing for a screen reader. */
function SeverityMeter({ level }: { level: Severity }) {
  return (
    <li className={styles.severity}>
      <span className={styles.meter} aria-hidden="true">
        {SEVERITIES.map((n) => (
          <span key={n} data-filled={n <= level || undefined} />
        ))}
      </span>
      Severity {level}/5
    </li>
  );
}
