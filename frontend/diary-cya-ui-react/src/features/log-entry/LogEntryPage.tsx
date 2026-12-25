import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { createReply, createTopLevelPost } from '../../api/posts';
import { messageOf } from '../../core/http';
import { useCurrentUser } from '../../core/session';
import { useDiary } from '../../core/useDiary';
import type { ResponseData } from '../../diary/diary-schema';
import { ScreenshotRetry } from '../../shared/ScreenshotRetry';
import { type UnsavedScreenshots, uploadScreenshots } from '../../shared/screenshot-upload';
import { Button, buttonClassName } from '../../shared/ui/Button';
import { Notice } from '../../shared/ui/Notice';
import { EntryEditor } from './EntryEditor';
import { type EntryForm, firstResponseData, newEntryForm, toEntryData } from './entry-form';
import styles from './LogEntryPage.module.css';

/** "My response" after its entry saved and it didn't: kept, to retry without saving the entry twice. */
interface UnsavedResponse {
  bodyText: string;
  data: ResponseData;
  error: string;
}

/** What's left after the entry saved: screenshots and "My response" retry on their own. */
interface Unfinished {
  entryId: number;
  screenshots: UnsavedScreenshots | null;
  response: UnsavedResponse | null;
}

export function LogEntryPage() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const diary = useDiary();
  const [initial] = useState(() => newEntryForm(new Date()));
  const [unfinished, setUnfinished] = useState<Unfinished | null>(null);
  const [retrying, setRetrying] = useState(false);

  async function save(form: EntryForm, screenshots: readonly File[]) {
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
    finish({
      entryId: entry.id,
      screenshots: await uploadScreenshots(entry.id, screenshots),
      response: responseData
        ? await saveResponse(entry.id, form.response.bodyText.trim(), responseData)
        : null,
    });
  }

  /** Null once saved, else what to retry. */
  async function saveResponse(
    entryId: number,
    bodyText: string,
    data: ResponseData,
  ): Promise<UnsavedResponse | null> {
    try {
      await createReply(entryId, user!.id, bodyText, data);
      return null;
    } catch (err) {
      return { bodyText, data, error: messageOf(err, 'Could not save it.') };
    }
  }

  function finish(next: Unfinished) {
    if (next.screenshots || next.response) {
      setUnfinished(next);
    } else {
      navigate('/');
    }
  }

  async function retryResponse(state: Unfinished, response: UnsavedResponse) {
    setRetrying(true);
    const left = await saveResponse(state.entryId, response.bodyText, response.data);
    setRetrying(false);
    finish({ ...state, response: left });
  }

  if (unfinished) {
    const { response } = unfinished;
    return (
      <>
        <div className={styles.intro}>
          <h1>Entry saved</h1>
        </div>
        <div className={styles.unfinished}>
          {unfinished.screenshots && (
            <ScreenshotRetry
              unsaved={unfinished.screenshots}
              saved="The entry"
              onRetried={(left) => finish({ ...unfinished, screenshots: left })}
            />
          )}
          {response && (
            <div>
              <Notice tone="error">
                The entry is saved, but “My response” isn’t: {response.error}
              </Notice>
              <p className={styles.unsaved}>{response.bodyText}</p>
            </div>
          )}
          <div className={styles.retry}>
            <Link to={`/entries/${unfinished.entryId}`} className={buttonClassName('secondary')}>
              Open the entry
            </Link>
            {response && (
              <Button
                variant="primary"
                disabled={retrying}
                onClick={() => retryResponse(unfinished, response)}
              >
                {retrying ? 'Saving…' : 'Retry saving my response'}
              </Button>
            )}
          </div>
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
