import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Sparkles,
  PackageSearch,
  ShieldQuestion,
  Bot,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { apiFetch } from '../lib/api';
import type { AgentLogItem, AiMode, PageKey } from '../types';

interface DashboardData {
  aiMode: AiMode;
  stats: {
    totalLost: number;
    totalFound: number;
    potentialMatches: number;
    recoveredItems: number;
    pendingVerifications: number;
  };
  recentAgentLogs: AgentLogItem[];
  recentItems: Array<{
    id: string;
    type: 'lost' | 'found';
    title: string;
    category: string;
    location_name: string;
    status: string;
    created_at: string;
  }>;
  categoryBreakdown: Array<{ category: string; count: number }>;
}

export function HomeDashboard({ onNavigate }: { onNavigate: (page: PageKey) => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<DashboardData>('/api/dashboard')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-white border border-slate-200" />
      </div>
    );
  }

  const kpis = [
    { label: 'Total Lost Items', value: data.stats.totalLost, icon: AlertCircle, color: 'text-rose-600 bg-rose-50' },
    { label: 'Total Found Items', value: data.stats.totalFound, icon: PackageSearch, color: 'text-blue-600 bg-blue-50' },
    { label: 'Potential AI Matches', value: data.stats.potentialMatches, icon: Sparkles, color: 'text-indigo-600 bg-indigo-50' },
    { label: 'Recovered Items', value: data.stats.recoveredItems, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'Pending Verifications', value: data.stats.pendingVerifications, icon: ShieldQuestion, color: 'text-amber-600 bg-amber-50' },
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {/* Welcome & Quick Actions */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-blue-900 p-6 lg:p-8 text-white shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight">Smart Lost &amp; Found Command Center</h1>
            <p className="mt-1.5 text-sm text-slate-300 max-w-2xl">
              Autonomous 6-agent pipeline analyzing images, semantic descriptions, timestamps, and campus coordinates to reunite belongings safely.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('report-lost')}
              className="rounded-xl bg-white text-slate-900 hover:bg-blue-50 px-4 py-2.5 text-sm font-semibold transition"
            >
              + Report Lost Item
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report-found')}
              className="rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-4 py-2.5 text-sm font-semibold transition"
            >
              + Report Found Item
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className={`rounded-xl p-2.5 ${k.color}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="text-2xl font-bold text-slate-900">{k.value}</span>
              </div>
              <div className="mt-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">{k.label}</div>
            </div>
          );
        })}
      </div>

      {/* Charts + Recent Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Reports by Category</h2>
              <p className="text-xs text-slate-500">Distribution of lost &amp; found items across campus</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('matches')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
            >
              Open AI Match Center <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.categoryBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#2563eb" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900">Recent Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('browse')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Browse All
            </button>
          </div>
          <div className="space-y-3">
            {data.recentItems.map((it) => (
              <div key={it.id} className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 p-3 border border-slate-100">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        it.type === 'lost' ? 'bg-rose-100 text-rose-700' : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {it.type}
                    </span>
                    <span className="truncate text-sm font-semibold text-slate-800">{it.title}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 truncate">{it.location_name}</div>
                </div>
                <span className="shrink-0 rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 capitalize">
                  {it.status.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Live Multi-Agent AI Activity Feed */}
      <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Multi-Agent AI Execution Log</h2>
              <p className="text-xs text-slate-500">Real-time trace of autonomous agent decisions and reasoning</p>
            </div>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              data.aiMode === 'gemini' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
            }`}
          >
            {data.aiMode === 'gemini' ? 'Live Gemini AI' : 'Mock Heuristic Mode'}
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {data.recentAgentLogs.slice(0, 6).map((log) => (
            <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded-lg">
                    {log.agent_name}
                  </span>
                  <span className="text-sm font-medium text-slate-800">{log.action}</span>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase ${
                      log.ai_mode === 'gemini' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {log.ai_mode}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{log.decision_summary}</p>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400 shrink-0">
                <Clock className="h-3.5 w-3.5" />
                <span>{log.duration_ms}ms</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
