import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from '../lib/router';
import { AppShell } from '../components/AppShell';
import { ImbeLoader } from '../components/ImbeLoader';
import { useAuth } from '../context/AuthContext';
import { useTimer } from '../context/TimerContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, peekApiCache } from '../lib/api';

type WidgetId = 'focus' | 'plan' | 'courses' | 'stats' | 'rooms' | 'ai';
type WidgetSize = 'wide' | 'half' | 'compact';

interface WidgetConfig {
  id: WidgetId;
  size: WidgetSize;
  visible: boolean;
}

const WIDGET_META: Record<WidgetId, { label: string; icon: string; defaultSize: WidgetSize }> = {
  focus: { label: 'Today’s focus', icon: 'timer', defaultSize: 'wide' },
  plan: { label: 'Today’s plan', icon: 'check_circle', defaultSize: 'compact' },
  courses: { label: 'Continue learning', icon: 'menu_book', defaultSize: 'wide' },
  stats: { label: 'Study momentum', icon: 'trending_up', defaultSize: 'compact' },
  rooms: { label: 'Study together', icon: 'groups', defaultSize: 'half' },
  ai: { label: 'IMBE AI aid', icon: 'auto_awesome', defaultSize: 'half' }
};

const DEFAULT_LAYOUT: WidgetConfig[] = [
  { id: 'focus', size: 'wide', visible: true },
  { id: 'plan', size: 'compact', visible: true },
  { id: 'courses', size: 'wide', visible: true },
  { id: 'stats', size: 'compact', visible: true },
  { id: 'rooms', size: 'half', visible: true },
  { id: 'ai', size: 'half', visible: true }
];

const SIZE_COL_CLASS: Record<WidgetSize, string> = {
  wide: 'lg:col-span-8',
  half: 'lg:col-span-6',
  compact: 'lg:col-span-4'
};

const SIZE_LABEL: Record<WidgetSize, string> = {
  wide: 'Wide',
  half: 'Half',
  compact: 'Compact'
};

const NEXT_SIZE: Record<WidgetSize, WidgetSize> = {
  compact: 'half',
  half: 'wide',
  wide: 'compact'
};

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

