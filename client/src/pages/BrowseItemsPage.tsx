import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Search, MapPin, Calendar, Lock, Package } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ItemReport } from '../types';

const CATEGORIES = ['All', 'Electronics', 'Accessories', 'Wallets & IDs', 'Bags & Sleeves', 'Keys', 'Documents', 'Personal Items', 'Other'];

export function BrowseItemsPage() {
  const [items, setItems] = useState<ItemReport[]>([]);
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadItems() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (category !== 'All') params.set('category', category);
      if (query.trim()) params.set('q', query.trim());
      const data = await apiFetch<{ items: ItemReport[] }>(`/api/items?${params.toString()}`);
      setItems(data.items);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadItems();
  }, [typeFilter, category]);

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Browse Lost &amp; Found Items</h1>
          <p className="text-sm text-slate-500 mt-1">
            Sensitive identifying details are automatically redacted during public browsing.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between shadow-xs">
        <div className="flex items-center gap-2 flex-wrap">
          {(['all', 'lost', 'found'] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={typeFilter === t}
              onClick={() => setTypeFilter(t)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold capitalize transition ${
                typeFilter === t ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t === 'all' ? 'All Reports' : `${t} Items`}
            </button>
          ))}

          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium bg-white"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadItems();
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1 md:w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search items or locations"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search items or locations..."
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <button type="submit" className="rounded-xl bg-blue-600 text-white px-4 py-2 text-xs font-semibold hover:bg-blue-700">
            Search
          </button>
        </form>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-72 rounded-2xl bg-white border border-slate-200" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center">
          <Package className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700">No items match your current filters</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs hover:shadow-md transition flex flex-col"
            >
              <div className="relative h-44 bg-slate-100">
                {item.images?.[0] ? (
                  <img src={item.images[0]} alt={item.title} className="h-full w-full object-cover" />
                ) : (
                  <div className="h-full w-full flex items-center justify-center text-slate-400 text-xs">No Image</div>
                )}
                <span
                  className={`absolute top-3 left-3 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase shadow-xs ${
                    item.type === 'lost' ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white'
                  }`}
                >
                  {item.type}
                </span>
                <span className="absolute top-3 right-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-700 capitalize shadow-xs">
                  {item.status.replace('_', ' ')}
                </span>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">{item.category}</div>
                  <h3 className="mt-1 text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="mt-1.5 text-xs text-slate-600 line-clamp-2">{item.description}</p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-500">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{item.location_name}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>{new Date(item.occurred_at).toLocaleString()}</span>
                  </div>
                  {item.private_details_redacted && (
                    <div className="flex items-center gap-1.5 text-amber-700 bg-amber-50 rounded-lg px-2 py-1 mt-2">
                      <Lock className="h-3 w-3 shrink-0" />
                      <span className="text-[11px] font-medium">Private verification details protected</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}
