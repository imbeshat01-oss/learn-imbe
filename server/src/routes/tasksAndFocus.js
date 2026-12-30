import { Router } from '../lib/miniExpress.js';
import crypto from 'node:crypto';
import { getDb } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = new Router();

router.get('/dashboard', requireAuth, (req, res) => {
  const db = getDb();
  const uid = req.user.id;
  const user = db.prepare('SELECT id, name, email, major, avatar_url FROM users WHERE id = ?').get(uid);
  const tasks = db.prepare('SELECT * FROM study_tasks WHERE user_id = ? ORDER BY completed ASC, created_at DESC').all(uid);

  const todayIso = new Date().toISOString().slice(0, 10);
  const weekAgoIso = new Date(Date.now() - 7 * 86400 * 1000).toISOString();

  const todayFocus = db.prepare(`
    SELECT COALESCE(SUM(duration_minutes), 0) as mins
    FROM focus_sessions
    WHERE user_id = ? AND mode = 'focus' AND substr(ended_at, 1, 10) = ?
  `).get(uid, todayIso).mins;

  const weeklyFocus = db.prepare(`
    SELECT COALESCE(SUM(duration_minutes), 0) as mins
    FROM focus_sessions
    WHERE user_id = ? AND mode = 'focus' AND ended_at >= ?
  `).get(uid, weekAgoIso).mins;

  const rhythmDays = db.prepare(`
    SELECT COUNT(DISTINCT substr(ended_at, 1, 10)) as days
    FROM focus_sessions
    WHERE user_id = ? AND mode = 'focus' AND ended_at >= ?
  `).get(uid, weekAgoIso).days;

  const tasksDone = db.prepare('SELECT COUNT(*) as c FROM study_tasks WHERE user_id = ? AND completed = 1').get(uid).c;

  const recentCourses = db.prepare(`
    SELECT c.*, cp.progress_pct, cp.is_saved, cp.last_viewed_at
    FROM courses c
    LEFT JOIN course_progress cp ON cp.course_id = c.id AND cp.user_id = ?
    ORDER BY COALESCE(cp.last_viewed_at, '') DESC, c.created_at ASC
    LIMIT 4
  `).all(uid);

  const activeRooms = db.prepare(`
    SELECT r.id, r.code, r.name, r.subject, r.visibility, r.max_participants,
      (SELECT COUNT(*) FROM room_participants rp WHERE rp.room_id = r.id) as participant_count
    FROM study_rooms r
    WHERE r.is_closed = 0 AND (r.visibility = 'public' OR r.owner_id = ?)
    ORDER BY r.created_at DESC
    LIMIT 3
  `).all(uid);

  const unreadNotifs = db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(uid).c;
  const savedResourcesCount = db.prepare('SELECT COUNT(*) as c FROM saved_resources WHERE user_id = ?').get(uid).c;

  return res.json({
    user,
    stats: {
      todayFocusMinutes: todayFocus,
      weeklyFocusMinutes: weeklyFocus,
      tasksDone,
      studyRhythmDays: rhythmDays,
      savedResourcesCount,
      unreadNotifications: unreadNotifs
    },
    tasks,
    recentCourses,
    activeRooms
  });
});

router.get('/tasks', requireAuth, (req, res) => {
  const db = getDb();
  const tasks = db.prepare('SELECT * FROM study_tasks WHERE user_id = ? ORDER BY completed ASC, created_at DESC').all(req.user.id);
  return res.json({ tasks });
});

