import { Link, useNavigate, useParams } from 'react-router';
import { updatePost } from '../../api/posts';
import { useCurrentUser } from '../../core/session';
import { useDiary } from '../../core/useDiary';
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

  if (diary.loading) {
    return <p className={text.muted}>Loading…</p>;
  }
  if (!entry) {
    return <EntryNotFound loadError={diary.loadError} />;
  }

  const detailPath = `/entries/${entry.id}`;

  async function save(form: EntryForm) {
    if (!user || !entry) {
      throw new Error('Log in again to save.');
    }
    await updatePost(entry.id, user.id, form.bodyText.trim(), editedEntryData(form, entry));
    navigate(detailPath);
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
