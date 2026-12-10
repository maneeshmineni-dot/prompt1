import { lazy, Suspense, useEffect, useState } from 'react';
import { apiFetch, getToken, setToken } from './lib/api';
import { AuthScreen } from './components/AuthScreen';
import { Layout } from './components/Layout';
import type { AiMode, NotificationItem, PageKey, User } from './types';

const HomeDashboard = lazy(() => import('./pages/HomeDashboard').then((m) => ({ default: m.HomeDashboard })));
const ReportItemPage = lazy(() => import('./pages/ReportItemPage').then((m) => ({ default: m.ReportItemPage })));
const BrowseItemsPage = lazy(() => import('./pages/BrowseItemsPage').then((m) => ({ default: m.BrowseItemsPage })));
const AiMatchCenterPage = lazy(() => import('./pages/AiMatchCenterPage').then((m) => ({ default: m.AiMatchCenterPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const MyReportsPage = lazy(() => import('./pages/MyReportsPage').then((m) => ({ default: m.MyReportsPage })));
const VerificationCenterPage = lazy(() =>
  import('./pages/VerificationCenterPage').then((m) => ({ default: m.VerificationCenterPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);

function PageLoader() {
  return (
    <div role="status" aria-live="polite" className="py-16 text-center text-sm font-medium text-slate-500">
      Loading view...
    </div>
  );
}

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
      <div role="status" aria-live="polite" className="min-h-screen flex items-center justify-center bg-slate-50 text-sm font-medium text-slate-600">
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
      <Suspense fallback={<PageLoader />}>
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
      </Suspense>
    </Layout>
  );
}

export default App;
