import { Navigate, Route, Routes } from 'react-router';
import { RequireAuth } from './core/RequireAuth';
import { EntryDetailPage } from './features/entry-detail/EntryDetailPage';
import { EditEntryPage } from './features/log-entry/EditEntryPage';
import { LogEntryPage } from './features/log-entry/LogEntryPage';
import { LoginPage } from './features/login/LoginPage';
import { ResponsePage } from './features/responses/ResponsePage';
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
        <Route path="/entries/:id" element={<EntryDetailPage />} />
        <Route path="/entries/:id/edit" element={<EditEntryPage />} />
        <Route path="/entries/:id/responses/new" element={<ResponsePage />} />
        <Route path="/entries/:id/responses/:responseId/edit" element={<ResponsePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
