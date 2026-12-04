import { TestBed } from '@angular/core/testing';
import { AuthService, DiaryUser } from './auth.service';

const STORAGE_KEY = 'diary-cya-ui-angular.currentUser';
const user: DiaryUser = { id: 7, username: 'me', email: 'me@example.com' };

describe('AuthService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('starts logged out with empty storage', () => {
    expect(TestBed.inject(AuthService).currentUser()).toBeNull();
  });

  it('keeps the user in a signal and in localStorage', () => {
    const auth = TestBed.inject(AuthService);

    auth.setCurrentUser(user);

    expect(auth.currentUser()).toEqual(user);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(user);
  });

  it('restores the user from localStorage on start', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(user));

    expect(TestBed.inject(AuthService).currentUser()).toEqual(user);
  });

  it('clears both on logout', () => {
    const auth = TestBed.inject(AuthService);
    auth.setCurrentUser(user);

    auth.logout();

    expect(auth.currentUser()).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('starts logged out when storage holds invalid JSON', () => {
    localStorage.setItem(STORAGE_KEY, '{not json');

    expect(TestBed.inject(AuthService).currentUser()).toBeNull();
  });

  it('still logs in when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    const auth = TestBed.inject(AuthService);

    auth.setCurrentUser(user);

    expect(auth.currentUser()).toEqual(user);
  });
});
