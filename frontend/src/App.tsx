import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './layouts/AppLayout';
import { AlternativesPage } from './pages/AlternativesPage';
import { CreateJourneyPage } from './pages/CreateJourneyPage';
import { DashboardPage } from './pages/DashboardPage';
import { JourneyMonitorPage } from './pages/JourneyMonitorPage';
import { LoginPage } from './pages/LoginPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { TrainSearchPage } from './pages/TrainSearchPage';
import { notificationsApi } from './services/api';

function ProtectedShell() {
  const { user, loading } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = useCallback(async () => {
    if (!user) return;
    try {
      const list = await notificationsApi.list();
      setUnreadCount(list.filter((n) => !n.readStatus).length);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    void refreshUnread();
  }, [refreshUnread]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Verifying session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <Routes>
      <Route element={<AppLayout unreadCount={unreadCount} />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/trains" element={<TrainSearchPage />} />
        <Route path="/journeys/new" element={<CreateJourneyPage />} />
        <Route path="/journeys/:journeyId" element={<JourneyMonitorPage />} />
        <Route path="/journeys/:journeyId/alternatives" element={<AlternativesPage />} />
        <Route
          path="/notifications"
          element={<NotificationsPage onUnreadChange={refreshUnread} />}
        />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/*" element={<ProtectedShell />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
