import { useState } from 'react';
import { motion } from 'framer-motion';
import { Upload, Sparkles, CheckCircle2, Lock, MapPin, Calendar } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { LocationPicker } from '../components/LocationPicker';
import type { AiMode, ItemReport, MatchItem, PageKey } from '../types';

const CATEGORIES = ['Electronics', 'Accessories', 'Wallets & IDs', 'Bags & Sleeves', 'Keys', 'Documents', 'Personal Items', 'Other'];

interface ReportItemPageProps {
  mode: 'lost' | 'found';
  onNavigate: (page: PageKey) => void;
}

export function ReportItemPage({ mode, onNavigate }: ReportItemPageProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Electronics');
  const [description, setDescription] = useState('');
  const [privateDetails, setPrivateDetails] = useState('');
  const [storageLocation, setStorageLocation] = useState('');
  const [locationName, setLocationName] = useState('Main College Library');
  const [latitude, setLatitude] = useState(37.8719);
  const [longitude, setLongitude] = useState(-122.2595);
  const [occurredAt, setOccurredAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ item: ItemReport; matchesFound: number; matches: MatchItem[]; aiMode: AiMode } | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files || []).slice(0, 5);
    setFiles(selected);
    setPreviews(selected.map((f) => URL.createObjectURL(f)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('type', mode);
      form.append('title', title);
      form.append('category', category);
      form.append('description', description);
      form.append('private_details', privateDetails);
      if (mode === 'found' && storageLocation) form.append('storage_location', storageLocation);
      form.append('location_name', locationName);
      form.append('latitude', String(latitude));
      form.append('longitude', String(longitude));
      form.append('occurred_at', occurredAt);
      for (const f of files) {
        form.append('images', f);
      }

      const data = await apiFetch<{ item: ItemReport; matchesFound: number; matches: MatchItem[]; aiMode: AiMode }>('/api/items', {
        method: 'POST',
        body: form,
      });
      setResult(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="max-w-2xl mx-auto">
        <div className="rounded-2xl bg-white border border-slate-200 p-8 shadow-sm text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="mt-4 text-2xl font-bold text-slate-900">
            {mode === 'lost' ? 'Lost Item Reported' : 'Found Item Submitted'}
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Our <strong>Image Analysis Agent</strong>, <strong>Description Analysis Agent</strong>, and <strong>Matching Agent</strong> have processed your report ({result.aiMode === 'gemini' ? 'Live Gemini AI' : 'Mock Heuristic AI'}).
          </p>

          <div className="mt-6 rounded-xl bg-slate-50 border border-slate-200 p-4 text-left space-y-2 text-xs">
            <div>
              <span className="font-semibold text-slate-700">AI Visual Profile:</span>{' '}
              <span className="text-slate-600">{result.item.ai_image_analysis?.summary}</span>
            </div>
            <div>
              <span className="font-semibold text-slate-700">AI Semantic Keywords:</span>{' '}
              <span className="text-slate-600">{result.item.ai_text_analysis?.keywords.join(', ')}</span>
            </div>
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
              <span className="font-semibold text-blue-700">
                Potential Matches Identified: {result.matchesFound}
              </span>
              {result.matchesFound > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('matches')}
                  className="rounded-lg bg-blue-600 text-white px-3 py-1.5 font-semibold hover:bg-blue-700"
                >
                  View in AI Match Center →
                </button>
              )}
            </div>
          </div>

          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setTitle('');
                setDescription('');
                setPrivateDetails('');
                setFiles([]);
                setPreviews([]);
              }}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Submit Another
            </button>
            <button
              type="button"
              onClick={() => onNavigate('my-reports')}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Go to My Reports
            </button>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          {mode === 'lost' ? 'Report a Lost Item' : 'Report a Found Item'}
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          {mode === 'lost'
            ? 'Provide appearance details and hidden verification clues so our AI can match and verify ownership.'
            : 'Submit found belongings. Private details are kept confidential for ownership verification.'}
        </p>
      </div>

      {error && (
        <div role="alert" aria-live="assertive" className="mb-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6 bg-white rounded-2xl border border-slate-200 p-6 lg:p-8 shadow-xs">
        {/* Image Upload */}
        <div>
          <label htmlFor="item-images" className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-2">
            Upload Item Images (Max 5, JPEG/PNG/WEBP)
          </label>
          <label htmlFor="item-images" className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-500 bg-slate-50/60 p-6 cursor-pointer transition">
            <Upload className="h-7 w-7 text-blue-600 mb-2" aria-hidden="true" />
            <span className="text-sm font-medium text-slate-700">Click to upload item photos</span>
            <span className="text-xs text-slate-400 mt-0.5">Analyzed by Image Analysis Agent</span>
            <input id="item-images" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleFileChange} className="sr-only" />
          </label>
          {previews.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-3">
              {previews.map((src, idx) => (
                <img key={idx} src={src} alt="Preview" className="h-20 w-20 rounded-xl object-cover border border-slate-200" />
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label htmlFor="item-title" className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">Item Name *</label>
            <input
              id="item-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={mode === 'lost' ? 'e.g., Black Samsung smartphone' : 'e.g., Black smartphone with damaged screen'}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label htmlFor="item-category" className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">Category *</label>
            <select
              id="item-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="item-description" className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">
            Public Appearance &amp; Distinguishing Description *
          </label>
          <textarea
            id="item-description"
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe color, brand, visible scratches/cracks, and context..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-4">
          <label htmlFor="item-private" className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-900 mb-1.5">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Private Identifying Details (Hidden from Public Browsing)
          </label>
          <p className="text-xs text-blue-800/80 mb-2.5">
            Only the Ownership Verification Agent uses this to ask non-revealing verification questions.
          </p>
          <textarea
            id="item-private"
            rows={2}
            value={privateDetails}
            onChange={(e) => setPrivateDetails(e.target.value)}
            placeholder="e.g., Lockscreen wallpaper is a golden retriever, initials MC inside the case, or last 4 digits of transit card..."
            className="w-full rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {mode === 'found' && (
          <div>
            <label htmlFor="item-storage" className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">
              Current Storage Location (Optional)
            </label>
            <input
              id="item-storage"
              type="text"
              value={storageLocation}
              onChange={(e) => setStorageLocation(e.target.value)}
              placeholder="e.g., Main Library Front Security Desk (Locker B4)"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label htmlFor="item-location" className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">
              <MapPin className="inline h-3.5 w-3.5 mr-1" aria-hidden="true" />
              Location Name *
            </label>
            <input
              id="item-location"
              type="text"
              required
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="item-occurred" className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">
              <Calendar className="inline h-3.5 w-3.5 mr-1" aria-hidden="true" />
              Date &amp; Approximate Time *
            </label>
            <input
              id="item-occurred"
              type="datetime-local"
              required
              value={occurredAt}
              onChange={(e) => setOccurredAt(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-2">
            Interactive Campus / Public Map
          </label>
          <LocationPicker
            latitude={latitude}
            longitude={longitude}
            locationName={locationName}
            onChange={(lat, lng, name) => {
              setLatitude(lat);
              setLongitude(lng);
              if (name) setLocationName(name);
            }}
          />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-blue-700 text-white font-semibold px-6 py-3 text-sm transition disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            {submitting ? 'Running AI Agents...' : mode === 'lost' ? 'Submit Lost Report & Run AI Match' : 'Submit Found Report & Run AI Match'}
          </button>
        </div>
      </form>
    </motion.div>
  );
}
