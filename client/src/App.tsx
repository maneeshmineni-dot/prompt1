import { useEffect, useState } from 'react';
import { apiFetch, getToken, setToken } from './lib/api';
import { AuthScreen } from './components/AuthScreen';
import { Layout } from './components/Layout';
import { HomeDashboard } from './pages/HomeDashboard';
import { ReportItemPage } from './pages/ReportItemPage';
import { BrowseItemsPage } from './pages/BrowseItemsPage';
import { AiMatchCenterPage } from './pages/AiMatchCenterPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { MyReportsPage } from './pages/MyReportsPage';
import { VerificationCenterPage } from './pages/VerificationCenterPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import type { AiMode, NotificationItem, PageKey, User } from './types';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activePage, setActivePage] = useState<PageKey>('dashboard');
  const [aiMode, setAiMode] = useState<AiMode>('mock');
  const [dbMode, setDbMode] = useState<'supabase' | 'sqlite'>('sqlite');
  const [unreadCount, setUnreadCount] = useState(0);

  async function loadNotificationsCount() {
    try {
      const data = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setUnreadCount(data.notifications.filter((n) => !n.is_read).length);
    } catch {
      // Ignore if unauthenticated
    }
  }

  useEffect(() => {
    apiFetch<{ aiMode: AiMode; dbMode?: 'supabase' | 'sqlite' }>('/api/health')
      .then((h) => {
        setAiMode(h.aiMode);
        if (h.dbMode) setDbMode(h.dbMode);
      })
      .catch(() => {});

    if (!getToken()) {
      setAuthChecking(false);
      return;
    }

    apiFetch<{ user: User }>('/api/auth/me')
      .then((d) => {
        setUser(d.user);
        loadNotificationsCount();
      })
      .catch(() => setToken(null))
      .finally(() => setAuthChecking(false));
  }, []);

  function handleLoginSuccess(loggedInUser: User) {
    setUser(loggedInUser);
    setActivePage('dashboard');
    loadNotificationsCount();
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setUnreadCount(0);
  }

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm font-medium text-slate-500">
        Loading ReclaimAI...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onSuccess={handleLoginSuccess} />;
  }

  return (
    <Layout
      user={user}
      aiMode={aiMode}
      dbMode={dbMode}
      activePage={activePage}
      unreadNotifications={unreadCount}
      onNavigate={(page) => {
        setActivePage(page);
        loadNotificationsCount();
      }}
      onLogout={handleLogout}
    >
      {activePage === 'dashboard' && <HomeDashboard onNavigate={setActivePage} />}
      {activePage === 'report-lost' && <ReportItemPage mode="lost" onNavigate={setActivePage} />}
      {activePage === 'report-found' && <ReportItemPage mode="found" onNavigate={setActivePage} />}
      {activePage === 'browse' && <BrowseItemsPage />}
      {activePage === 'matches' && <AiMatchCenterPage onNavigate={setActivePage} />}
      {activePage === 'notifications' && (
        <NotificationsPage onNavigate={setActivePage} onRefreshCount={loadNotificationsCount} />
      )}
      {activePage === 'my-reports' && <MyReportsPage />}
      {activePage === 'verification' && <VerificationCenterPage user={user} />}
      {activePage === 'admin' && user.role === 'admin' && <AdminDashboardPage />}
    </Layout>
  );
}

export default App;
