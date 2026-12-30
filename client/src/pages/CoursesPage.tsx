import React, { useEffect, useState } from 'react';
import { useSearchParams } from '../lib/router';
import { AppShell } from '../components/AppShell';
import { useToast } from '../context/ToastContext';
import { apiFetch } from '../lib/api';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'hosted', label: 'Hosted' },
  { id: 'external', label: 'External' },
  { id: 'free', label: 'Free' },
  { id: 'saved', label: 'Saved' },
];

export function CoursesPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [category, setCategory] = useState('all');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [selected, setSelected] = useState<any>(null);

  const loadCourses = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (filter !== 'all') params.set('filter', filter);
      if (category !== 'all') params.set('category', category);
      const data = await apiFetch<{ courses: any[] }>(`/courses?${params.toString()}`);
      setCourses(data.courses || []);

      const openId = searchParams.get('course');
      if (openId) {
        const found = (data.courses || []).find((c) => c.id === openId);
        if (found) setSelected(found);
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCourses();
  }, [filter, category]);

  const toggleBookmark = async (courseId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      const res = await apiFetch<{ is_saved: boolean }>(`/courses/${courseId}/bookmark`, { method: 'POST' });
      setCourses((prev) => prev.map((c) => (c.id === courseId ? { ...c, is_saved: res.is_saved ? 1 : 0 } : c)));
      if (selected?.id === courseId) setSelected((s: any) => ({ ...s, is_saved: res.is_saved ? 1 : 0 }));
      showToast(res.is_saved ? 'Course bookmarked' : 'Removed from saved courses', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const toggleModule = async (course: any, modId: string) => {
    const current: string[] = JSON.parse(course.completed_modules_json || '[]');
    const next = current.includes(modId) ? current.filter((m) => m !== modId) : [...current, modId];
    try {
      const res = await apiFetch<{ progress_pct: number; completed_modules: string[] }>(`/courses/${course.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({ completed_modules: next })
      });
      const updated = {
        ...course,
        progress_pct: res.progress_pct,
        completed_modules_json: JSON.stringify(res.completed_modules)
      };
      setSelected(updated);
      setCourses((prev) => prev.map((c) => (c.id === course.id ? updated : c)));
      showToast(`Progress updated: ${res.progress_pct}%`, 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const savedCount = courses.filter((c) => c.is_saved).length;

  return (
    <AppShell
      title="Course library"
      subtitle={`${courses.length} courses · ${savedCount} saved`}
    >
      {/* Search + Filter Controls */}
      <div className="flex flex-col gap-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadCourses();
          }}
          className="flex gap-sm"
        >
          <div className="relative flex-1">
            <span className="material-symbols-outlined text-[18px] text-secondary-text absolute left-md top-1/2 -translate-y-1/2">
              search
            </span>
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search subject, course, or provider..."
              className="w-full min-h-[44px] rounded-pill bg-white/[0.07] backdrop-blur-xl border border-white/[0.14] pl-[40px] pr-md text-body-md text-primary-text placeholder:text-secondary-text focus:outline-none focus:border-cyan"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowAdvanced((s) => !s)}
            className={`min-h-[44px] px-lg rounded-pill font-label text-label-md inline-flex items-center gap-xs ${
              showAdvanced ? 'glass-active text-primary-text' : 'glass-primary text-primary-text'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">tune</span>
            <span>Filters</span>
          </button>
        </form>

        <div className="flex items-center gap-sm overflow-x-auto no-scrollbar pb-xs">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-[36px] px-lg rounded-pill font-label text-label-md whitespace-nowrap shrink-0 transition-colors ${
                filter === f.id ? 'glass-active text-primary-text' : 'glass-quiet text-secondary-text hover:text-primary-text'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {showAdvanced && (
          <div className="rounded-card glass-primary p-md flex flex-wrap items-center gap-sm">
            <span className="font-label text-label-md text-secondary-text">Subject:</span>
            {['all', 'Mathematics', 'Chemistry', 'Computer Science', 'Neuroscience'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-md py-xs rounded-pill font-label text-label-sm ${
                  category === cat ? 'bg-electric-blue text-white' : 'glass-quiet text-secondary-text'
                }`}
              >
                {cat === 'all' ? 'All subjects' : cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Course List */}
      <section className="flex flex-col gap-md">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-headline-md-mobile text-primary-text">Featured &amp; enrolled</h2>
          <span className="font-label text-label-md text-secondary-text tabular-nums">{courses.length} shown</span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-[180px] rounded-hero glass-primary animate-pulse" />
            ))}
          </div>
        ) : courses.length === 0 ? (
          <div className="rounded-hero glass-primary p-2xl text-center flex flex-col items-center gap-md">
            <p className="text-body-md text-secondary-text">No courses match your current search or filter.</p>
            <button
              type="button"
              onClick={() => { setQ(''); setFilter('all'); setCategory('all'); }}
              className="min-h-[40px] px-lg rounded-control bg-electric-blue text-white font-label text-label-md"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
            {courses.map((c, idx) => (
              <article key={c.id} className="rounded-hero glass-primary p-lg flex flex-col gap-md">
                <div className="flex items-start gap-md">
                  <img
                    src={`/images/${c.thumbnail_key}`}
                    alt={c.title}
                    className="w-16 h-16 rounded-control object-cover border border-white/[0.14] shrink-0"
                  />
                  <div className="min-w-0 flex-1 flex flex-col gap-xs">
                    <div className="flex items-center gap-xs flex-wrap">
                      <span className="font-label text-label-sm text-secondary-text">{c.provider}</span>
                      <span className={`inline-flex items-center gap-1 px-sm py-[2px] rounded-pill text-[11px] font-label border ${
                        c.source_type === 'hosted'
                          ? 'bg-electric-blue/15 border-electric-blue/40 text-cyan'
                          : 'bg-white/[0.06] border-white/[0.14] text-secondary-text'
                      }`}>
                        {c.source_type === 'external' ? 'External' : 'Hosted'}
                      </span>
                    </div>
                    <h3 className="font-title text-title-md text-primary-text">{c.title}</h3>
                    <p className="font-label text-label-sm text-secondary-text">
                      {c.level} · {c.duration_label} · {c.access_label}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => toggleBookmark(c.id, e)}
                    aria-label={c.is_saved ? 'Remove bookmark' : 'Save course'}
                    className={`w-10 h-10 rounded-pill flex items-center justify-center shrink-0 border ${
                      c.is_saved ? 'glass-active text-cyan' : 'glass-quiet text-secondary-text hover:text-primary-text'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[19px]">
                      {c.is_saved ? 'bookmark' : 'bookmark_border'}
                    </span>
                  </button>
                </div>

                {c.progress_pct > 0 && (
                  <div className="flex items-center gap-sm">
                    <div className="flex-1 h-1.5 rounded-pill bg-white/[0.08] overflow-hidden">
                      <div className="h-full rounded-pill bg-gradient-to-r from-electric-blue to-cyan" style={{ width: `${c.progress_pct}%` }} />
                    </div>
                    <span className="font-label text-label-sm text-cyan tabular-nums">{c.progress_pct}%</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-md pt-xs">
                  <span className="font-label text-label-sm text-secondary-text truncate">
                    {c.category}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelected(c)}
                    className={`min-h-[40px] px-lg rounded-control font-label text-label-md ${
                      idx === 0 ? 'bg-electric-blue text-white' : 'glass-quiet text-primary-text hover:bg-white/[0.10]'
                    }`}
                  >
                    View details
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Course Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-lg">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => {
              setSelected(null);
              if (searchParams.get('course')) setSearchParams({});
            }}
          />
          <div className="relative z-10 w-full max-w-[540px] max-h-[85vh] overflow-y-auto rounded-hero glass-elevated p-xl flex flex-col gap-lg">
            <div className="flex items-start justify-between gap-md">
              <div>
                <div className="font-label text-label-md text-cyan">
                  {selected.provider} · {selected.source_type === 'external' ? 'External Open Course' : 'Learn Imbe Hosted'}
                </div>
                <h2 className="font-headline text-headline-md text-primary-text mt-xs">{selected.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  if (searchParams.get('course')) setSearchParams({});
                }}
                aria-label="Close course details"
                className="w-10 h-10 rounded-pill glass-primary flex items-center justify-center shrink-0"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <p className="font-body text-body-md text-secondary-text">{selected.overview}</p>

            {selected.source_type === 'external' && (
              <div className="rounded-card glass-quiet p-md flex items-center gap-sm text-body-md text-secondary-text">
                <span className="material-symbols-outlined text-cyan text-[18px]">open_in_new</span>
                <span>This course is hosted externally by {selected.provider}. Learn Imbe tracks your checklist progress locally.</span>
              </div>
            )}

            <div className="flex flex-col gap-sm">
              <h3 className="font-title text-title-md text-primary-text">Learning outcomes</h3>
              <ul className="list-disc pl-lg flex flex-col gap-xs text-body-md text-secondary-text">
                {JSON.parse(selected.outcomes_json || '[]').map((o: string, i: number) => (
                  <li key={i}>{o}</li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col gap-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-title text-title-md text-primary-text">Modules &amp; progress</h3>
                <span className="font-label text-label-md text-cyan tabular-nums">{selected.progress_pct || 0}%</span>
              </div>
              <div className="flex flex-col gap-xs">
                {JSON.parse(selected.modules_json || '[]').map((m: any) => {
                  const doneMods: string[] = JSON.parse(selected.completed_modules_json || '[]');
                  const done = doneMods.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleModule(selected, m.id)}
                      className="rounded-card glass-quiet px-md py-sm flex items-center justify-between gap-md text-left hover:bg-white/[0.08]"
                    >
                      <div className="flex items-center gap-sm min-w-0">
                        <span className={`w-5 h-5 rounded-[6px] border flex items-center justify-center shrink-0 ${
                          done ? 'bg-electric-blue border-electric-blue text-white' : 'border-white/[0.28]'
                        }`}>
                          {done && <span className="material-symbols-outlined text-[14px]">check</span>}
                        </span>
                        <span className={`font-body text-body-md truncate ${done ? 'line-through text-secondary-text' : 'text-primary-text'}`}>
                          {m.title}
                        </span>
                      </div>
                      <span className="font-label text-label-sm text-secondary-text tabular-nums">{m.duration}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-sm pt-sm border-t border-white/[0.10]">
              <button
                type="button"
                onClick={() => toggleBookmark(selected.id)}
                className="min-h-[44px] px-lg rounded-control glass-quiet text-primary-text font-label text-label-md"
              >
                {selected.is_saved ? 'Saved' : 'Save course'}
              </button>
              {selected.external_url ? (
                <a
                  href={selected.external_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[44px] px-lg rounded-control bg-electric-blue text-white font-label text-label-lg flex items-center justify-center gap-xs"
                >
                  <span>Open external course</span>
                  <span className="material-symbols-outlined text-[18px]">open_in_new</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    showToast('Marked as active study module', 'success');
                    setSelected(null);
                  }}
                  className="flex-1 min-h-[44px] px-lg rounded-control bg-electric-blue text-white font-label text-label-lg"
                >
                  Continue module
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
