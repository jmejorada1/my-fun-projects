import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { createReply, createTopLevelPost } from '../../api/posts';
import { messageOf } from '../../core/http';
import { useCurrentUser } from '../../core/session';
import { useDiary } from '../../core/useDiary';
import type { ResponseData } from '../../diary/diary-schema';
import { Button, buttonClassName } from '../../shared/ui/Button';
import { Notice } from '../../shared/ui/Notice';
import { EntryEditor } from './EntryEditor';
import { type EntryForm, firstResponseData, newEntryForm, toEntryData } from './entry-form';
import styles from './LogEntryPage.module.css';

/** "My response" after its entry saved and it didn't: kept, to retry without saving the entry twice. */
interface UnsavedResponse {
  entryId: number;
  bodyText: string;
  data: ResponseData;
  error: string;
}

export function LogEntryPage() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const diary = useDiary();
  const [initial] = useState(() => newEntryForm(new Date()));
  const [unsaved, setUnsaved] = useState<UnsavedResponse | null>(null);
  const [retrying, setRetrying] = useState(false);

  async function save(form: EntryForm) {
    if (!user) {
      throw new Error('Log in again to save.');
    }
    const entryData = toEntryData(form);
    const responseData = firstResponseData(form);
    const entry = await createTopLevelPost(
      form.personId!,
      user.id,
      form.bodyText.trim(),
      entryData,
    );
    if (responseData) {
      await saveResponse(entry.id, form.response.bodyText.trim(), responseData);
    } else {
      navigate('/');
    }
  }

  async function saveResponse(entryId: number, bodyText: string, data: ResponseData) {
    try {
      await createReply(entryId, user!.id, bodyText, data);
      navigate('/');
    } catch (err) {
      setUnsaved({ entryId, bodyText, data, error: messageOf(err, 'Could not save it.') });
    }
  }

  async function retry(response: UnsavedResponse) {
    setRetrying(true);
    await saveResponse(response.entryId, response.bodyText, response.data);
    setRetrying(false);
  }

  if (unsaved) {
    return (
      <>
        <div className={styles.intro}>
          <h1>Entry saved</h1>
        </div>
        <Notice tone="error">The entry is saved, but “My response” isn’t: {unsaved.error}</Notice>
        <p className={styles.unsaved}>{unsaved.bodyText}</p>
        <div className={styles.retry}>
          <Link to={`/entries/${unsaved.entryId}`} className={buttonClassName('secondary')}>
            Open the entry
          </Link>
          <Button variant="primary" disabled={retrying} onClick={() => retry(unsaved)}>
            {retrying ? 'Saving…' : 'Retry saving my response'}
          </Button>
        </div>
      </>
    );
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
