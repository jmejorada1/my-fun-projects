import { Link, useNavigate } from 'react-router';
import { clearCurrentUser, useCurrentUser } from '../core/session';
import { Button } from './ui/Button';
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
        <Button onClick={logOut}>Log out</Button>
      </span>
    </header>
  );
}
