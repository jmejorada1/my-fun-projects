import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { updatePost } from '../../api/posts';
import { useCurrentUser } from '../../core/session';
import { useDiary } from '../../core/useDiary';
import { ScreenshotRetry } from '../../shared/ScreenshotRetry';
import { type UnsavedScreenshots, uploadScreenshots } from '../../shared/screenshot-upload';
import { buttonClassName } from '../../shared/ui/Button';
import text from '../../shared/ui/Text.module.css';
import { EntryNotFound } from '../entry-detail/EntryNotFound';
import { EntryEditor } from './EntryEditor';
import { type EntryForm, editEntryForm, editedEntryData } from './entry-form';
import styles from './LogEntryPage.module.css';

/** Edits a saved entry. The API keeps the version it replaces (spec §4.6). */
export function EditEntryPage() {
  const entryId = Number(useParams().id);
  const navigate = useNavigate();
  const user = useCurrentUser();
  const diary = useDiary();
  const entry = diary.entries.find((e) => e.id === entryId);
  const [unsaved, setUnsaved] = useState<UnsavedScreenshots | null>(null);

  if (diary.loading) {
    return <p className={text.muted}>Loading…</p>;
  }
  if (!entry) {
    return <EntryNotFound loadError={diary.loadError} />;
  }

  const detailPath = `/entries/${entry.id}`;

  async function save(form: EntryForm, screenshots: readonly File[]) {
    if (!user || !entry) {
      throw new Error('Log in again to save.');
    }
    await updatePost(entry.id, user.id, form.bodyText.trim(), editedEntryData(form, entry));
    finish(await uploadScreenshots(entry.id, screenshots));
  }

  function finish(left: UnsavedScreenshots | null) {
    if (left) {
      setUnsaved(left);
    } else {
      navigate(detailPath);
    }
  }

  if (unsaved) {
    return (
      <>
        <div className={styles.intro}>
          <h1>Changes saved</h1>
        </div>
        <div className={styles.unfinished}>
          <ScreenshotRetry unsaved={unsaved} saved="The entry" onRetried={finish} />
          <div className={styles.retry}>
            <Link to={detailPath} className={buttonClassName('secondary')}>
              Open the entry
            </Link>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className={styles.intro}>
        <h1>Edit entry</h1>
        <p className={styles.subtitle}>
          Saving a change keeps the current version in this entry’s history.
        </p>
      </div>

      <EntryEditor
        key={entry.id}
        diary={diary}
        initial={editEntryForm(entry)}
        editing
        attachedCount={diary.attachmentsOf.get(entry.id)?.length ?? 0}
        submitLabel="Save changes"
        onSave={save}
        secondaryAction={
          <Link to={detailPath} className={buttonClassName('secondary')}>
            Cancel
          </Link>
        }
      />
    </>
  );
}