router.post('/tasks', requireAuth, (req, res) => {
  const title = String(req.body?.title || '').trim();
  const subject = String(req.body?.subject || 'General').trim();
  const dueLabel = String(req.body?.due_label || 'Today').trim();
  const priority = ['low', 'medium', 'high'].includes(req.body?.priority) ? req.body.priority : 'medium';

  if (title.length < 2 || title.length > 160) {
    return res.status(400).json({ error: 'Task title must be 2–160 characters.' });
  }

  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO study_tasks (id, user_id, title, subject, due_label, due_at, priority, completed, completed_at, created_at)
    VALUES (?, ?, ?, ?, ?, '', ?, 0, '', ?)
  `).run(id, req.user.id, title, subject, dueLabel, priority, now);

  const task = db.prepare('SELECT * FROM study_tasks WHERE id = ?').get(id);
  return res.status(201).json({ task });
});

router.patch('/tasks/:id', requireAuth, (req, res) => {
  const db = getDb();
  const task = db.prepare('SELECT * FROM study_tasks WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!task) return res.status(404).json({ error: 'Task not found.' });

  const title = req.body?.title !== undefined ? String(req.body.title).trim() : task.title;
  const subject = req.body?.subject !== undefined ? String(req.body.subject).trim() : task.subject;
  const dueLabel = req.body?.due_label !== undefined ? String(req.body.due_label).trim() : task.due_label;
  const priority = ['low', 'medium', 'high'].includes(req.body?.priority) ? req.body.priority : task.priority;
  const completed = req.body?.completed !== undefined ? (req.body.completed ? 1 : 0) : task.completed;
  const completedAt = completed ? (task.completed_at || new Date().toISOString()) : '';

  if (title.length < 2) return res.status(400).json({ error: 'Task title is too short.' });

  db.prepare(`
    UPDATE study_tasks
    SET title = ?, subject = ?, due_label = ?, priority = ?, completed = ?, completed_at = ?
    WHERE id = ? AND user_id = ?
  `).run(title, subject, dueLabel, priority, completed, completedAt, req.params.id, req.user.id);

  const updated = db.prepare('SELECT * FROM study_tasks WHERE id = ?').get(req.params.id);
  return res.json({ task: updated });
});

router.delete('/tasks/:id', requireAuth, (req, res) => {
  const db = getDb();
  const info = db.prepare('DELETE FROM study_tasks WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Task not found.' });
  return res.json({ ok: true });
});

router.get('/focus/stats', requireAuth, (req, res) => {
  const db = getDb();
  const uid = req.user.id;
  const todayIso = new Date().toISOString().slice(0, 10);
  const weekAgoIso = new Date(Date.now() - 7 * 86400 * 1000).toISOString();

  const todayMinutes = db.prepare(`
    SELECT COALESCE(SUM(duration_minutes), 0) as mins
    FROM focus_sessions WHERE user_id = ? AND mode = 'focus' AND substr(ended_at, 1, 10) = ?
  `).get(uid, todayIso).mins;

  const weeklyMinutes = db.prepare(`
    SELECT COALESCE(SUM(duration_minutes), 0) as mins
    FROM focus_sessions WHERE user_id = ? AND mode = 'focus' AND ended_at >= ?
  `).get(uid, weekAgoIso).mins;

  const recentSessions = db.prepare(`
    SELECT * FROM focus_sessions WHERE user_id = ? ORDER BY ended_at DESC LIMIT 15
  `).all(uid);

  return res.json({ todayMinutes, weeklyMinutes, recentSessions });
});

router.post('/focus/sessions', requireAuth, (req, res) => {
  const mode = ['focus', 'short', 'long'].includes(req.body?.mode) ? req.body.mode : 'focus';
  const rawDuration = req.body?.duration_minutes !== undefined ? Number(req.body.duration_minutes) : 25;
  if (!Number.isFinite(rawDuration)) {
    return res.status(400).json({ error: 'duration_minutes must be a valid number.' });
  }
  const durationMinutes = Math.max(1, Math.min(180, Math.round(rawDuration)));
  const taskTitle = String(req.body?.task_title || 'General Study').trim().slice(0, 160);
  const rawTaskId = req.body?.task_id ? String(req.body.task_id) : null;
  const completed = req.body?.completed === false ? 0 : 1;

  const db = getDb();
  let taskId = null;
  if (rawTaskId) {
    const ownedTask = db.prepare('SELECT id FROM study_tasks WHERE id = ? AND user_id = ?').get(rawTaskId, req.user.id);
    if (!ownedTask) {
      return res.status(404).json({ error: 'Referenced study task not found.' });
    }
    taskId = ownedTask.id;
  }
  const id = crypto.randomUUID();
  const endedAt = new Date().toISOString();
  const startedAt = new Date(Date.now() - durationMinutes * 60_000).toISOString();

  db.prepare(`
    INSERT INTO focus_sessions (id, user_id, task_id, task_title, mode, duration_minutes, completed, started_at, ended_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, taskId, taskTitle, mode, durationMinutes, completed, startedAt, endedAt);

  return res.status(201).json({ session: db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id) });
});

export default router;
