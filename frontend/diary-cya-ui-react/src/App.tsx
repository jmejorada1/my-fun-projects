import { Navigate, Route, Routes } from 'react-router';
import { RequireAuth } from './core/RequireAuth';
import { LogEntryPage } from './features/log-entry/LogEntryPage';
import { LoginPage } from './features/login/LoginPage';
import { TimelinePage } from './features/timeline/TimelinePage';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <TimelinePage />
          </RequireAuth>
        }
      />
      <Route
        path="/entries/new"
        element={
          <RequireAuth>
            <LogEntryPage />
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
