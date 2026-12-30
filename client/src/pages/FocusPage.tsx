import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useTimer, TimerMode } from '../context/TimerContext';
import { useToast } from '../context/ToastContext';
import { apiFetch } from '../lib/api';

const SOUNDS = ['Rain on glass', 'Soft lo-fi', 'White noise'];

export function FocusPage() {
  const timer = useTimer();
  const { showToast } = useToast();

  const [stats, setStats] = useState<{ todayMinutes: number; weeklyMinutes: number; recentSessions: any[] }>({
    todayMinutes: 0,
    weeklyMinutes: 0,
    recentSessions: []
  });
  const [tasks, setTasks] = useState<any[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customFocus, setCustomFocus] = useState(timer.durations.focus);
  const [customShort, setCustomShort] = useState(timer.durations.short);
  const [customLong, setCustomLong] = useState(timer.durations.long);

  const loadStatsAndTasks = async () => {
    try {
      const [s, t] = await Promise.all([
        apiFetch<{ todayMinutes: number; weeklyMinutes: number; recentSessions: any[] }>('/focus/stats'),
        apiFetch<{ tasks: any[] }>('/tasks')
      ]);
      setStats(s);
      setTasks((t.tasks || []).filter((x) => !x.completed));
    } catch {}
  };

  useEffect(() => {
    loadStatsAndTasks();
  }, [timer.justCompleted]);

  const cycleTask = () => {
    if (tasks.length === 0) {
      showToast('No pending tasks — add one in Tasks & Plan', 'info');
      return;
    }
    const idx = tasks.findIndex((t) => t.id === timer.activeTaskId);
    const next = tasks[(idx + 1) % tasks.length];
    timer.setActiveTask(next.id, next.title, next.subject);
  };

  const ratio = timer.totalSec > 0 ? timer.remainingSec / timer.totalSec : 1;
  const ringOffset = 590.62 * (1 - ratio);

  const saveDurations = (e: React.FormEvent) => {
    e.preventDefault();
    timer.updateDurations({ focus: customFocus, short: customShort, long: customLong });
    setSettingsOpen(false);
    showToast('Timer durations updated', 'success');
  };

  return (
    <AppShell
      title="Focus"
      subtitle={`${stats.todayMinutes}m focused today · ${stats.weeklyMinutes}m this week`}
      headerRight={
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Customize timer durations"
          className="inline-flex items-center justify-center w-[42px] h-[42px] rounded-pill glass-primary text-primary-text hover:bg-white/[0.12]"
        >
          <span className="material-symbols-outlined text-[20px]">tune</span>
        </button>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-xl items-start">
        <div className="lg:col-span-7 flex flex-col gap-xl">
          {/* Mode Presets */}
          <div className="grid grid-cols-3 gap-sm" role="group" aria-label="Session presets">
            {([
              { id: 'focus', label: 'Focus' },
              { id: 'short', label: 'Short break' },
              { id: 'long', label: 'Long break' }
            ] as { id: TimerMode; label: string }[]).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => timer.setMode(m.id)}
                className={`min-h-[44px] px-sm rounded-pill font-label text-label-md tabular-nums transition-colors ${
                  timer.mode === m.id ? 'glass-active text-primary-text' : 'glass-quiet text-secondary-text hover:text-primary-text'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Central Hero Ring Card */}
          <article className="rounded-hero glass-elevated p-2xl flex flex-col items-center gap-xl">
            <span className="inline-flex items-center gap-xs px-md py-xs rounded-pill bg-electric-blue/[0.16] border border-electric-blue/35 font-label text-label-sm text-primary-text">
              <span className={`w-2 h-2 rounded-pill ${timer.running ? 'bg-cyan animate-pulse' : 'bg-cyan'}`} />
              <span>
                {timer.running ? 'Focus in progress' : timer.justCompleted ? 'Session complete' : 'Ready to focus'}
              </span>
            </span>

            <div className="relative flex items-center justify-center w-[216px] h-[216px]">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 216 216" aria-hidden="true">
                <defs>
                  <linearGradient id="pomodoroRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#286BFF" />
                    <stop offset="55%" stopColor="#43D9FF" />
                    <stop offset="100%" stopColor="#9255FF" />
                  </linearGradient>
                </defs>
                <circle cx="108" cy="108" r="94" fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="10" />
                <circle
                  cx="108"
                  cy="108"
                  r="94"
                  fill="none"
                  stroke="url(#pomodoroRingGrad)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray="590.62"
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-xs">
                <span className="font-headline text-headline-lg scale-125 text-primary-text tabular-nums">
                  {timer.formatDisplay(timer.remainingSec)}
                </span>
                <span className="font-label text-label-md text-secondary-text">
                  {timer.mode === 'focus' ? 'Focus block' : timer.mode === 'short' ? 'Short break' : 'Long break'}
                </span>
              </div>
            </div>

            <div className="w-full flex flex-col gap-sm">
              <button
                type="button"
                onClick={timer.toggleRun}
                className="w-full inline-flex items-center justify-center gap-xs min-h-[44px] px-xl rounded-control bg-electric-blue text-white shadow-[0_8px_24px_rgba(40,107,255,0.28)] border border-white/20 hover:brightness-110 active:scale-[0.98] font-label text-label-lg transition-transform duration-button-press"
              >
                <span className="material-symbols-outlined text-[20px]">
                  {timer.running ? 'pause' : 'play_arrow'}
                </span>
                <span>{timer.running ? 'Pause focus' : 'Start focus'}</span>
              </button>

              <div className="grid grid-cols-2 gap-sm">
                <button
                  type="button"
                  onClick={async () => {
                    await timer.endSessionEarly();
                    loadStatsAndTasks();
                  }}
                  className="min-h-[44px] rounded-control glass-quiet text-primary-text hover:bg-white/[0.10] font-label text-label-lg"
                >
                  End session
                </button>
                <button
                  type="button"
                  onClick={timer.resetTimer}
                  className="min-h-[44px] rounded-control glass-quiet text-secondary-text hover:text-primary-text hover:bg-white/[0.10] font-label text-label-lg"
                >
                  Reset
                </button>
              </div>
            </div>
          </article>

          {timer.justCompleted && (
            <article className="rounded-hero glass-active p-xl flex flex-col gap-md">
              <div className="flex items-center gap-sm">
                <span className="inline-flex items-center justify-center w-10 h-10 rounded-pill bg-success/20 border border-success/40 text-success">
                  <span className="material-symbols-outlined text-[20px]">check_circle</span>
                </span>
                <div>
                  <h2 className="font-title text-title-md text-primary-text">Session complete</h2>
                  <p className="font-body text-body-md text-secondary-text">Nice steady work on {timer.activeTaskTitle}.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { timer.setMode('short'); timer.toggleRun(); }}
                className="w-full min-h-[44px] rounded-control bg-electric-blue text-white font-label text-label-lg"
              >
                Start {timer.durations.short}m short break
              </button>
            </article>
          )}
        </div>

        <div className="lg:col-span-5 flex flex-col gap-xl">
          {/* Current Task Card */}
          <section className="flex flex-col gap-sm">
            <h2 className="font-headline text-headline-md-mobile text-primary-text">Current task</h2>
            <div className="rounded-card glass-primary p-lg flex items-center justify-between gap-md">
              <div className="min-w-0">
                <span className="font-label text-label-sm text-cyan">{timer.activeTaskSubject}</span>
                <p className="font-title text-title-md text-primary-text truncate">{timer.activeTaskTitle}</p>
              </div>
              <button
                type="button"
                onClick={cycleTask}
                className="min-h-[40px] px-md rounded-control glass-quiet text-primary-text hover:bg-white/[0.10] font-label text-label-md shrink-0"
              >
                Switch
              </button>
            </div>
          </section>

          {/* Ambient Sound Control */}
          <section className="flex flex-col gap-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md-mobile text-primary-text">Ambient sound</h2>
              <span className="font-label text-label-md text-secondary-text">{timer.ambientSound || 'Off'}</span>
            </div>
            <div className="rounded-card glass-primary p-lg flex flex-col gap-md">
              <div className="grid grid-cols-3 gap-sm">
                {SOUNDS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => timer.setAmbientSound(timer.ambientSound === s ? null : s)}
                    className={`min-h-[42px] px-sm rounded-control font-label text-label-md ${
                      timer.ambientSound === s ? 'glass-active text-primary-text' : 'glass-quiet text-secondary-text hover:text-primary-text'
                    }`}
                  >
                    {s === 'Rain on glass' ? 'Rain' : s === 'Soft lo-fi' ? 'Lo-fi' : 'White noise'}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-md">
                <span className="material-symbols-outlined text-[18px] text-secondary-text">volume_up</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={timer.ambientVolume}
                  onChange={(e) => timer.setAmbientVolume(Number(e.target.value))}
                  aria-label="Ambient sound volume"
                  className="flex-1 accent-electric-blue"
                />
                <span className="font-label text-label-sm text-secondary-text tabular-nums w-9 text-right">
                  {timer.ambientVolume}%
                </span>
              </div>
            </div>
          </section>

          {/* Focus History */}
          <section className="flex flex-col gap-sm">
            <h2 className="font-headline text-headline-md-mobile text-primary-text">Recent focus history</h2>
            <div className="rounded-card glass-primary p-md flex flex-col gap-xs">
              {stats.recentSessions.length === 0 ? (
                <p className="font-body text-body-md text-secondary-text p-sm">No sessions recorded yet.</p>
              ) : (
                stats.recentSessions.slice(0, 6).map((s) => (
                  <div key={s.id} className="rounded-control glass-quiet px-md py-sm flex items-center justify-between gap-sm">
                    <div className="min-w-0">
                      <div className="font-body text-body-md text-primary-text truncate">{s.task_title}</div>
                      <div className="font-label text-label-sm text-secondary-text capitalize">{s.mode} session</div>
                    </div>
                    <span className="font-label text-label-md text-cyan tabular-nums">{s.duration_minutes}m</span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Custom Durations Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-lg">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setSettingsOpen(false)} />
          <form onSubmit={saveDurations} className="relative z-10 w-full max-w-[380px] rounded-hero glass-elevated p-xl flex flex-col gap-md">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md-mobile text-primary-text">Timer durations (min)</h2>
              <button type="button" onClick={() => setSettingsOpen(false)} className="w-9 h-9 rounded-pill glass-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-secondary-text">Focus block</span>
              <input type="number" min={1} max={120} value={customFocus} onChange={(e) => setCustomFocus(Number(e.target.value))} className="min-h-[42px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text" />
            </label>
            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-secondary-text">Short break</span>
              <input type="number" min={1} max={60} value={customShort} onChange={(e) => setCustomShort(Number(e.target.value))} className="min-h-[42px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text" />
            </label>
            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-secondary-text">Long break</span>
              <input type="number" min={1} max={90} value={customLong} onChange={(e) => setCustomLong(Number(e.target.value))} className="min-h-[42px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text" />
            </label>
            <button type="submit" className="min-h-[44px] rounded-control bg-electric-blue text-white font-label text-label-lg">
              Apply durations
            </button>
          </form>
        </div>
      )}
    </AppShell>
  );
}
