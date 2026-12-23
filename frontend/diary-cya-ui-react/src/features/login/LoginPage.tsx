import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { findUserByUsername, registerUser } from '../../api/users';
import { AppHttpError, messageOf } from '../../core/http';
import { setCurrentUser } from '../../core/session';
import { Button } from '../../shared/ui/Button';
import styles from './LoginPage.module.css';

const USERNAME_MAX = 64;
const EMAIL_MAX = 255;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Finds the user by username; if there's none, asks for an email and registers them. */
export function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [registering, setRegistering] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const trimmedUsername = username.trim();
  const usernameInvalid = trimmedUsername === '' || trimmedUsername.length > USERNAME_MAX;
  const emailInvalid = !EMAIL_PATTERN.test(email) || email.length > EMAIL_MAX;
  const formInvalid = usernameInvalid || (registering && emailInvalid);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setShowFieldErrors(true);
    if (submitting || formInvalid) {
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const user = registering
        ? await registerUser(trimmedUsername, email)
        : await findUserByUsername(trimmedUsername);
      setCurrentUser(user);
      navigate('/', { replace: true });
    } catch (err) {
      handleFailure(err);
    } finally {
      setSubmitting(false);
    }
  }

  function handleFailure(err: unknown) {
    if (!registering && err instanceof AppHttpError && err.status === 404) {
      setRegistering(true);
      setShowFieldErrors(false);
      return;
    }
    setErrorMessage(messageOf(err, registering ? 'Registration failed.' : 'Login failed.'));
  }

  function useAnotherUsername() {
    setRegistering(false);
    setShowFieldErrors(false);
    setErrorMessage(null);
  }

  return (
    <main className={styles.login}>
      <h1>CYA Diary</h1>
      <p className={styles.subtitle}>A private record of what happened, and what I did about it.</p>

      <form className={styles.form} onSubmit={submit} noValidate>
        <label htmlFor="username">Username</label>
        <input
          id="username"
          type="text"
          autoComplete="username"
          value={username}
          readOnly={registering}
          aria-invalid={showFieldErrors && usernameInvalid}
          onChange={(e) => setUsername(e.target.value)}
        />
        {showFieldErrors && usernameInvalid && (
          <p className={styles.fieldError}>Enter a username of up to {USERNAME_MAX} characters.</p>
        )}

        {registering && (
          <>
            <p className={styles.hint}>
              No account is called “{trimmedUsername}” yet. Add an email to create it.
            </p>
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              aria-invalid={showFieldErrors && emailInvalid}
              onChange={(e) => setEmail(e.target.value)}
            />
            {showFieldErrors && emailInvalid && (
              <p className={styles.fieldError}>Enter a valid email address.</p>
            )}
          </>
        )}

        {errorMessage && (
          <p className={styles.fieldError} role="alert">
            {errorMessage}
          </p>
        )}

        <Button type="submit" variant="primary" className={styles.submit} disabled={submitting}>
          {submitLabel(registering, submitting)}
        </Button>
        {registering && (
          <Button variant="quiet" onClick={useAnotherUsername}>
            Use a different username
          </Button>
        )}
      </form>
    </main>
  );
}

function submitLabel(registering: boolean, submitting: boolean): string {
  if (registering) {
    return submitting ? 'Creating account…' : 'Create account';
  }
  return submitting ? 'Signing in…' : 'Sign in';
}
