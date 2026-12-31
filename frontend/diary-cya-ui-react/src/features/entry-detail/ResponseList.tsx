import { useId } from 'react';
import { Link } from 'react-router';
import { formatDateTime } from '../../diary/entry-fields';
import { responseHistory } from '../../diary/history';
import { responseFields } from '../../diary/response-fields';
import type { DiaryResponse } from '../../diary/responses';
import { type Attachment, NO_ATTACHMENTS } from '../../diary/screenshots';
import { responseTags } from '../../diary/tags';
import { EntryFieldList } from '../../shared/EntryFieldList';
import { ScreenshotList } from '../../shared/ScreenshotList';
import { TagChip } from '../../shared/TagChip';
import { buttonClassName } from '../../shared/ui/Button';
import { Notice } from '../../shared/ui/Notice';
import text from '../../shared/ui/Text.module.css';
import { useRevisions } from './useRevisions';
import { VersionList } from './VersionList';
import styles from './ResponseList.module.css';

/** The fields a response card lists; its text, time and tags show above them. */
const LISTED = new Set(['status', 'reportedTo', 'outcome', 'nextTime']);

interface ResponseListProps {
  entryId: number;
  /** Oldest first, so they read as the incident's story. */
  responses: readonly DiaryResponse[];
  attachmentsOf: ReadonlyMap<number, readonly Attachment[]>;
  onRemoveAttachment: (attachment: Attachment) => Promise<void>;
}

/** My responses to an entry, each editable and with its own history (spec §4.7, D5, D7). */
export function ResponseList({
  entryId,
  responses,
  attachmentsOf,
  onRemoveAttachment,
}: ResponseListProps) {
  const headingId = useId();
  return (
    <section className={styles.responses} aria-labelledby={headingId}>
      <div className={styles.heading}>
        <h2 id={headingId}>My responses</h2>
        <Link to={`/entries/${entryId}/responses/new`} className={buttonClassName('primary')}>
          Add response
        </Link>
      </div>
      {responses.length === 0 ? (
        <p className={text.muted}>
          None yet. Add what you did or said, then or later, and how it went.
        </p>
      ) : (
        <ol className={styles.list} aria-label="My responses, oldest first">
          {responses.map((response) => (
            <li key={response.id}>
              <ResponseCard
                response={response}
                attachments={attachmentsOf.get(response.id) ?? NO_ATTACHMENTS}
                onRemoveAttachment={onRemoveAttachment}
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

interface ResponseCardProps {
  response: DiaryResponse;
  attachments: readonly Attachment[];
  onRemoveAttachment: (attachment: Attachment) => Promise<void>;
}

function ResponseCard({ response, attachments, onRemoveAttachment }: ResponseCardProps) {
  const { data } = response;
  const when = formatDateTime(data.occurredAt);
  const tags = responseTags(data);
  const fields = responseFields(response).filter((f) => LISTED.has(f.key));

  return (
    <article className={styles.card}>
      <header className={styles.header}>
        <h3 className={styles.title}>
          <time dateTime={data.occurredAt}>{when}</time>
        </h3>
        {response.revision > 1 && (
          <span
            className={styles.badge}
            title={`Last edited ${formatDateTime(response.updatedAt)}`}
          >
            edited
          </span>
        )}
      </header>

      <p className={styles.body}>{response.bodyText}</p>

      {tags.length > 0 && (
        <ul className={styles.tags} aria-label="Tags">
          {tags.map(({ tag, group }) => (
            <li key={tag}>
              <TagChip tag={tag} group={group} />
            </li>
          ))}
        </ul>
      )}

      {fields.length > 0 && <EntryFieldList fields={fields} />}

      <ScreenshotList
        attachments={attachments}
        label={`Screenshots of the response: ${when}`}
        onRemove={onRemoveAttachment}
      />

      <footer className={styles.footer}>
        <span className={text.muted}>Recorded {formatDateTime(response.createdAt)}</span>
        <Link
          to={`/entries/${response.entryId}/responses/${response.id}/edit`}
          className={buttonClassName('quiet')}
          aria-label={`Edit response: ${when}`}
        >
          Edit
        </Link>
      </footer>

      {response.revision > 1 && <ResponseHistory response={response} />}
    </article>
  );
}

function ResponseHistory({ response }: { response: DiaryResponse }) {
  const { revisions, error } = useRevisions(response.id);
  const earlier = response.revision - 1;
  return (
    <details className={styles.history}>
      <summary>
        History: {earlier} earlier {earlier === 1 ? 'version' : 'versions'}
      </summary>
      {error && <Notice tone="error">{error}</Notice>}
      {!error && !revisions && <p className={text.muted}>Loading the history…</p>}
      {revisions && (
        <VersionList
          items={responseHistory(response, revisions)}
          label="Earlier versions of this response, newest first"
          level={4}
          textLabel="What it said I did"
        />
      )}
    </details>
  );
}