function loadSavedLayout(storageKey: string): WidgetConfig[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_LAYOUT;
    const validIds = new Set(Object.keys(WIDGET_META));
    const seen = new Set<WidgetId>();
    const clean: WidgetConfig[] = [];
    for (const item of parsed) {
      if (!item || !validIds.has(item.id) || seen.has(item.id)) continue;
      seen.add(item.id);
      const size: WidgetSize =
        item.size === 'wide' || item.size === 'half' || item.size === 'compact'
          ? item.size
          : WIDGET_META[item.id as WidgetId].defaultSize;
      clean.push({ id: item.id, size, visible: item.visible !== false });
    }
    for (const def of DEFAULT_LAYOUT) {
      if (!seen.has(def.id)) clean.push(def);
    }
    return clean;
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export function DashboardPage() {
  const { user } = useAuth();
  const timer = useTimer();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const initialDash = peekApiCache<any>('/dashboard', 60000);
  const [loading, setLoading] = useState(!initialDash);
  const [data, setData] = useState<any>(initialDash);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [addingTask, setAddingTask] = useState(false);

  const layoutKey = `learnimbe_dash_layout_v1_${user?.id || 'guest'}`;
  const [layout, setLayout] = useState<WidgetConfig[]>(() => loadSavedLayout(layoutKey));
  const [arranging, setArranging] = useState(false);
  const [dragId, setDragId] = useState<WidgetId | null>(null);
  const [dragOverId, setDragOverId] = useState<WidgetId | null>(null);

  useEffect(() => {
    setLayout(loadSavedLayout(layoutKey));
  }, [layoutKey]);

  const updateLayout = (updater: (prev: WidgetConfig[]) => WidgetConfig[]) => {
    setLayout((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(layoutKey, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const loadDashboard = async () => {
    try {
      const res = await apiFetch('/dashboard');
      setData(res);
    } catch (err: any) {
      if (!data) showToast(err.message || 'Failed to load dashboard', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const toggleTask = async (task: any) => {
    const nextCompleted = !Boolean(task.completed);
    const prevData = data;
    setData((curr: any) => {
      if (!curr) return curr;
      const tasks = (curr.tasks || []).map((t: any) =>
        t.id === task.id ? { ...t, completed: nextCompleted ? 1 : 0 } : t
      );
      const tasksDone = tasks.filter((t: any) => t.completed).length;
      return {
        ...curr,
        tasks,
        stats: { ...(curr.stats || {}), tasksDone }
      };
    });
    try {
      await apiFetch(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed: nextCompleted })
      });
    } catch (err: any) {
      setData(prevData);
      showToast(err.message, 'error');
    }
  };

  const quickAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    setAddingTask(true);
    try {
      await apiFetch('/tasks', {
        method: 'POST',
        body: JSON.stringify({ title: newTaskTitle.trim(), subject: 'General', due_label: 'Today' })
      });
      setNewTaskTitle('');
      await loadDashboard();
      showToast('Task added to today’s plan', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setAddingTask(false);
    }
  };

  const reorderWidgets = (fromId: WidgetId, toId: WidgetId) => {
    if (fromId === toId) return;
    updateLayout((prev) => {
      const copy = [...prev];
      const fromIdx = copy.findIndex((w) => w.id === fromId);
      const toIdx = copy.findIndex((w) => w.id === toId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
  };

  const stepWidget = (id: WidgetId, dir: -1 | 1) => {
    updateLayout((prev) => {
      const visibleIds = prev.filter((w) => w.visible).map((w) => w.id);
      const visIdx = visibleIds.indexOf(id);
      const targetVisIdx = visIdx + dir;
      if (visIdx === -1 || targetVisIdx < 0 || targetVisIdx >= visibleIds.length) return prev;
      const targetId = visibleIds[targetVisIdx];
      const copy = [...prev];
      const a = copy.findIndex((w) => w.id === id);
      const b = copy.findIndex((w) => w.id === targetId);
      [copy[a], copy[b]] = [copy[b], copy[a]];
      return copy;
    });
  };

  const cycleWidgetSize = (id: WidgetId) => {
    updateLayout((prev) =>
      prev.map((w) => (w.id === id ? { ...w, size: NEXT_SIZE[w.size] } : w))
    );
  };

  const setWidgetVisible = (id: WidgetId, visible: boolean) => {
    updateLayout((prev) => prev.map((w) => (w.id === id ? { ...w, visible } : w)));
  };

  const resetLayout = () => {
    updateLayout(() => DEFAULT_LAYOUT);
    showToast('Dashboard layout reset', 'info');
  };

  const tasks = data?.tasks || [];
  const pendingCount = tasks.filter((t: any) => !t.completed).length;
  const doneCount = tasks.filter((t: any) => t.completed).length;
  const stats = data?.stats || { todayFocusMinutes: 0, weeklyFocusMinutes: 0, tasksDone: 0, studyRhythmDays: 0 };
  const recentCourses = data?.recentCourses || [];
  const activeRooms = data?.activeRooms || [];

  const firstName = user?.name?.split(' ')[0] || 'Student';
  const progressRatio = timer.totalSec > 0 ? timer.remainingSec / timer.totalSec : 1;
  const ringOffset = 226.19 * (1 - progressRatio);
  const weeklyH = Math.floor((stats.weeklyFocusMinutes || 0) / 60);
  const weeklyM = (stats.weeklyFocusMinutes || 0) % 60;

  const visibleWidgets = useMemo(() => layout.filter((w) => w.visible), [layout]);
  const hiddenWidgets = useMemo(() => layout.filter((w) => !w.visible), [layout]);

  const renderWidgetBody = (cfg: WidgetConfig) => {
    switch (cfg.id) {
      case 'focus':
        return (
          <div className="flex flex-col gap-lg h-full justify-between">
            <div className="flex items-center justify-between gap-md">
              <div className="flex flex-col gap-xs min-w-0">
                <span className="inline-flex items-center gap-xs w-fit px-md py-xs rounded-pill bg-electric-blue/[0.16] border border-electric-blue/35 font-label text-label-sm text-primary-text">
                  <span className={`w-2 h-2 rounded-pill bg-cyan ${timer.running ? 'animate-pulse' : ''}`} />
                  <span>{timer.running ? 'Focusing now' : 'Today’s focus'}</span>
                </span>
                <h2 className="font-headline text-headline-md text-primary-text truncate mt-xs">
                  {timer.activeTaskSubject}
                </h2>
                <p className="font-body text-body-md text-secondary-text truncate">
                  {timer.activeTaskTitle}
                </p>
              </div>

              <div className="relative flex items-center justify-center w-[84px] h-[84px] shrink-0">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 84 84" aria-hidden="true">
                  <defs>
                    <linearGradient id="dashFocusRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#286BFF" />
                      <stop offset="60%" stopColor="#43D9FF" />
                      <stop offset="100%" stopColor="#9255FF" />
                    </linearGradient>
                  </defs>
                  <circle cx="42" cy="42" r="36" fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="6" />
                  <circle
                    cx="42"
                    cy="42"
                    r="36"
                    fill="none"
                    stroke="url(#dashFocusRingGrad)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray="226.19"
                    strokeDashoffset={ringOffset}
                    className="transition-[stroke-dashoffset] duration-progress-update ease-spring"
                  />
                </svg>
                <span className="absolute font-headline text-title-md text-primary-text tabular-nums">
                  {timer.formatDisplay(timer.remainingSec)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-md">
              <div className="inline-flex w-fit items-center gap-xs p-xs rounded-pill bg-white/[0.04] border border-white/[0.08] flex-wrap">
                <button
                  type="button"
                  onClick={() => { timer.updateDurations({ ...timer.durations, focus: 25 }); timer.setMode('focus'); }}
                  className={`min-h-[30px] px-md rounded-pill font-label text-label-md transition-all duration-nav-switch imbe-press ${
                    timer.mode === 'focus' && timer.durations.focus === 25 ? 'bg-electric-blue/25 border border-electric-blue/50 text-primary-text' : 'text-secondary-text hover:text-primary-text'
                  }`}
                >
                  25m Focus
                </button>
                <button
                  type="button"
                  onClick={() => { timer.updateDurations({ ...timer.durations, focus: 50 }); timer.setMode('focus'); }}
                  className={`min-h-[30px] px-md rounded-pill font-label text-label-md transition-all duration-nav-switch imbe-press ${
                    timer.mode === 'focus' && timer.durations.focus === 50 ? 'bg-electric-blue/25 border border-electric-blue/50 text-primary-text' : 'text-secondary-text hover:text-primary-text'
                  }`}
                >
                  50m Deep
                </button>
                <button
                  type="button"
                  onClick={() => timer.setMode('short')}
                  className={`min-h-[30px] px-md rounded-pill font-label text-label-md transition-all duration-nav-switch imbe-press ${
                    timer.mode === 'short' ? 'bg-electric-blue/25 border border-electric-blue/50 text-primary-text' : 'text-secondary-text hover:text-primary-text'
                  }`}
                >
                  5m Break
                </button>
              </div>

              <div className="flex items-center gap-sm">
                <button
                  type="button"
                  onClick={timer.toggleRun}
                  className="flex-1 inline-flex items-center justify-center gap-xs min-h-[44px] px-xl rounded-control bg-electric-blue text-white shadow-[0_8px_24px_rgba(40,107,255,0.28)] border border-white/20 hover:brightness-110 imbe-press font-label text-label-lg"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    {timer.running ? 'pause' : 'play_arrow'}
                  </span>
                  <span>{timer.running ? 'Pause focus' : 'Start focus'}</span>
                </button>
                <button
                  type="button"
                  onClick={timer.resetTimer}
                  className="inline-flex items-center justify-center min-h-[44px] px-lg rounded-control glass-quiet text-secondary-text hover:text-primary-text hover:bg-white/[0.08] imbe-press font-label text-label-lg"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>
        );

      case 'plan':
        return (
          <div className="flex flex-col gap-md h-full justify-between">
            <div className="flex items-center justify-between gap-sm">
              <div className="flex items-center gap-xs">
                <span className="material-symbols-outlined text-[18px] text-cyan">task_alt</span>
                <h2 className="font-headline text-title-md text-primary-text">Today’s plan</h2>
              </div>
              <button onClick={() => navigate('/tasks')} className="font-label text-label-md text-cyan tabular-nums hover:underline">
                {doneCount}/{tasks.length} done
              </button>
            </div>

            <div className="flex flex-col gap-xs">
              {tasks.length === 0 ? (
                <p className="font-body text-body-md text-secondary-text py-sm">No tasks scheduled yet.</p>
              ) : (
                tasks.slice(0, 4).map((t: any) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTask(t)}
                    className="w-full text-left rounded-control glass-quiet px-md py-sm flex items-center gap-sm hover:bg-white/[0.08] transition-colors imbe-press"
                  >
                    <span
                      className={`w-5 h-5 rounded-[6px] border flex items-center justify-center shrink-0 transition-all duration-button-press ${
                        t.completed ? 'bg-electric-blue border-electric-blue text-white imbe-check-pop' : 'border-white/[0.28]'
                      }`}
                    >
                      {Boolean(t.completed) && <span className="material-symbols-outlined text-[14px]">check</span>}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className={`font-body text-body-md truncate transition-opacity ${t.completed ? 'line-through text-secondary-text opacity-75' : 'text-primary-text'}`}>
                        {t.title}
                      </div>
                      <div className="font-label text-label-sm text-secondary-text truncate">
                        {t.subject} · {t.due_label}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>

            <form onSubmit={quickAddTask} className="flex gap-xs pt-xs">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Add task..."
                className="flex-1 min-w-0 min-h-[38px] rounded-control bg-white/[0.05] border border-white/[0.12] px-sm text-body-md text-primary-text placeholder:text-secondary-text focus:outline-none focus:border-cyan"
              />
              <button
                type="submit"
                disabled={addingTask}
                className="min-h-[38px] px-md rounded-control bg-electric-blue text-white font-label text-label-md hover:brightness-110 imbe-press"
              >
                Add
              </button>
            </form>
          </div>
        );

      case 'courses':
        return (
          <div className="flex flex-col gap-md h-full justify-between">
            <div className="flex items-center justify-between gap-sm">
              <div className="flex items-center gap-xs">
                <span className="material-symbols-outlined text-[18px] text-electric-blue">auto_stories</span>
                <h2 className="font-headline text-title-md text-primary-text">Continue learning</h2>
              </div>
              <button type="button" onClick={() => navigate('/learn')} className="font-label text-label-md text-cyan hover:underline">
                View catalog
              </button>
            </div>

            <div className={`grid grid-cols-1 ${cfg.size === 'wide' ? 'md:grid-cols-2' : ''} gap-md`}>
              {recentCourses.slice(0, 2).map((c: any, idx: number) => (
                <div
                  key={c.id}
                  className="rounded-card glass-quiet p-md flex flex-col gap-sm hover:bg-white/[0.07] transition-all duration-hover-lift"
                >
                  <div className="flex items-center gap-md">
                    <img
                      src={`/images/${c.thumbnail_key}`}
                      alt={c.title}
                      className="w-14 h-14 rounded-control object-cover border border-white/[0.14] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-label text-label-sm text-secondary-text truncate">
                        {c.provider} · {c.source_type === 'external' ? 'External' : 'Hosted'}
                      </div>
                      <h3 className="font-title text-title-md text-primary-text truncate">{c.title}</h3>
                    </div>
                    <span className="font-label text-label-md text-cyan tabular-nums">{c.progress_pct || 0}%</span>
                  </div>
                  <div className="h-1.5 rounded-pill bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-pill bg-gradient-to-r from-electric-blue to-cyan transition-all duration-progress-update ease-spring"
                      style={{ width: `${c.progress_pct || 0}%` }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/learn?course=${c.id}`)}
                    className={`min-h-[38px] rounded-control font-label text-label-md flex items-center justify-center gap-xs imbe-press ${
                      idx === 0
                        ? 'bg-electric-blue text-white shadow-[0_6px_16px_rgba(40,107,255,0.24)] hover:brightness-110'
                        : 'glass-primary text-primary-text hover:bg-white/[0.12]'
                    }`}
                  >
                    {idx === 0 && <span className="material-symbols-outlined text-[16px]">play_arrow</span>}
                    <span>Continue learning</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        );

      case 'stats':
        return (
          <div className="flex flex-col gap-md h-full justify-between">
            <div className="flex items-center justify-between gap-sm">
              <div className="flex items-center gap-xs">
                <span className="material-symbols-outlined text-[18px] text-cyan">insights</span>
                <h2 className="font-headline text-title-md text-primary-text">Study momentum</h2>
              </div>
              <span className="font-label text-label-sm text-secondary-text">This week</span>
            </div>

            <div className="grid grid-cols-3 divide-x divide-white/[0.08] rounded-card glass-quiet py-md">
              <div className="px-sm sm:px-md flex flex-col gap-xs min-w-0">
                <span className="font-label text-label-sm text-secondary-text whitespace-nowrap">Focus</span>
                <span className="font-headline text-[17px] leading-[22px] text-primary-text tabular-nums whitespace-nowrap">
                  {weeklyH}h {weeklyM}m
                </span>
              </div>
              <div className="px-sm sm:px-md flex flex-col gap-xs min-w-0">
                <span className="font-label text-label-sm text-secondary-text whitespace-nowrap">Done</span>
                <span className="font-headline text-[17px] leading-[22px] text-primary-text tabular-nums whitespace-nowrap">
                  {stats.tasksDone}
                </span>
              </div>
              <div className="px-sm sm:px-md flex flex-col gap-xs min-w-0">
                <span className="font-label text-label-sm text-secondary-text whitespace-nowrap">Streak</span>
                <span className="font-headline text-[17px] leading-[22px] text-cyan tabular-nums whitespace-nowrap">
                  {stats.studyRhythmDays} {stats.studyRhythmDays === 1 ? 'day' : 'days'}
                </span>
              </div>
            </div>
          </div>
        );

      case 'rooms':
        return (
          <div className="flex flex-col gap-md h-full justify-between">
            <div className="flex items-center justify-between gap-sm">
              <div className="flex items-center gap-xs">
                <span className="w-2 h-2 rounded-pill bg-success animate-pulse" />
                <h2 className="font-headline text-title-md text-primary-text">Study together</h2>
              </div>
              <button onClick={() => navigate('/rooms')} className="font-label text-label-md text-cyan hover:underline">
                {activeRooms.length} active
              </button>
            </div>

            {activeRooms[0] ? (
              <div className="flex flex-col gap-sm">
                <div className="font-title text-title-md text-primary-text truncate">{activeRooms[0].name}</div>
                <div className="font-body text-body-md text-secondary-text truncate">
                  {activeRooms[0].participant_count} / {activeRooms[0].max_participants} studying · {activeRooms[0].subject}
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/rooms?join=${activeRooms[0].id}`)}
                  className="min-h-[40px] rounded-control glass-active text-primary-text font-label text-label-md hover:brightness-110 imbe-press"
                >
                  Join room
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/rooms')}
                className="min-h-[40px] rounded-control glass-active text-primary-text font-label text-label-md imbe-press"
              >
                Open study rooms
              </button>
            )}
          </div>
        );

      case 'ai':
        return (
          <div className="flex flex-col gap-md h-full justify-between">
            <div className="flex items-center gap-xs">
              <span className="material-symbols-outlined text-[18px] text-aurora-purple">auto_awesome</span>
              <h2 className="font-headline text-title-md text-primary-text">AI study aid</h2>
            </div>
            <p className="font-body text-body-md text-secondary-text">
              Need a quick refresher on {timer.activeTaskSubject} before your worksheet?
            </p>
            <button
              type="button"
              onClick={() => navigate('/ai')}
              className="min-h-[40px] rounded-control glass-quiet text-primary-text hover:bg-white/[0.10] font-label text-label-md imbe-press"
            >
              Explain this topic
            </button>
          </div>
        );
    }
  };

  return (
    <AppShell
      title={`${getGreeting()}, ${firstName}`}
      subtitle={`${pendingCount} tasks · ${stats.todayFocusMinutes}m focused today`}
      headerRight={
        <div className="flex items-center gap-xs sm:gap-sm">
          <button
            type="button"
            onClick={() => setArranging((v) => !v)}
            aria-label={arranging ? 'Done arranging workspace' : 'Arrange dashboard cards'}
            className={`hidden sm:inline-flex items-center gap-xs h-[42px] px-md rounded-pill font-label text-label-md border transition-all duration-nav-switch imbe-press ${
              arranging
                ? 'bg-electric-blue/25 border-cyan/60 text-primary-text shadow-[0_4px_16px_rgba(67,217,255,0.25)]'
                : 'glass-primary text-secondary-text hover:text-primary-text hover:bg-white/[0.12]'
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">
              {arranging ? 'check' : 'tune'}
            </span>
            <span>{arranging ? 'Done' : 'Arrange'}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/learn')}
            aria-label="Search courses and notes"
            className="hidden sm:inline-flex items-center justify-center w-[42px] h-[42px] rounded-pill glass-primary text-primary-text hover:bg-white/[0.12] imbe-press"
          >
            <span className="material-symbols-outlined text-[20px]">search</span>
          </button>
        </div>
      }
    >
      {loading ? (
        <div className="py-2xl flex items-center justify-center">
          <ImbeLoader label="Loading IMBE" compact />
        </div>
      ) : (
        <div className="flex flex-col gap-lg">
          {!arranging && (
            <div className="flex sm:hidden items-center justify-between -mt-xs">
              <span className="font-label text-label-sm tracking-[0.08em] uppercase text-secondary-text">
                Workspace
              </span>
              <div className="flex items-center gap-xs">
                <button
                  type="button"
                  onClick={() => navigate('/learn')}
                  aria-label="Search courses and notes"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-pill glass-primary text-secondary-text hover:text-primary-text imbe-press"
                >
                  <span className="material-symbols-outlined text-[16px]">search</span>
                </button>
                <button
                  type="button"
                  onClick={() => setArranging(true)}
                  className="inline-flex items-center gap-xs px-md h-8 rounded-pill glass-primary font-label text-label-md text-secondary-text hover:text-primary-text imbe-press"
                >
                  <span className="material-symbols-outlined text-[15px] text-cyan">tune</span>
                  <span>Arrange</span>
                </button>
              </div>
            </div>
          )}

          {arranging && (
            <div className="rounded-card glass-active px-lg py-md flex flex-wrap items-center justify-between gap-sm imbe-enter">
              <div className="flex items-center gap-sm text-body-md text-primary-text">
                <span className="material-symbols-outlined text-[18px] text-cyan">drag_indicator</span>
                <span>Drag cards or use arrows to arrange your workspace.</span>
              </div>
              <div className="flex items-center gap-xs">
                <button
                  type="button"
                  onClick={resetLayout}
                  className="px-md py-xs rounded-pill glass-quiet font-label text-label-md text-secondary-text hover:text-primary-text imbe-press"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setArranging(false)}
                  className="px-md py-xs rounded-pill bg-electric-blue text-white font-label text-label-md imbe-press"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* Arrangeable 12-Column Responsive Bento Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 grid-flow-dense gap-lg items-stretch">
            {visibleWidgets.map((cfg, index) => {
              const meta = WIDGET_META[cfg.id];
              const isHero = cfg.id === 'focus';
              const isDropTarget = arranging && dragOverId === cfg.id && dragId !== cfg.id;

              return (
                <article
                  key={cfg.id}
                  draggable={arranging}
                  onDragStart={() => {
                    if (!arranging) return;
                    setDragId(cfg.id);
                  }}
                  onDragOver={(e) => {
                    if (!arranging) return;
                    e.preventDefault();
                    if (dragOverId !== cfg.id) setDragOverId(cfg.id);
                  }}
                  onDrop={(e) => {
                    if (!arranging) return;
                    e.preventDefault();
                    if (dragId) reorderWidgets(dragId, cfg.id);
                    setDragId(null);
                    setDragOverId(null);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setDragOverId(null);
                  }}
                  style={{ animationDelay: `${Math.min(index * 45, 225)}ms` }}
                  className={`${SIZE_COL_CLASS[cfg.size]} rounded-hero ${
                    isHero ? 'glass-elevated' : 'glass-primary'
                  } p-xl flex flex-col gap-md imbe-enter imbe-card overflow-hidden ${
                    arranging ? 'cursor-grab active:cursor-grabbing ring-1 ring-cyan/35' : ''
                  } ${isDropTarget ? 'ring-2 ring-cyan bg-electric-blue/[0.12] scale-[0.99]' : ''}`}
                >
                  {/* Subtle top specular hairline */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
                  />

                  {arranging && (
                    <div className="flex items-center justify-between gap-sm pb-sm border-b border-white/[0.08] imbe-enter">
                      <span className="inline-flex items-center gap-xs font-label text-label-sm text-cyan">
                        <span className="material-symbols-outlined text-[16px]">drag_indicator</span>
                        <span>{meta.label}</span>
                      </span>
                      <div className="flex items-center gap-xs">
                        <button
                          type="button"
                          onClick={() => stepWidget(cfg.id, -1)}
                          disabled={index === 0}
                          aria-label={`Move ${meta.label} earlier`}
                          className="w-7 h-7 rounded-pill glass-quiet flex items-center justify-center text-secondary-text hover:text-primary-text disabled:opacity-35 imbe-press"
                        >
                          <span className="material-symbols-outlined text-[16px]">arrow_upward</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => stepWidget(cfg.id, 1)}
                          disabled={index === visibleWidgets.length - 1}
                          aria-label={`Move ${meta.label} later`}
                          className="w-7 h-7 rounded-pill glass-quiet flex items-center justify-center text-secondary-text hover:text-primary-text disabled:opacity-35 imbe-press"
                        >
                          <span className="material-symbols-outlined text-[16px]">arrow_downward</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => cycleWidgetSize(cfg.id)}
                          aria-label={`Resize ${meta.label}`}
                          className="hidden lg:inline-flex items-center px-sm h-7 rounded-pill glass-quiet font-label text-[11px] text-secondary-text hover:text-primary-text imbe-press"
                        >
                          {SIZE_LABEL[cfg.size]}
                        </button>
                        <button
                          type="button"
                          onClick={() => setWidgetVisible(cfg.id, false)}
                          aria-label={`Hide ${meta.label}`}
                          className="w-7 h-7 rounded-pill glass-quiet flex items-center justify-center text-secondary-text hover:text-error imbe-press"
                        >
                          <span className="material-symbols-outlined text-[15px]">visibility_off</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {renderWidgetBody(cfg)}
                </article>
              );
            })}
          </div>

          {arranging && hiddenWidgets.length > 0 && (
            <div className="rounded-card glass-quiet p-md flex flex-wrap items-center gap-sm imbe-enter">
              <span className="font-label text-label-sm text-secondary-text">Hidden cards:</span>
              {hiddenWidgets.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWidgetVisible(w.id, true)}
                  className="inline-flex items-center gap-xs px-md py-xs rounded-pill glass-primary font-label text-label-md text-primary-text hover:border-cyan/50 imbe-press"
                >
                  <span className="material-symbols-outlined text-[15px] text-cyan">add</span>
                  <span>{WIDGET_META[w.id].label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
