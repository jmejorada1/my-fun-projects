import { useState } from 'react';
import { useNavigate } from 'react-router';
import { createTopLevelPost } from '../../api/posts';
import { useCurrentUser } from '../../core/session';
import { useDiary } from '../../core/useDiary';
import { Notice } from '../../shared/ui/Notice';
import { EntryEditor } from './EntryEditor';
import { type EntryForm, newEntryForm, toEntryData } from './entry-form';
import styles from './LogEntryPage.module.css';

export function LogEntryPage() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const diary = useDiary();
  const [initial] = useState(() => newEntryForm(new Date()));

  async function save(form: EntryForm) {
    if (!user) {
      throw new Error('Log in again to save.');
    }
    await createTopLevelPost(form.personId!, user.id, form.bodyText.trim(), toEntryData(form));
    navigate('/');
  }

  return (
    <>
      <div className={styles.intro}>
        <h1>Log an entry</h1>
        <p className={styles.subtitle}>Who, what and when are enough for now. The rest can wait.</p>
      </div>

      {diary.loadError && <Notice tone="error">{diary.loadError}</Notice>}

      <EntryEditor diary={diary} initial={initial} submitLabel="Save entry" onSave={save} />
    </>
  );
}
