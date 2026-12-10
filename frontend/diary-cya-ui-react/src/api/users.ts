import { apiRequest } from '../core/http';
import type { DiaryUser } from '../core/session';

/** Fails with status 404 when no user has that username. */
export function findUserByUsername(username: string): Promise<DiaryUser> {
  return apiRequest(`/dev/users/by-username/${encodeURIComponent(username)}`);
}

/** Fails with status 409 when the username or email is taken. */
export function registerUser(username: string, email: string): Promise<DiaryUser> {
  return apiRequest('/dev/users', { method: 'POST', body: { username, email } });
}
