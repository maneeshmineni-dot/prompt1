import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Bell, CheckCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { NotificationItem, PageKey } from '../types';

export function NotificationsPage({
  onNavigate,
  onRefreshCount,
}: {
  onNavigate: (page: PageKey) => void;
  onRefreshCount: () => void;
}) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const data = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(data.notifications);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function markRead(id: string, link: string) {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    onRefreshCount();
    if (link === '/matches') onNavigate('matches');
    else if (link === '/verification') onNavigate('verification');
    else if (link === '/admin') onNavigate('admin');
    else if (link === '/my-reports') onNavigate('my-reports');
    else await load();
  }

  async function markAllRead() {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    onRefreshCount();
    await load();
  }

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
          <p className="text-sm text-slate-500 mt-1">Alerts from the Notification Agent about matches, verifications, and handovers.</p>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <CheckCheck className="h-4 w-4" />
          Mark all read
        </button>
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : notifications.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center">
          <Bell className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700">You&apos;re all caught up</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => markRead(n.id, n.link)}
              className={`w-full text-left cursor-pointer rounded-2xl border p-4 transition ${
                n.is_read ? 'bg-white border-slate-200' : 'bg-blue-50/60 border-blue-200 shadow-xs'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    {!n.is_read && <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />}
                    <span className="text-sm font-bold text-slate-900">{n.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">{new Date(n.created_at).toLocaleDateString()}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </motion.div>
  );
}
