import { useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck, Sparkles, Lock, Mail, User as UserIcon, Building2, ArrowRight } from 'lucide-react';
import { apiFetch, setToken } from '../lib/api';
import type { User } from '../types';

interface AuthScreenProps {
  onSuccess: (user: User) => void;
}

const DEMO_ACCOUNTS = [
  {
    label: 'Maya Chen (Owner)',
    email: 'maya.chen@university.edu',
    role: 'Lost Smartphone & AirPods',
  },
  {
    label: 'Alex Rivera (Finder)',
    email: 'alex.rivera@university.edu',
    role: 'Found Smartphone & AirPods',
  },
  {
    label: 'Dr. Elena Vance (Admin)',
    email: 'admin@university.edu',
    role: 'Campus Security Admin',
  },
];

export function AuthScreen({ onSuccess }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('maya.chen@university.edu');
  const [password, setPassword] = useState('Demo@1234');
  const [department, setDepartment] = useState('Computer Science');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { name, email, password, department };
      const data = await apiFetch<{ token: string; user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setToken(data.token);
      onSuccess(data.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function quickDemoLogin(demoEmail: string) {
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: demoEmail, password: 'Demo@1234' }),
      });
      setToken(data.token);
      onSuccess(data.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col lg:flex-row">
      {/* Left Hero Panel */}
      <div className="lg:w-1/2 p-8 lg:p-16 flex flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 border-b lg:border-b-0 lg:border-r border-slate-800">
        <div>
          <div className="inline-flex items-center gap-2.5 rounded-full bg-blue-500/10 border border-blue-400/25 px-3.5 py-1.5 text-xs font-semibold text-blue-300">
            <Sparkles className="h-3.5 w-3.5" />
            Multi-Agent AI Lost &amp; Found Ecosystem
          </div>
          <h1 className="mt-6 text-3xl lg:text-5xl font-bold tracking-tight text-white leading-tight">
            ReclaimAI
          </h1>
          <p className="mt-4 text-slate-300 text-base lg:text-lg max-w-xl leading-relaxed">
            Autonomous multimodal matching, privacy-preserving ownership verification, and coordinated recovery for campuses and public venues.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            { title: '6 Specialized AI Agents', desc: 'Vision, Semantic NLP, Multimodal Matching, Verification, Notification & Recovery.' },
            { title: 'Zero-Leak Verification', desc: 'Hidden identifying clues are never exposed publicly before ownership checks.' },
            { title: 'Explainable Confidence', desc: '5-axis scoring across image, description, category, time & geo-distance.' },
            { title: 'Human-in-the-Loop Admin', desc: 'Uncertain claims automatically escalate to campus security administrators.' },
          ].map((feat) => (
            <div key={feat.title} className="rounded-xl bg-white/5 border border-white/10 p-4">
              <div className="text-sm font-semibold text-white">{feat.title}</div>
              <div className="mt-1 text-xs text-slate-400 leading-relaxed">{feat.desc}</div>
            </div>
          ))}
        </div>

        <div className="mt-8 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Role-Based Access Control • Full Audit Trail • Explainable AI Logs</span>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="lg:w-1/2 bg-slate-50 text-slate-900 flex items-center justify-center p-6 lg:p-12">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white rounded-2xl shadow-xl shadow-slate-200/70 border border-slate-200 p-8"
        >
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                {mode === 'login' ? 'Sign in to ReclaimAI' : 'Create your account'}
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                {mode === 'login' ? 'Access your reports, AI matches, and verifications' : 'Join your campus or venue recovery network'}
              </p>
            </div>
          </div>

          {error && (
            <div role="alert" aria-live="assertive" className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">Full Name</label>
                  <div className="relative">
                    <UserIcon className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" aria-hidden="true" />
                    <input
                      id="auth-name"
                      type="text"
                      required
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Jordan Taylor"
                      className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="auth-dept" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">Department / Affiliation</label>
                  <div className="relative">
                    <Building2 className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" aria-hidden="true" />
                    <input
                      id="auth-dept"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="Computer Science"
                      className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" aria-hidden="true" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">Password</label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" aria-hidden="true" />
                <input
                  id="auth-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-blue-700 text-white font-semibold py-2.5 text-sm transition disabled:opacity-60"
            >
              {loading ? 'Authenticating...' : mode === 'login' ? 'Sign In' : 'Create Account'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-5 text-center text-sm text-slate-600">
            {mode === 'login' ? (
              <>
                New to ReclaimAI?{' '}
                <button type="button" onClick={() => setMode('register')} className="font-semibold text-blue-600 hover:underline">
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button type="button" onClick={() => setMode('login')} className="font-semibold text-blue-600 hover:underline">
                  Sign in
                </button>
              </>
            )}
          </div>

          <div className="mt-6 pt-6 border-t border-slate-100">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
              One-Click Demo Role Sign-In
            </div>
            <div className="space-y-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => quickDemoLogin(acc.email)}
                  className="w-full flex items-center justify-between rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/50 px-3.5 py-2.5 text-left transition"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-800">{acc.label}</div>
                    <div className="text-xs text-slate-500">{acc.role}</div>
                  </div>
                  <span className="text-xs font-medium text-blue-600">Sign in →</span>
                </button>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
