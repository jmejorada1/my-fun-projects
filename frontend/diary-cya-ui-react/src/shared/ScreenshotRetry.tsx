import { useState } from 'react';
import { type UnsavedScreenshots, uploadScreenshots } from './screenshot-upload';
import { Button } from './ui/Button';
import { Notice } from './ui/Notice';
import styles from './ScreenshotRetry.module.css';

interface ScreenshotRetryProps {
  unsaved: UnsavedScreenshots;
  /** What was saved without them, e.g. "The entry". */
  saved: string;
  /** Called with what's still unsaved, or null once every screenshot is attached. */
  onRetried: (unsaved: UnsavedScreenshots | null) => void;
}

/** After a post saved but a screenshot didn't: the files, kept, and a retry that adds only them. */
export function ScreenshotRetry({ unsaved, saved, onRetried }: ScreenshotRetryProps) {
  const [retrying, setRetrying] = useState(false);
  const count = unsaved.files.length;
  const noun = count === 1 ? 'screenshot' : 'screenshots';

  async function retry() {
    setRetrying(true);
    const left = await uploadScreenshots(unsaved.postId, unsaved.files);
    setRetrying(false);
    onRetried(left);
  }

  return (
    <div className={styles.retry}>
      <Notice tone="error">
        {saved} is saved, but {count} {noun} {count === 1 ? 'isn’t' : 'aren’t'}: {unsaved.error}
      </Notice>
      <ul className={styles.files} aria-label="Screenshots not attached yet">
        {unsaved.files.map((file, i) => (
          <li key={`${i}-${file.name}`}>{file.name}</li>
        ))}
      </ul>
      <Button variant="primary" disabled={retrying} onClick={retry}>
        {retrying
          ? 'Uploading…'
          : `Retry uploading ${count === 1 ? 'the screenshot' : `${count} screenshots`}`}
      </Button>
    </div>
  );
}
