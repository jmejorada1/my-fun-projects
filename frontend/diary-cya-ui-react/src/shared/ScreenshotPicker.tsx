import { type DragEvent, useEffect, useId, useRef, useState } from 'react';
import { MAX_SCREENSHOTS, SCREENSHOT_TYPES, formatSize } from '../diary/screenshots';
import { pickScreenshots } from './screenshot-picker';
import { Button } from './ui/Button';
import { Notice } from './ui/Notice';
import text from './ui/Text.module.css';
import { useObjectUrl } from './useObjectUrl';
import styles from './ScreenshotPicker.module.css';

interface ScreenshotPickerProps {
  /** Picked, not yet uploaded: they're attached once the form saves. */
  value: readonly File[];
  onChange: (files: readonly File[]) => void;
  /** Screenshots the post already has; they count toward the limit. */
  attachedCount?: number;
}

/**
 * Pick screenshots by the file picker, drag and drop, or paste (A6). Paste
 * works anywhere on the page: a paste that holds files adds them, and any
 * other paste goes on to the field as usual.
 */
export function ScreenshotPicker({ value, onChange, attachedCount = 0 }: ScreenshotPickerProps) {
  const inputId = useId();
  const [refused, setRefused] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const latest = useRef({ value, onChange, attachedCount });
  latest.current = { value, onChange, attachedCount };
  const room = MAX_SCREENSHOTS - attachedCount - value.length;

  async function add(files: readonly File[]) {
    const before = latest.current;
    const result = await pickScreenshots(
      files,
      MAX_SCREENSHOTS - before.attachedCount - before.value.length,
    );
    setRefused(result.refused);
    if (result.accepted.length > 0) {
      latest.current.onChange([...latest.current.value, ...result.accepted]);
    }
  }

  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const files = [...(event.clipboardData?.files ?? [])];
      if (files.length > 0) {
        event.preventDefault();
        void add(files);
      }
    }
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void add([...event.dataTransfer.files]);
  }

  return (
    <div
      className={styles.picker}
      data-dragging={dragging || undefined}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={drop}
    >
      <p className={text.muted}>
        Paste, drop or choose PNG, JPEG or WebP images: up to 10 MB each and {MAX_SCREENSHOTS} in
        all. They’re kept exactly as they are, with a hash to prove it.
        {attachedCount > 0 && ` ${attachedCount} already attached.`}
      </p>
      <div className={styles.choose}>
        <input
          id={inputId}
          type="file"
          multiple
          accept={SCREENSHOT_TYPES}
          className={text.visuallyHidden}
          disabled={room <= 0}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            void add(files);
          }}
        />
        <label htmlFor={inputId} className={styles.button} data-disabled={room <= 0 || undefined}>
          Choose screenshots
        </label>
        <span className={text.muted} aria-live="polite">
          {room > 0 ? `${room} more can be attached.` : 'No more can be attached.'}
        </span>
      </div>
      {refused.length > 0 && (
        <Notice tone="error">
          {refused.length === 1 ? refused[0] : <RefusedList messages={refused} />}
        </Notice>
      )}
      {value.length > 0 && (
        <ul className={styles.list} aria-label="Screenshots to attach">
          {value.map((file, i) => (
            <li key={`${i}-${file.name}-${file.size}`}>
              <PickedFile file={file} onRemove={() => onChange(value.filter((f) => f !== file))} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RefusedList({ messages }: { messages: string[] }) {
  return (
    <ul className={styles.refused}>
      {messages.map((message, i) => (
        <li key={i}>{message}</li>
      ))}
    </ul>
  );
}

function PickedFile({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useObjectUrl(file);
  return (
    <div className={styles.file}>
      {url && <img className={styles.thumbnail} src={url} alt="" />}
      <span className={styles.fileName}>{file.name}</span>
      <span className={text.muted}>{formatSize(file.size)}</span>
      <Button variant="quiet" aria-label={`Remove ${file.name}`} onClick={onRemove}>
        Remove
      </Button>
    </div>
  );
}
