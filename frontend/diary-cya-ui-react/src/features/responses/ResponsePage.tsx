import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { createReply, updatePost } from '../../api/posts';
import { useCurrentUser } from '../../core/session';
import { useDiary } from '../../core/useDiary';
import { formatDateTime } from '../../diary/entry-fields';
import { ScreenshotRetry } from '../../shared/ScreenshotRetry';
import { type UnsavedScreenshots, uploadScreenshots } from '../../shared/screenshot-upload';
import { buttonClassName } from '../../shared/ui/Button';
import text from '../../shared/ui/Text.module.css';
import { EntryNotFound } from '../entry-detail/EntryNotFound';
import styles from '../log-entry/LogEntryPage.module.css';
import {
  type ResponseForm,
  editResponseForm,
  editedResponseData,
  newResponseForm,
  toResponseData,
} from './response-form';
import { ResponseEditor } from './ResponseEditor';

/** Adds a response to an entry, or edits one. An edit keeps the version it replaces (spec §4.6). */
export function ResponsePage() {
  const params = useParams();
  const entryId = Number(params.id);
  const responseId = params.responseId === undefined ? null : Number(params.responseId);
  const navigate = useNavigate();
  const user = useCurrentUser();
  const diary = useDiary();
  const [now] = useState(() => new Date());
  const [unsaved, setUnsaved] = useState<UnsavedScreenshots | null>(null);

  const entry = diary.entries.find((e) => e.id === entryId);
  const response =
    responseId === null
      ? null
      : diary.responses.find((r) => r.id === responseId && r.entryId === entryId);

  if (diary.loading) {
    return <p className={text.muted}>Loading…</p>;
  }
  if (!entry || response === undefined) {
    return <EntryNotFound loadError={diary.loadError} />;
  }

  const detailPath = `/entries/${entry.id}`;
  const person = diary.peopleById.get(entry.personId)?.displayName ?? 'Unknown person';

  async function save(form: ResponseForm, screenshots: readonly File[]) {
    if (!user || !entry) {
      throw new Error('Log in again to save.');
    }
    const bodyText = form.bodyText.trim();
    const saved = response
      ? await updatePost(response.id, user.id, bodyText, editedResponseData(form, response))
      : await createReply(entry.id, user.id, bodyText, toResponseData(form));
    finish(await uploadScreenshots(saved.id, screenshots));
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
          <h1>{response ? 'Changes saved' : 'Response saved'}</h1>
        </div>
        <div className={styles.unfinished}>
          <ScreenshotRetry unsaved={unsaved} saved="The response" onRetried={finish} />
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
        <h1>{response ? 'Edit response' : 'Add a response'}</h1>
        <p className={styles.subtitle}>
          To {person}, {formatDateTime(entry.data.occurredAt)}.
          {response && ' Saving a change keeps the current version in its history.'}
        </p>
      </div>

      <ResponseEditor
        key={response?.id ?? 'new'}
        initial={response ? editResponseForm(response) : newResponseForm(now)}
        responses={diary.responses}
        attachedCount={response ? (diary.attachmentsOf.get(response.id)?.length ?? 0) : 0}
        submitLabel={response ? 'Save changes' : 'Save response'}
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
