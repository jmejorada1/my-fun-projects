import { Injectable, signal } from '@angular/core';

export interface DiaryUser {
  id: number;
  username: string;
  email: string;
}

const STORAGE_KEY = 'diary-cya-ui-angular.currentUser';

/**
 * Who is logged in. Placeholder auth with no password or token, as in the
 * IMDB app; the API calls live in UserService.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly currentUserSignal = signal<DiaryUser | null>(readFromStorage());
  readonly currentUser = this.currentUserSignal.asReadonly();

  setCurrentUser(user: DiaryUser): void {
    this.currentUserSignal.set(user);
    writeToStorage(user);
  }

  logout(): void {
    this.currentUserSignal.set(null);
    writeToStorage(null);
  }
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
    // Storage is optional; the signal holds the user.
  }
}
