import { Router } from '../lib/miniExpress.js';
import crypto from 'node:crypto';
import { getDb } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = new Router();

router.get('/courses', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || 'all').trim();
  const filter = String(req.query.filter || 'all').trim();

  const db = getDb();
  let rows = db.prepare(`
    SELECT c.*, COALESCE(cp.progress_pct, 0) as progress_pct,
      COALESCE(cp.completed_modules_json, '[]') as completed_modules_json,
      COALESCE(cp.is_saved, 0) as is_saved,
      cp.last_viewed_at
    FROM courses c
    LEFT JOIN course_progress cp ON cp.course_id = c.id AND cp.user_id = ?
    ORDER BY c.created_at ASC
  `).all(req.user.id);

  if (q) {
    rows = rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.provider.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
    );
  }
  if (category && category !== 'all') {
    rows = rows.filter((r) => r.category.toLowerCase() === category.toLowerCase());
  }
  if (filter === 'hosted') rows = rows.filter((r) => r.source_type === 'hosted');
  else if (filter === 'external') rows = rows.filter((r) => r.source_type === 'external');
  else if (filter === 'free') rows = rows.filter((r) => r.access_label.toLowerCase().includes('free'));
  else if (filter === 'saved') rows = rows.filter((r) => Boolean(r.is_saved));

  return res.json({ courses: rows });
});

router.post('/courses/:id/bookmark', requireAuth, (req, res) => {
  const db = getDb();
  const course = db.prepare('SELECT id FROM courses WHERE id = ?').get(req.params.id);
  if (!course) return res.status(404).json({ error: 'Course not found.' });

  const existing = db.prepare('SELECT * FROM course_progress WHERE user_id = ? AND course_id = ?').get(req.user.id, req.params.id);
  const now = new Date().toISOString();
  if (existing) {
    const nextSaved = existing.is_saved ? 0 : 1;
    db.prepare('UPDATE course_progress SET is_saved = ?, last_viewed_at = ? WHERE id = ?').run(nextSaved, now, existing.id);
    return res.json({ is_saved: Boolean(nextSaved) });
  }
  db.prepare(`
    INSERT INTO course_progress (id, user_id, course_id, progress_pct, completed_modules_json, is_saved, last_viewed_at)
    VALUES (?, ?, ?, 0, '[]', 1, ?)
  `).run(crypto.randomUUID(), req.user.id, req.params.id, now);
  return res.json({ is_saved: true });
});

router.patch('/courses/:id/progress', requireAuth, (req, res) => {
  const db = getDb();
  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(req.params.id);
  if (!course) return res.status(404).json({ error: 'Course not found.' });

  const rawCompleted = Array.isArray(req.body?.completed_modules) ? req.body.completed_modules : null;
  const completedModules = rawCompleted ? Array.from(new Set(rawCompleted.map((m) => String(m)))) : null;
  const modules = JSON.parse(course.modules_json || '[]');
  let progressPct = null;
  if (req.body?.progress_pct !== undefined) {
    const num = Number(req.body.progress_pct);
    if (!Number.isFinite(num)) {
      return res.status(400).json({ error: 'progress_pct must be a valid number.' });
    }
    progressPct = Math.max(0, Math.min(100, Math.round(num)));
  }

  if (completedModules && modules.length > 0) {
    const validIds = new Set(modules.map((m) => m.id));
    const matchedCount = completedModules.filter((id) => validIds.has(id)).length;
    progressPct = Math.min(100, Math.round((matchedCount / modules.length) * 100));
  }

  const existing = db.prepare('SELECT * FROM course_progress WHERE user_id = ? AND course_id = ?').get(req.user.id, req.params.id);
  const now = new Date().toISOString();
  if (existing) {
    const nextPct = progressPct !== null ? progressPct : existing.progress_pct;
    const nextMods = completedModules ? JSON.stringify(completedModules) : existing.completed_modules_json;
    db.prepare('UPDATE course_progress SET progress_pct = ?, completed_modules_json = ?, last_viewed_at = ? WHERE id = ?')
      .run(nextPct, nextMods, now, existing.id);
    return res.json({ progress_pct: nextPct, completed_modules: JSON.parse(nextMods) });
  }

  const finalPct = progressPct ?? 0;
  const finalMods = JSON.stringify(completedModules || []);
  db.prepare(`
    INSERT INTO course_progress (id, user_id, course_id, progress_pct, completed_modules_json, is_saved, last_viewed_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `).run(crypto.randomUUID(), req.user.id, req.params.id, finalPct, finalMods, now);
  return res.json({ progress_pct: finalPct, completed_modules: completedModules || [] });
});

router.get('/resources', requireAuth, (req, res) => {
  const category = String(req.query.category || 'all').trim();
  const q = String(req.query.q || '').trim().toLowerCase();
  const savedOnly = req.query.savedOnly === 'true';

  const db = getDb();
  let rows = db.prepare(`
    SELECT r.*, CASE WHEN sr.user_id IS NOT NULL THEN 1 ELSE 0 END as is_saved
    FROM resources r
    LEFT JOIN saved_resources sr ON sr.resource_id = r.id AND sr.user_id = ?
    ORDER BY r.created_at DESC
  `).all(req.user.id);

  if (category && category !== 'all') {
    rows = rows.filter((r) => r.category === category);
  }
  if (q) {
    rows = rows.filter((r) => r.title.toLowerCase().includes(q) || r.provider.toLowerCase().includes(q) || r.description.toLowerCase().includes(q));
  }
  if (savedOnly) rows = rows.filter((r) => Boolean(r.is_saved));

  return res.json({ resources: rows });
});

router.post('/resources/:id/bookmark', requireAuth, (req, res) => {
  const db = getDb();
  const resItem = db.prepare('SELECT id FROM resources WHERE id = ?').get(req.params.id);
  if (!resItem) return res.status(404).json({ error: 'Resource not found.' });

  const existing = db.prepare('SELECT 1 FROM saved_resources WHERE user_id = ? AND resource_id = ?').get(req.user.id, req.params.id);
  if (existing) {
    db.prepare('DELETE FROM saved_resources WHERE user_id = ? AND resource_id = ?').run(req.user.id, req.params.id);
    return res.json({ is_saved: false });
  }
  db.prepare('INSERT INTO saved_resources (user_id, resource_id, created_at) VALUES (?, ?, ?)').run(req.user.id, req.params.id, new Date().toISOString());
  return res.json({ is_saved: true });
});

export default router;
