import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldAlert, Users, Bot, FileCheck2, CheckCircle, XCircle, Clock } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AgentLogItem, User } from '../types';

interface AdminOverview {
  users: User[];
  verifications: Array<{
    id: string;
    match_id: string;
    claimant_name: string;
    claimant_email: string;
    overall_confidence: number;
    confidence_score: number | null;
    evaluation_summary: string | null;
    status: string;
    lost_title: string;
    lost_private: string;
    found_title: string;
    found_private: string;
    questions: Array<{ id: string; question: string }>;
    answers: Record<string, string> | null;
  }>;
  agentLogs: AgentLogItem[];
  auditLogs: Array<{
    id: string;
    actor_name: string;
    actor_role: string;
    action: string;
    target_type: string;
    target_id: string;
    details: string;
    created_at: string;
  }>;
}

export function AdminDashboardPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<'claims' | 'users' | 'agents' | 'audit'>('claims');
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await apiFetch<AdminOverview>('/api/admin/overview');
      setData(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleDecision(verId: string, decision: 'approve' | 'reject') {
    const notes = notesMap[verId]?.trim() || '';
    await apiFetch(`/api/admin/verifications/${verId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, notes }),
    });
    await load();
  }

  async function toggleUserStatus(u: User) {
    const nextStatus = u.status === 'active' ? 'suspended' : 'active';
    await apiFetch(`/api/admin/users/${u.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await load();
  }

  if (loading || !data) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <ShieldAlert className="h-6 w-6 text-slate-900" />
          Administrator Command Center
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Review uncertain/flagged ownership claims, manage platform users, and inspect AI agent &amp; security audit logs.
        </p>
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Admin sections" className="flex flex-wrap gap-2">
        {[
          { id: 'claims', label: `Claims & Verifications (${data.verifications.length})`, icon: FileCheck2 },
          { id: 'users', label: `Users (${data.users.length})`, icon: Users },
          { id: 'agents', label: `AI Agent Logs (${data.agentLogs.length})`, icon: Bot },
          { id: 'audit', label: `Audit Trail (${data.auditLogs.length})`, icon: ShieldAlert },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                tab === t.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'claims' && (
        <div className="space-y-4">
          {data.verifications.map((v) => (
            <div key={v.id} className="rounded-2xl bg-white border border-slate-200 p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {v.lost_title} ↔ {v.found_title}
                  </div>
                  <div className="text-xs text-slate-500">
                    Claimant: {v.claimant_name} ({v.claimant_email}) • AI Match: {v.overall_confidence}% • Verification Score:{' '}
                    {v.confidence_score ?? 'Pending'}%
                  </div>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-800 capitalize">
                  {v.status.replace(/_/g, ' ')}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200">
                  <div className="font-bold text-slate-800 mb-1">Ground Truth Private Clues</div>
                  <p className="text-slate-600">
                    <strong>Lost:</strong> {v.lost_private || 'None'}
                  </p>
                  <p className="text-slate-600 mt-1">
                    <strong>Found:</strong> {v.found_private || 'None'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200">
                  <div className="font-bold text-slate-800 mb-1">Claimant Answers</div>
                  {v.answers ? (
                    v.questions.map((q) => (
                      <div key={q.id} className="mb-1.5">
                        <div className="text-slate-500">{q.question}</div>
                        <div className="font-semibold text-slate-900">{v.answers?.[q.id] || '—'}</div>
                      </div>
                    ))
                  ) : (
                    <span className="text-slate-400">Awaiting claimant answers</span>
                  )}
                </div>
              </div>

              {v.status === 'flagged_for_admin' && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-3 pt-2">
                  <input
                    type="text"
                    aria-label={`Admin decision notes for ${v.lost_title}`}
                    value={notesMap[v.id] || ''}
                    onChange={(e) => setNotesMap((prev) => ({ ...prev, [v.id]: e.target.value }))}
                    placeholder="Optional admin decision notes..."
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleDecision(v.id, 'reject')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 px-4 py-2 text-xs font-semibold hover:bg-rose-100"
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    Reject Claim
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision(v.id, 'approve')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-semibold hover:bg-emerald-700"
                  >
                    <CheckCircle className="h-4 w-4" aria-hidden="true" />
                    Approve &amp; Initiate Recovery
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th scope="col" className="px-5 py-3">Name</th>
                <th scope="col" className="px-5 py-3">Email</th>
                <th scope="col" className="px-5 py-3">Role</th>
                <th scope="col" className="px-5 py-3">Department</th>
                <th scope="col" className="px-5 py-3">Status</th>
                <th scope="col" className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3.5 font-semibold text-slate-900">{u.name}</td>
                  <td className="px-5 py-3.5 text-slate-600">{u.email}</td>
                  <td className="px-5 py-3.5 uppercase font-semibold text-blue-700">{u.role}</td>
                  <td className="px-5 py-3.5 text-slate-600">{u.department}</td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-semibold capitalize ${
                        u.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {u.role !== 'admin' && (
                      <button
                        type="button"
                        onClick={() => toggleUserStatus(u)}
                        className="rounded-lg border border-slate-200 px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {u.status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'agents' && (
        <div className="rounded-2xl bg-white border border-slate-200 divide-y divide-slate-100 shadow-xs">
          {data.agentLogs.map((log) => (
            <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded-lg">{log.agent_name}</span>
                  <span className="font-semibold text-slate-800">{log.action}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      log.ai_mode === 'gemini' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {log.ai_mode}
                  </span>
                </div>
                <div className="mt-1 text-slate-500">Input: {log.input_summary}</div>
                <div className="mt-0.5 text-slate-700 font-medium">Decision: {log.decision_summary}</div>
              </div>
              <div className="text-slate-400 shrink-0 flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {log.duration_ms}ms
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div className="rounded-2xl bg-white border border-slate-200 divide-y divide-slate-100 shadow-xs">
          {data.auditLogs.map((a) => (
            <div key={a.id} className="p-4 flex items-center justify-between gap-4 text-xs">
              <div>
                <span className="font-bold text-slate-900">{a.action}</span>{' '}
                <span className="text-slate-600">
                  by {a.actor_name} ({a.actor_role})
                </span>
                <div className="text-slate-500 mt-0.5">{a.details}</div>
              </div>
              <span className="text-slate-400 shrink-0">{new Date(a.created_at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}
