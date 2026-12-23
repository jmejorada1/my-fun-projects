import { Navigate, Route, Routes } from 'react-router';
import { RequireAuth } from './core/RequireAuth';
import { LogEntryPage } from './features/log-entry/LogEntryPage';
import { LoginPage } from './features/login/LoginPage';
import { TimelinePage } from './features/timeline/TimelinePage';
import { AppShell } from './shared/AppShell';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path="/" element={<TimelinePage />} />
        <Route path="/entries/new" element={<LogEntryPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
