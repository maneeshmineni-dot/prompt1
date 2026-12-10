import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck, AlertTriangle, CheckCircle2, Send, MapPin, KeyRound, MessageSquare } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { RecoveryItem, User, VerificationItem } from '../types';

export function VerificationCenterPage({ user }: { user: User }) {
  const [verifications, setVerifications] = useState<VerificationItem[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryItem[]>([]);
  const [answersMap, setAnswersMap] = useState<Record<string, Record<string, string>>>({});
  const [chatDrafts, setChatDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadData() {
    setLoading(true);
    try {
      const data = await apiFetch<{ verifications: VerificationItem[]; recoveries: RecoveryItem[] }>('/api/verifications');
      setVerifications(data.verifications);
      setRecoveries(data.recoveries);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function submitAnswers(verId: string) {
    setBusyId(verId);
    setFeedback(null);
    try {
      const res = await apiFetch<{ status: string; confidenceScore: number; summary: string }>(`/api/verifications/${verId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers: answersMap[verId] || {} }),
      });
      setFeedback(`Verification evaluated: ${res.confidenceScore}% (${res.status.replace(/_/g, ' ')}). ${res.summary}`);
      await loadData();
    } finally {
      setBusyId(null);
    }
  }

  async function sendRecoveryMessage(recId: string) {
    const text = chatDrafts[recId]?.trim();
    if (!text) return;
    setBusyId(recId);
    try {
      await apiFetch(`/api/verifications/recoveries/${recId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      setChatDrafts((prev) => ({ ...prev, [recId]: '' }));
      await loadData();
    } finally {
      setBusyId(null);
    }
  }

  async function confirmHandover(recId: string) {
    setBusyId(recId);
    try {
      await apiFetch(`/api/verifications/recoveries/${recId}/confirm-handover`, { method: 'POST' });
      await loadData();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Ownership Verification &amp; Recovery Center</h1>
        <p className="text-sm text-slate-500 mt-1">
          Answer AI-generated questions based on hidden details. Verified claims proceed to safe handover coordination; uncertain claims escalate to an administrator.
        </p>
      </div>

      {feedback && (
        <div role="status" aria-live="polite" className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-sm text-blue-900 font-medium">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <>
          {/* Ownership Verification Section */}
          <section className="space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-blue-600" />
              Ownership Verification Requests ({verifications.length})
            </h2>

            {verifications.length === 0 ? (
              <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
                No active verification requests. Initiate one from the AI Match Center.
              </div>
            ) : (
              verifications.map((v) => (
                <div key={v.id} className="rounded-2xl bg-white border border-slate-200 p-6 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {v.lost_title} ↔ {v.found_title}
                      </div>
                      <div className="text-xs text-slate-500">
                        Claimant: {v.claimant_name} • Match Confidence: {v.overall_confidence}%
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                        v.status === 'passed' || v.status === 'admin_approved'
                          ? 'bg-emerald-50 text-emerald-700'
                          : v.status === 'flagged_for_admin'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {v.status === 'flagged_for_admin' && <AlertTriangle className="h-3.5 w-3.5" />}
                      {(v.status === 'passed' || v.status === 'admin_approved') && <CheckCircle2 className="h-3.5 w-3.5" />}
                      {v.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {v.status === 'pending_answers' && (v.claimant_id === user.id || user.role === 'admin') ? (
                    <div className="space-y-4">
                      {v.questions.map((q, idx) => (
                        <div key={q.id} className="space-y-1.5">
                          <label htmlFor={`ver-${v.id}-${q.id}`} className="block text-xs font-semibold text-slate-800">
                            Question {idx + 1}: {q.question}
                          </label>
                          <input
                            id={`ver-${v.id}-${q.id}`}
                            type="text"
                            value={answersMap[v.id]?.[q.id] || ''}
                            onChange={(e) =>
                              setAnswersMap((prev) => ({
                                ...prev,
                                [v.id]: { ...(prev[v.id] || {}), [q.id]: e.target.value },
                              }))
                            }
                            placeholder="Enter your answer..."
                            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      ))}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={busyId === v.id}
                          onClick={() => submitAnswers(v.id)}
                          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-blue-700 text-white px-5 py-2.5 text-xs font-semibold transition disabled:opacity-60"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {busyId === v.id ? 'Evaluating with AI...' : 'Submit Answers for AI Verification'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs space-y-1.5">
                      {v.confidence_score !== null && (
                        <div className="font-bold text-slate-900">Verification Confidence Score: {v.confidence_score}%</div>
                      )}
                      {v.evaluation_summary && <p className="text-slate-600">{v.evaluation_summary}</p>}
                      {v.admin_notes && <p className="text-blue-700 font-medium">Admin Note: {v.admin_notes}</p>}
                    </div>
                  )}
                </div>
              ))
            )}
          </section>

          {/* Recovery Coordination Section */}
          <section className="space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-emerald-600" />
              Recovery Coordination &amp; Safe Handover ({recoveries.length})
            </h2>

            {recoveries.length === 0 ? (
              <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
                No active recovery threads yet. Recovery begins automatically once ownership verification passes.
              </div>
            ) : (
              recoveries.map((r) => (
                <div key={r.id} className="rounded-2xl bg-white border border-slate-200 p-6 shadow-xs space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{r.lost_title}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-blue-600" />
                          {r.suggested_location}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md">
                          <KeyRound className="h-3 w-3" />
                          {r.pickup_code}
                        </span>
                      </div>
                    </div>

                    {r.status !== 'handover_confirmed' ? (
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => confirmHandover(r.id)}
                        className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold transition"
                      >
                        ✓ Confirm Safe Handover
                      </button>
                    ) : (
                      <span className="rounded-full bg-emerald-100 text-emerald-800 px-3 py-1 text-xs font-bold">
                        Recovered &amp; Closed
                      </span>
                    )}
                  </div>

                  {/* Messages */}
                  <div className="space-y-2 max-h-60 overflow-y-auto bg-slate-50 rounded-xl p-4 border border-slate-100">
                    {r.messages.map((msg) => (
                      <div key={msg.id} className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-xs">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold text-slate-900">
                            {msg.sender_name}{' '}
                            <span className="text-[10px] font-semibold uppercase text-blue-600">({msg.sender_role})</span>
                          </span>
                          <span className="text-[10px] text-slate-400">{new Date(msg.created_at).toLocaleString()}</span>
                        </div>
                        <p className="text-slate-700">{msg.text}</p>
                      </div>
                    ))}
                  </div>

                  {r.status !== 'handover_confirmed' && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        aria-label="Coordination message"
                        value={chatDrafts[r.id] || ''}
                        onChange={(e) => setChatDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))}
                        placeholder="Coordinate pickup time with finder/owner..."
                        className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => sendRecoveryMessage(r.id)}
                        className="rounded-xl bg-slate-900 text-white px-4 py-2 text-xs font-semibold hover:bg-blue-700"
                      >
                        Send
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </section>
        </>
      )}
    </motion.div>
  );
}
