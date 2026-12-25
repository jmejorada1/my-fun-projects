import { formatDateTime } from '../../diary/entry-fields';
import type { FieldChange, HistoryItem } from '../../diary/history';
import text from '../../shared/ui/Text.module.css';
import styles from './EntryDetailPage.module.css';

interface VersionListProps {
  items: HistoryItem[];
  /** The list's accessible name. */
  label: string;
  /** The heading level of each version, one below the section's. */
  level: 3 | 4;
  /** Leads the text of a version this app can't compare, e.g. "What it said happened". */
  textLabel: string;
}

/** Earlier versions, newest first, each with what the edit that replaced it changed. */
export function VersionList({ items, label, level, textLabel }: VersionListProps) {
  const Heading = level === 3 ? 'h3' : 'h4';
  return (
    <ol className={styles.versions} aria-label={label}>
      {items.map((item) => (
        <li key={item.revisionNumber}>
          <article className={styles.version}>
            <Heading className={styles.versionTitle}>Version {item.revisionNumber}</Heading>
            <p className={text.muted}>
              Saved {formatDateTime(item.createdAt)}, replaced {formatDateTime(item.supersededAt)}
            </p>
            <VersionChanges item={item} textLabel={textLabel} />
          </article>
        </li>
      ))}
    </ol>
  );
}

function VersionChanges({ item, textLabel }: { item: HistoryItem; textLabel: string }) {
  if (item.changes === null) {
    return (
      <>
        <p>This app can’t compare this version. {textLabel}:</p>
        <p className={styles.body}>{item.bodyText}</p>
      </>
    );
  }
  if (item.changes.length === 0) {
    return <p>The edit changed nothing this app shows.</p>;
  }
  return (
    <>
      <p>The edit that replaced it changed:</p>
      <dl className={styles.changes}>
        {item.changes.map((change) => (
          <Change key={change.label} change={change} />
        ))}
      </dl>
    </>
  );
}

function Change({ change }: { change: FieldChange }) {
  return (
    <div className={styles.change}>
      <dt>{change.label}</dt>
      <dd>
        <span className={styles.side}>Before</span> <span>{shown(change.before)}</span>
      </dd>
      <dd>
        <span className={styles.side}>After</span> <span>{shown(change.after)}</span>
      </dd>
    </div>
  );
}

function shown(values: string[]): string {
  return values.length > 0 ? values.join('\n') : 'Not set';
}
