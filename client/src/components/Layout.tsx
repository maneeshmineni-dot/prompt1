import { useState } from 'react';
import {
  LayoutDashboard,
  FilePlus2,
  PackageCheck,
  Search,
  Sparkles,
  Bell,
  FolderKanban,
  ShieldCheck,
  ShieldAlert,
  LogOut,
  Menu,
  X,
  Bot,
} from 'lucide-react';
import type { AiMode, PageKey, User } from '../types';

interface LayoutProps {
  user: User;
  aiMode: AiMode;
  dbMode: 'supabase' | 'sqlite';
  activePage: PageKey;
  unreadNotifications: number;
  onNavigate: (page: PageKey) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function Layout({
  user,
  aiMode,
  dbMode,
  activePage,
  unreadNotifications,
  onNavigate,
  onLogout,
  children,
}: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ key: PageKey; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number; adminOnly?: boolean }> = [
    { key: 'dashboard', label: 'Home Dashboard', icon: LayoutDashboard },
    { key: 'report-lost', label: 'Report Lost Item', icon: FilePlus2 },
    { key: 'report-found', label: 'Report Found Item', icon: PackageCheck },
    { key: 'browse', label: 'Browse Items', icon: Search },
    { key: 'matches', label: 'AI Match Center', icon: Sparkles },
    { key: 'verification', label: 'Verification Center', icon: ShieldCheck },
    { key: 'my-reports', label: 'My Reports', icon: FolderKanban },
    { key: 'notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications },
    { key: 'admin', label: 'Admin Dashboard', icon: ShieldAlert, adminOnly: true },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || user.role === 'admin');

  const SidebarContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      <div className="flex items-center justify-between px-5 py-5 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-600/30">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white">ReclaimAI</div>
            <div className="text-[11px] text-slate-400">Smart Lost &amp; Found</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden text-slate-400 hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* AI & Database Mode Indicator */}
      <div className="px-4 pt-4 space-y-2">
        <div
          className={`rounded-xl px-3 py-2 text-xs border ${
            aiMode === 'gemini'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <span className={`h-2 w-2 rounded-full ${aiMode === 'gemini' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            {aiMode === 'gemini' ? 'Live Gemini AI Mode' : 'Mock Heuristic AI Mode'}
          </div>
          <div className="mt-0.5 text-[11px] opacity-80">
            {aiMode === 'gemini' ? 'Gemini 3.8 Flash + Embedding 2' : 'No API key set — labelled simulation'}
          </div>
        </div>
        <div
          className={`rounded-xl px-3 py-1.5 text-[11px] border flex items-center justify-between ${
            dbMode === 'supabase'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-slate-800/70 border-slate-700 text-slate-300'
          }`}
        >
          <span className="font-semibold">{dbMode === 'supabase' ? 'Supabase + pgvector' : 'Local SQLite Fallback'}</span>
          <span className="uppercase text-[10px] opacity-80">{dbMode}</span>
        </div>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.key;
          return (
            <button
              key={item.key}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                onNavigate(item.key);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                active
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                  : 'text-slate-300 hover:bg-slate-900 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {item.label}
              </span>
              {item.badge && item.badge > 0 ? (
                <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-bold text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-800/80 p-4">
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-white">{user.name}</div>
            <div className="truncate text-xs text-slate-400 capitalize">
              {user.role} • {user.department}
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out"
            title="Sign out"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 h-full">{SidebarContent}</div>
          <div className="flex-1 bg-slate-950/60 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200 px-4 lg:px-8 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-sm font-semibold text-slate-800 capitalize">
              {visibleNav.find((n) => n.key === activePage)?.label || 'Dashboard'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              aria-label={`Notifications (${unreadNotifications} unread)`}
              className="relative rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 transition"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center">
                  {unreadNotifications}
                </span>
              )}
            </button>
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                user.role === 'admin' ? 'bg-slate-900 text-white' : 'bg-blue-50 text-blue-700 border border-blue-200'
              }`}
            >
              {user.role === 'admin' ? 'Administrator' : 'Member'}
            </span>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto focus:outline-none">{children}</main>
      </div>
    </div>
  );
}
