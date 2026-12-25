import { useState } from 'react';
import { messageOf } from '../core/http';
import { formatDateTime } from '../diary/entry-fields';
import { type Attachment, formatSize } from '../diary/screenshots';
import { Button } from './ui/Button';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Notice } from './ui/Notice';
import text from './ui/Text.module.css';
import { useAttachmentContent } from './useAttachmentContent';
import { useObjectUrl } from './useObjectUrl';
import styles from './ScreenshotList.module.css';

export const REMOVE_TITLE = 'Remove this screenshot?';
export const REMOVE_WARNING =
  'It disappears from the diary but stays in the database, with its hash. ' +
  'Remove it only if it was attached by mistake.';

interface ScreenshotListProps {
  attachments: readonly Attachment[];
  /** Names the list, e.g. "Screenshots of the entry". */
  label: string;
  onRemove: (attachment: Attachment) => Promise<void>;
}

/** Screenshots as evidence: each with its upload time, size and SHA-256 (spec §4.5, N3). */
export function ScreenshotList({ attachments, label, onRemove }: ScreenshotListProps) {
  const [pending, setPending] = useState<Attachment | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(attachment: Attachment) {
    setPending(null);
    setRemovingId(attachment.id);
    setError(null);
    try {
      await onRemove(attachment);
    } catch (err) {
      setError(messageOf(err, 'Could not remove the screenshot.'));
    } finally {
      setRemovingId(null);
    }
  }

  if (attachments.length === 0) {
    return null;
  }
  return (
    <>
      {error && <Notice tone="error">{error}</Notice>}
      <ul className={styles.list} aria-label={label}>
        {attachments.map((attachment) => (
          <li key={attachment.id}>
            <Screenshot
              attachment={attachment}
              removing={removingId === attachment.id}
              onRemove={() => removingId === null && setPending(attachment)}
            />
          </li>
        ))}
      </ul>
      <ConfirmDialog
        isOpen={pending !== null}
        title={REMOVE_TITLE}
        message={REMOVE_WARNING}
        confirmLabel="Remove screenshot"
        onConfirm={() => pending && remove(pending)}
        onCancel={() => setPending(null)}
      />
    </>
  );
}

interface ScreenshotProps {
  attachment: Attachment;
  removing: boolean;
  onRemove: () => void;
}

function Screenshot({ attachment, removing, onRemove }: ScreenshotProps) {
  const { blob, error } = useAttachmentContent(attachment.id);
  const url = useObjectUrl(blob);
  const name = attachment.originalFilename;

  return (
    <figure className={styles.screenshot}>
      <div className={styles.frame}>
        {error && (
          <Notice tone="error">
            Couldn’t load {name}: {error}
          </Notice>
        )}
        {!error && !url && <p className={text.muted}>Loading the screenshot…</p>}
        {url && <img className={styles.image} src={url} alt={`Screenshot: ${name}`} />}
      </div>
      <figcaption className={styles.caption}>
        <span className={styles.name}>{name}</span>
        <span className={text.muted}>
          Uploaded{' '}
          <time dateTime={attachment.createdAt}>{formatDateTime(attachment.createdAt)}</time> ·{' '}
          {formatSize(attachment.sizeBytes)}
        </span>
        <dl className={styles.hash}>
          <dt>SHA-256</dt>
          <dd>
            <code>{attachment.sha256}</code>
          </dd>
        </dl>
        <span className={styles.actions}>
          {url && (
            <a href={url} download={name} className={styles.download}>
              Download
            </a>
          )}
          <Button
            variant="quietDanger"
            disabled={removing}
            aria-label={`Remove screenshot: ${name}`}
            onClick={onRemove}
          >
            {removing ? 'Removing…' : 'Remove'}
          </Button>
        </span>
      </figcaption>
    </figure>
  );
}
