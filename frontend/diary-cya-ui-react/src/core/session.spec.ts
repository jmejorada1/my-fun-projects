import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALICE } from '../test/fixtures';

const STORAGE_KEY = 'diary-cya-ui-react.currentUser';

// The user is read from storage when the module loads, so these tests load a fresh copy.
async function freshSession() {
  vi.resetModules();
  return import('./session');
}

describe('session', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('starts logged out with empty storage', async () => {
    const { getCurrentUser } = await freshSession();
    expect(getCurrentUser()).toBeNull();
  });

  it('restores the user saved by an earlier visit', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ALICE));
    const { getCurrentUser } = await freshSession();
    expect(getCurrentUser()).toEqual(ALICE);
  });

  it('starts logged out when storage holds invalid JSON', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    const { getCurrentUser } = await freshSession();
    expect(getCurrentUser()).toBeNull();
  });

  it('saves the user on login and removes it on logout', async () => {
    const { getCurrentUser, setCurrentUser, clearCurrentUser } = await freshSession();

    setCurrentUser(ALICE);
    expect(getCurrentUser()).toEqual(ALICE);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(ALICE);

    clearCurrentUser();
    expect(getCurrentUser()).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('keeps the user in memory when storage throws', async () => {
    const { getCurrentUser, setCurrentUser } = await freshSession();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });

    setCurrentUser(ALICE);

    expect(getCurrentUser()).toEqual(ALICE);
  });

  it('re-renders subscribers on login and logout', async () => {
    const { useCurrentUser, setCurrentUser, clearCurrentUser } = await freshSession();
    const { result, unmount } = renderHook(() => useCurrentUser());
    expect(result.current).toBeNull();

    act(() => setCurrentUser(ALICE));
    expect(result.current).toEqual(ALICE);

    act(() => clearCurrentUser());
    expect(result.current).toBeNull();
    unmount();
  });
});
