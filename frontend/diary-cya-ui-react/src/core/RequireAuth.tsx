import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useCurrentUser } from './session';

/** Sends anyone not logged in to /login. */
export function RequireAuth({ children }: { children: ReactNode }) {
  return useCurrentUser() ? children : <Navigate to="/login" replace />;
}
