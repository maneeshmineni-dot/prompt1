import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Sparkles, ShieldCheck, MapPin, Clock, ArrowRight, Image as ImageIcon, FileText, Tag } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { MatchItem, PageKey } from '../types';

function ScoreBar({ label, score, icon: Icon }: { label: string; score: number; icon: React.ComponentType<{ className?: string }> }) {
  const barColor = score >= 85 ? 'bg-emerald-500' : score >= 70 ? 'bg-blue-600' : 'bg-amber-500';
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5 font-medium text-slate-700">
          <Icon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          {label}
        </span>
        <span className="font-bold text-slate-900">{score}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={score}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full rounded-full bg-slate-100 overflow-hidden"
      >
        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}

export function AiMatchCenterPage({ onNavigate }: { onNavigate: (page: PageKey) => void }) {
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [initiatingId, setInitiatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ matches: MatchItem[] }>('/api/matches')
      .then((d) => setMatches(d.matches))
      .finally(() => setLoading(false));
  }, []);

  async function handleInitiateVerification(matchId: string) {
    setError(null);
    setInitiatingId(matchId);
    try {
      await apiFetch('/api/verifications/initiate', {
        method: 'POST',
        body: JSON.stringify({ matchId }),
      });
      onNavigate('verification');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setInitiatingId(null);
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Sparkles className="h-6 w-6 text-blue-600" />
          AI Match Center
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Side-by-side multimodal comparison across vision embeddings, semantic NLP, category, geo-distance, and time proximity. Ownership is never auto-declared without verification.
        </p>
      </div>

      {error && <div role="alert" aria-live="assertive" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}

      {loading ? (
        <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : matches.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center">
          <Sparkles className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700">No potential AI matches for your reports yet</p>
          <p className="text-xs text-slate-500 mt-1">Report a lost or found item to trigger the Matching Agent.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {matches.map((m) => (
            <div key={m.id} className="rounded-2xl bg-white border border-slate-200 p-6 shadow-xs space-y-5">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3 flex-wrap">
                  <span
                    className={`rounded-2xl px-4 py-1.5 text-sm font-extrabold ${
                      m.overall_confidence >= 85
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-blue-50 text-blue-700 border border-blue-200'
                    }`}
                  >
                    {m.overall_confidence}% Potential Match
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                      m.ai_mode === 'gemini' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {m.ai_mode === 'gemini' ? 'Gemini AI' : 'Mock AI'}
                  </span>
                  <span className="rounded-full bg-slate-100 px-3 py-0.5 text-xs font-semibold text-slate-700 capitalize">
                    Status: {m.status}
                  </span>
                </div>

                {m.status === 'pending' ? (
                  <button
                    type="button"
                    disabled={initiatingId === m.id}
                    onClick={() => handleInitiateVerification(m.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-blue-700 text-white px-4 py-2 text-xs font-semibold transition disabled:opacity-60"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {initiatingId === m.id ? 'Generating Questions...' : 'Initiate Ownership Verification'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('verification')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 px-4 py-2 text-xs font-semibold hover:bg-blue-100"
                  >
                    Open in Verification Center →
                  </button>
                )}
              </div>

              {/* Side-by-Side Comparison */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Lost Item */}
                <div className="rounded-xl bg-rose-50/40 border border-rose-200/80 p-4 flex gap-4">
                  <div className="h-24 w-24 shrink-0 rounded-xl bg-white border border-rose-100 overflow-hidden">
                    {m.lost_images?.[0] ? (
                      <img src={m.lost_images[0]} alt={m.lost_title} className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-[11px] text-slate-400">No Photo</div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="inline-block rounded-md bg-rose-600 text-white px-2 py-0.5 text-[10px] font-bold uppercase">
                      Lost Report
                    </span>
                    <h3 className="mt-1 text-sm font-bold text-slate-900">{m.lost_title}</h3>
                    <p className="mt-1 text-xs text-slate-600">{m.lost_description}</p>
                    <div className="mt-2 text-[11px] text-slate-500">
                      <MapPin className="inline h-3 w-3 mr-1" />
                      {m.lost_location} • Reported by {m.lost_user_name}
                    </div>
                  </div>
                </div>

                {/* Found Item */}
                <div className="rounded-xl bg-blue-50/40 border border-blue-200/80 p-4 flex gap-4">
                  <div className="h-24 w-24 shrink-0 rounded-xl bg-white border border-blue-100 overflow-hidden">
                    {m.found_images?.[0] ? (
                      <img src={m.found_images[0]} alt={m.found_title} className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-[11px] text-slate-400">No Photo</div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="inline-block rounded-md bg-blue-600 text-white px-2 py-0.5 text-[10px] font-bold uppercase">
                      Found Report
                    </span>
                    <h3 className="mt-1 text-sm font-bold text-slate-900">{m.found_title}</h3>
                    <p className="mt-1 text-xs text-slate-600">{m.found_description}</p>
                    <div className="mt-2 text-[11px] text-slate-500">
                      <MapPin className="inline h-3 w-3 mr-1" />
                      {m.found_location} • Submitted by {m.found_user_name}
                    </div>
                  </div>
                </div>
              </div>

              {/* 5-Axis Visual Indicators */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-2">
                <ScoreBar label="Image Similarity" score={m.image_score} icon={ImageIcon} />
                <ScoreBar label="Description Match" score={m.description_score} icon={FileText} />
                <ScoreBar label="Category & Visual" score={m.category_visual_score} icon={Tag} />
                <ScoreBar label={`Location (${m.distance_meters}m)`} score={m.location_score} icon={MapPin} />
                <ScoreBar label={`Time (${m.time_diff_hours}h)`} score={m.time_score} icon={Clock} />
              </div>

              {/* AI Comparison & Next Action */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs space-y-1.5">
                <div className="font-semibold text-slate-800">AI Comparison Analysis</div>
                <p className="text-slate-600">{m.ai_comparison}</p>
                <div className="pt-1 text-blue-700 font-semibold">Recommended Next Action: {m.recommended_action}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}
