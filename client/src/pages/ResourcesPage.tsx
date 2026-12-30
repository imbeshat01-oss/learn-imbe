import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useToast } from '../context/ToastContext';
import { apiFetch } from '../lib/api';

const CATS = [
  { id: 'all', label: 'All' },
  { id: 'resource', label: 'Resources' },
  { id: 'coding', label: 'Coding' },
  { id: 'internship', label: 'Internships' },
  { id: 'scholarship', label: 'Scholarships' },
  { id: 'competition', label: 'Competitions' }
];

export function ResourcesPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<any[]>([]);
  const [category, setCategory] = useState('all');
  const [savedOnly, setSavedOnly] = useState(false);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const loadResources = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (category !== 'all') params.set('category', category);
      if (savedOnly) params.set('savedOnly', 'true');
      if (q.trim()) params.set('q', q.trim());
      const res = await apiFetch<{ resources: any[] }>(`/resources?${params.toString()}`);
      setItems(res.resources || []);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadResources();
  }, [category, savedOnly]);

  const toggleSave = async (id: string) => {
    try {
      const res = await apiFetch<{ is_saved: boolean }>(`/resources/${id}/bookmark`, { method: 'POST' });
      setItems((prev) => prev.map((r) => (r.id === id ? { ...r, is_saved: res.is_saved ? 1 : 0 } : r)));
      showToast(res.is_saved ? 'Saved resource' : 'Removed from saved', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <AppShell title="Resources & opportunities" subtitle="Open educational portals, internships, and scholarships">
      <form
        onSubmit={(e) => { e.preventDefault(); loadResources(); }}
        className="flex gap-sm"
      >
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search scholarships, internships, coding..."
          className="flex-1 min-h-[44px] rounded-pill bg-white/[0.07] backdrop-blur-xl border border-white/[0.14] px-lg text-body-md text-primary-text placeholder:text-secondary-text focus:outline-none focus:border-cyan"
        />
        <button
          type="button"
          onClick={() => setSavedOnly((s) => !s)}
          className={`min-h-[44px] px-lg rounded-pill font-label text-label-md ${
            savedOnly ? 'glass-active text-primary-text' : 'glass-primary text-secondary-text'
          }`}
        >
          Saved
        </button>
      </form>

      <div className="flex gap-sm overflow-x-auto no-scrollbar pb-xs">
        {CATS.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c.id)}
            className={`min-h-[36px] px-lg rounded-pill font-label text-label-md whitespace-nowrap shrink-0 ${
              category === c.id ? 'glass-active text-primary-text' : 'glass-quiet text-secondary-text'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-[160px] rounded-hero glass-primary animate-pulse" />
      ) : items.length === 0 ? (
        <div className="rounded-hero glass-primary p-xl text-center text-body-md text-secondary-text">
          No matching resources or opportunities.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
          {items.map((r) => (
            <article key={r.id} className="rounded-hero glass-primary p-lg flex flex-col gap-md justify-between">
              <div className="flex flex-col gap-xs">
                <div className="flex items-center justify-between gap-sm">
                  <span className="px-sm py-[2px] rounded-pill glass-quiet font-label text-label-sm text-cyan capitalize">
                    {r.category}
                  </span>
                  <span className="font-label text-label-sm text-secondary-text">{r.deadline_label}</span>
                </div>
                <h2 className="font-title text-title-md text-primary-text mt-xs">{r.title}</h2>
                <p className="font-label text-label-sm text-secondary-text">{r.provider}</p>
                <p className="font-body text-body-md text-secondary-text mt-xs">{r.description}</p>
                <p className="font-label text-label-sm text-warning/90 mt-xs">{r.verified_note}</p>
              </div>
              <div className="flex items-center gap-sm pt-xs border-t border-white/[0.10]">
                <button
                  type="button"
                  onClick={() => toggleSave(r.id)}
                  className={`min-h-[40px] px-md rounded-control font-label text-label-md ${
                    r.is_saved ? 'glass-active text-cyan' : 'glass-quiet text-primary-text'
                  }`}
                >
                  {r.is_saved ? 'Saved' : 'Save'}
                </button>
                <a
                  href={r.external_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[40px] rounded-control bg-electric-blue text-white font-label text-label-md flex items-center justify-center gap-xs"
                >
                  <span>Visit external site</span>
                  <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
}
