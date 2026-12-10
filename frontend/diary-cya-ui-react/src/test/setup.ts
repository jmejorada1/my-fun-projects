import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { clearCurrentUser } from '../core/session';

afterEach(() => {
  clearCurrentUser();
  localStorage.clear();
});
