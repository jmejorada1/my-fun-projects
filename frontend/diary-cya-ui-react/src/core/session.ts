import { useSyncExternalStore } from 'react';

export interface DiaryUser {
  id: number;
  username: string;
  email: string;
}

const STORAGE_KEY = 'diary-cya-ui-react.currentUser';
const listeners = new Set<() => void>();
let currentUser: DiaryUser | null = readFromStorage();

/**
 * Who is logged in. Placeholder auth with no password or token, as in the
 * other UIs; the API calls live in `api/users.ts`.
 */
export function getCurrentUser(): DiaryUser | null {
  return currentUser;
}

export function setCurrentUser(user: DiaryUser): void {
  update(user);
}

export function clearCurrentUser(): void {
  update(null);
}

/** Re-renders the calling component when someone logs in or out. */
export function useCurrentUser(): DiaryUser | null {
  return useSyncExternalStore(subscribe, getCurrentUser);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function update(user: DiaryUser | null): void {
  currentUser = user;
  writeToStorage(user);
  listeners.forEach((listener) => listener());
}

function readFromStorage(): DiaryUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as DiaryUser) : null;
  } catch {
    // Storage unavailable or corrupt: start logged out.
    return null;
  }
}

function writeToStorage(user: DiaryUser | null): void {
  try {
    if (user) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage is optional; the module variable holds the user.
  }
}
