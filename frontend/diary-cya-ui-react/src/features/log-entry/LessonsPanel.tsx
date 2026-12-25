import { OUTCOMES } from '../../diary/diary-schema';
import { formatDateTime } from '../../diary/entry-fields';
import { type DiaryResponse, LESSON_LIMIT, lessonsFor } from '../../diary/responses';
import type { DiaryEntry } from '../../diary/timeline';
import text from '../../shared/ui/Text.module.css';
import editor from './EntryEditor.module.css';
import styles from './LessonsPanel.module.css';

interface LessonsPanelProps {
  personId: number;
  personName: string;
  entries: DiaryEntry[];
  responsesOf: ReadonlyMap<number, readonly DiaryResponse[]>;
}

/**
 * Outcomes and "next time" notes from my responses to earlier entries about
 * this person, newest first (spec §4.7, D8). Collapsed, and absent when there
 * are none, so quick capture stays quick.
 */
export function LessonsPanel({ personId, personName, entries, responsesOf }: LessonsPanelProps) {
  const { lessons, total } = lessonsFor(personId, entries, responsesOf);
  if (total === 0) {
    return null;
  }
  return (
    <details className={editor.section}>
      <summary className={editor.sectionTitle}>
        Lessons from earlier incidents with {personName} ({total})
      </summary>
      <div className={editor.sectionBody}>
        <ol className={styles.lessons} aria-label="Lessons, newest first">
          {lessons.map((lesson) => (
            <li key={lesson.responseId} className={styles.lesson}>
              <p className={text.muted}>
                <time dateTime={lesson.occurredAt}>{formatDateTime(lesson.occurredAt)}</time>
                {lesson.outcome && ` · ${OUTCOMES[lesson.outcome]}`}
              </p>
              {lesson.nextTime && (
                <p className={styles.nextTime}>
                  <span className={styles.label}>Next time:</span> {lesson.nextTime}
                </p>
              )}
              <p className={text.muted}>What I did: {lesson.bodyText}</p>
            </li>
          ))}
        </ol>
        {total > LESSON_LIMIT && (
          <p className={text.muted}>
            The newest {LESSON_LIMIT} of {total}.
          </p>
        )}
      </div>
    </details>
  );
}
