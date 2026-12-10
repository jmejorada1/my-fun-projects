import { Link, useNavigate } from 'react-router';
import { clearCurrentUser, useCurrentUser } from '../core/session';
import styles from './AppHeader.module.css';

export function AppHeader() {
  const user = useCurrentUser();
  const navigate = useNavigate();

  function logOut() {
    clearCurrentUser();
    navigate('/login', { replace: true });
  }

  return (
    <header className={styles.toolbar}>
      <nav className={styles.nav}>
        <Link to="/" className={styles.title}>
          CYA Diary
        </Link>
      </nav>
      <span className={styles.user}>
        {user && <span className={styles.username}>{user.username}</span>}
        <button type="button" onClick={logOut}>
          Log out
        </button>
      </span>
    </header>
  );
}
