import React, { useEffect, useState } from 'react';
import { useNavigate } from '../lib/router';
import { AppShell } from '../components/AppShell';
import { useTimer } from '../context/TimerContext';
import { useToast } from '../context/ToastContext';
import { apiFetch } from '../lib/api';

export function TasksPage() {
  const { setActiveTask } = useTimer();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tasks, setTasks] = useState<any[]>([]);
  const [filter, setFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Organic Chemistry');
  const [dueLabel, setDueLabel] = useState('Today · 6:00 PM');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [loading, setLoading] = useState(true);

  const loadTasks = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ tasks: any[] }>('/tasks');
      setTasks(res.tasks || []);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTasks();
  }, []);

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const res = await apiFetch<{ task: any }>('/tasks', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), subject, due_label: dueLabel, priority })
      });
      setTasks((prev) => [res.task, ...prev]);
      setTitle('');
      showToast('Task created', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const toggleTask = async (task: any) => {
    try {
      const res = await apiFetch<{ task: any }>(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed: !Boolean(task.completed) })
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const deleteTask = async (id: string) => {
    try {
      await apiFetch(`/tasks/${id}`, { method: 'DELETE' });
      setTasks((prev) => prev.filter((t) => t.id !== id));
      showToast('Task deleted', 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const visible = tasks.filter((t) => {
    if (filter === 'pending') return !t.completed;
    if (filter === 'done') return Boolean(t.completed);
    return true;
  });

  return (
    <AppShell title="Tasks & plan" subtitle={`${tasks.filter((t) => !t.completed).length} pending · ${tasks.filter((t) => t.completed).length} completed`}>
      <form onSubmit={addTask} className="rounded-hero glass-elevated p-lg flex flex-col gap-md">
        <h2 className="font-title text-title-md text-primary-text">New study task</h2>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What do you need to study or submit?"
          className="min-h-[44px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-body-md text-primary-text focus:outline-none focus:border-cyan"
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-sm">
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className="min-h-[40px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-body-md text-primary-text"
          />
          <input
            type="text"
            value={dueLabel}
            onChange={(e) => setDueLabel(e.target.value)}
            placeholder="Deadline"
            className="min-h-[40px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-body-md text-primary-text"
          />
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as any)}
            className="min-h-[40px] rounded-control bg-surface-elevated border border-white/[0.14] px-md text-body-md text-primary-text"
          >
            <option value="high">High priority</option>
            <option value="medium">Medium priority</option>
            <option value="low">Low priority</option>
          </select>
        </div>
        <button type="submit" className="min-h-[42px] rounded-control bg-electric-blue text-white font-label text-label-lg">
          Add task
        </button>
      </form>

      <div className="flex gap-sm">
        {(['all', 'pending', 'done'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`min-h-[36px] px-lg rounded-pill font-label text-label-md capitalize ${
              filter === f ? 'glass-active text-primary-text' : 'glass-quiet text-secondary-text'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-sm">
        {loading ? (
          <div className="h-[120px] rounded-hero glass-primary animate-pulse" />
        ) : visible.length === 0 ? (
          <div className="rounded-hero glass-primary p-xl text-center text-body-md text-secondary-text">
            No tasks in this view.
          </div>
        ) : (
          visible.map((t) => (
            <div key={t.id} className="rounded-card glass-primary p-md flex items-center justify-between gap-md">
              <button type="button" onClick={() => toggleTask(t)} className="flex items-center gap-md min-w-0 flex-1 text-left">
                <span className={`w-5 h-5 rounded-[6px] border flex items-center justify-center shrink-0 ${
                  t.completed ? 'bg-electric-blue border-electric-blue text-white' : 'border-white/[0.28]'
                }`}>
                  {Boolean(t.completed) && <span className="material-symbols-outlined text-[14px]">check</span>}
                </span>
                <div className="min-w-0">
                  <div className={`font-body text-body-md truncate ${t.completed ? 'line-through text-secondary-text' : 'text-primary-text'}`}>
                    {t.title}
                  </div>
                  <div className="font-label text-label-sm text-secondary-text">
                    {t.subject} · {t.due_label} · <span className="capitalize">{t.priority}</span>
                  </div>
                </div>
              </button>
              <div className="flex items-center gap-xs shrink-0">
                {!t.completed && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTask(t.id, t.title, t.subject);
                      navigate('/focus');
                    }}
                    aria-label="Focus on this task"
                    className="w-9 h-9 rounded-pill glass-quiet text-cyan flex items-center justify-center"
                  >
                    <span className="material-symbols-outlined text-[18px]">timer</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => deleteTask(t.id)}
                  aria-label="Delete task"
                  className="w-9 h-9 rounded-pill glass-quiet text-secondary-text hover:text-error flex items-center justify-center"
                >
                  <span className="material-symbols-outlined text-[18px]">delete</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </AppShell>
  );
}
