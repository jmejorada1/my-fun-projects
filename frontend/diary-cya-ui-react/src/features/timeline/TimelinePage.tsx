import { AppHeader } from '../../shared/AppHeader';
import styles from './TimelinePage.module.css';

export function TimelinePage() {
  return (
    <>
      <AppHeader />
      <main className={styles.timeline}>
        <h1>Timeline</h1>
        <p className={styles.empty}>No entries yet.</p>
      </main>
    </>
  );
}
