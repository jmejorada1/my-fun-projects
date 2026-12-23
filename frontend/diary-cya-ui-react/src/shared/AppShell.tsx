import { Outlet } from 'react-router';
import { AppHeader } from './AppHeader';
import styles from './AppShell.module.css';

/** The header and page container around every screen after login. */
export function AppShell() {
  return (
    <>
      <AppHeader />
      <main className={styles.page}>
        <Outlet />
      </main>
    </>
  );
}
