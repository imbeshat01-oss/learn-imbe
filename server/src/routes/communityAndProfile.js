import { Router } from '../lib/miniExpress.js';
import crypto from 'node:crypto';
import { getDb } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = new Router();

// Community Posts
router.get('/community/posts', requireAuth, (req, res) => {
  const db = getDb();
  const posts = db.prepare(`
    SELECT p.*,
      (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.id) as comment_count,
      (SELECT COUNT(*) FROM post_reactions r WHERE r.post_id = p.id) as reaction_count,
      EXISTS(SELECT 1 FROM post_reactions r2 WHERE r2.post_id = p.id AND r2.user_id = ?) as user_reacted,
      EXISTS(SELECT 1 FROM saved_posts sp WHERE sp.post_id = p.id AND sp.user_id = ?) as is_saved
    FROM community_posts p
    ORDER BY p.created_at DESC
    LIMIT 50
  `).all(req.user.id, req.user.id);
  return res.json({ posts });
});

router.post('/community/posts', requireAuth, (req, res) => {
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  const category = String(req.body?.category || 'Discussion').trim();

  if (title.length < 3 || title.length > 140 || body.length < 5 || body.length > 3000) {
    return res.status(400).json({ error: 'Post title (3–140 chars) and body (5–3000 chars) are required.' });
  }

  const db = getDb();
  const user = db.prepare('SELECT name, major FROM users WHERE id = ?').get(req.user.id);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO community_posts (id, user_id, author_name, author_major, title, body, category, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, user.name, user.major, title, body, category, now);

  const post = db.prepare('SELECT *, 0 as comment_count, 0 as reaction_count, 0 as user_reacted, 0 as is_saved FROM community_posts WHERE id = ?').get(id);
  return res.status(201).json({ post });
});

router.delete('/community/posts/:id', requireAuth, (req, res) => {
  const db = getDb();
  const info = db.prepare('DELETE FROM community_posts WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Post not found or unauthorized.' });
  return res.json({ ok: true });
});

router.get('/community/posts/:id/comments', requireAuth, (req, res) => {
  const db = getDb();
  const comments = db.prepare('SELECT * FROM post_comments WHERE post_id = ? ORDER BY created_at ASC').all(req.params.id);
  return res.json({ comments });
});

router.post('/community/posts/:id/comments', requireAuth, (req, res) => {
  const body = String(req.body?.body || '').trim();
  if (!body || body.length > 1500) {
    return res.status(400).json({ error: 'Comment must be 1–1500 characters.' });
  }
  const db = getDb();
  const post = db.prepare('SELECT id FROM community_posts WHERE id = ?').get(req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO post_comments (id, post_id, user_id, author_name, body, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, post.id, req.user.id, req.user.name, body, now);

  return res.status(201).json({ comment: db.prepare('SELECT * FROM post_comments WHERE id = ?').get(id) });
});

router.post('/community/posts/:id/react', requireAuth, (req, res) => {
  const db = getDb();
  const post = db.prepare('SELECT id FROM community_posts WHERE id = ?').get(req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  const existing = db.prepare('SELECT 1 FROM post_reactions WHERE post_id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (existing) {
    db.prepare('DELETE FROM post_reactions WHERE post_id = ? AND user_id = ?').run(req.params.id, req.user.id);
    return res.json({ reacted: false });
  }
  db.prepare('INSERT INTO post_reactions (post_id, user_id, type) VALUES (?, ?, ?)').run(req.params.id, req.user.id, 'helpful');
  return res.json({ reacted: true });
});

router.post('/community/posts/:id/save', requireAuth, (req, res) => {
  const db = getDb();
  const post = db.prepare('SELECT id FROM community_posts WHERE id = ?').get(req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  const existing = db.prepare('SELECT 1 FROM saved_posts WHERE post_id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (existing) {
    db.prepare('DELETE FROM saved_posts WHERE post_id = ? AND user_id = ?').run(req.params.id, req.user.id);
    return res.json({ saved: false });
  }
  db.prepare('INSERT INTO saved_posts (post_id, user_id) VALUES (?, ?)').run(req.params.id, req.user.id);
  return res.json({ saved: true });
});

// Career & Profile
router.get('/profile', requireAuth, (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT id, name, email, major, avatar_url, created_at FROM users WHERE id = ?').get(req.user.id);
  const profile = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(req.user.id);
  const projects = db.prepare('SELECT * FROM user_projects WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
  const roadmaps = db.prepare('SELECT * FROM learning_roadmaps WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
  return res.json({ user, profile, projects, roadmaps });
});

router.patch('/profile', requireAuth, (req, res) => {
  const db = getDb();
  const now = new Date().toISOString();
  if (req.body?.name || req.body?.major) {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    const name = req.body.name ? String(req.body.name).trim() : user.name;
    const major = req.body.major ? String(req.body.major).trim() : user.major;
    db.prepare('UPDATE users SET name = ?, major = ?, updated_at = ? WHERE id = ?').run(name, major, now, req.user.id);
  }
  const existing = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(req.user.id);
  const university = req.body?.university !== undefined ? String(req.body.university).trim() : (existing?.university || '');
  const graduationYear = req.body?.graduation_year !== undefined ? String(req.body.graduation_year).trim() : (existing?.graduation_year || '');
  const bio = req.body?.bio !== undefined ? String(req.body.bio).trim() : (existing?.bio || '');
  const careerGoals = req.body?.career_goals !== undefined ? String(req.body.career_goals).trim() : (existing?.career_goals || '');
  const skillsJson = Array.isArray(req.body?.skills) ? JSON.stringify(req.body.skills) : (existing?.skills_json || '[]');
  const isPublic = req.body?.is_public !== undefined ? (req.body.is_public ? 1 : 0) : (existing?.is_public ?? 1);

  db.prepare(`
    INSERT INTO user_profiles (user_id, university, graduation_year, bio, skills_json, career_goals, is_public, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      university = excluded.university,
      graduation_year = excluded.graduation_year,
      bio = excluded.bio,
      skills_json = excluded.skills_json,
      career_goals = excluded.career_goals,
      is_public = excluded.is_public,
      updated_at = excluded.updated_at
  `).run(req.user.id, university, graduationYear, bio, skillsJson, careerGoals, isPublic, now);

  return res.json({
    user: db.prepare('SELECT id, name, email, major, avatar_url FROM users WHERE id = ?').get(req.user.id),
    profile: db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(req.user.id)
  });
});

router.post('/profile/projects', requireAuth, (req, res) => {
  const title = String(req.body?.title || '').trim();
  if (title.length < 2) return res.status(400).json({ error: 'Project title is required.' });
  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO user_projects (id, user_id, title, description, tech_stack, repo_url, live_url, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, req.user.id, title,
    String(req.body?.description || '').trim(),
    String(req.body?.tech_stack || '').trim(),
    String(req.body?.repo_url || '').trim(),
    String(req.body?.live_url || '').trim(),
    new Date().toISOString()
  );
  return res.status(201).json({ project: db.prepare('SELECT * FROM user_projects WHERE id = ?').get(id) });
});

router.delete('/profile/projects/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM user_projects WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  return res.json({ ok: true });
});

router.post('/profile/roadmaps', requireAuth, (req, res) => {
  const title = String(req.body?.title || '').trim();
  if (title.length < 2) return res.status(400).json({ error: 'Milestone title is required.' });
  const rawPct = req.body?.progress_pct !== undefined ? Number(req.body.progress_pct) : 0;
  if (!Number.isFinite(rawPct)) return res.status(400).json({ error: 'progress_pct must be a valid number.' });
  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO learning_roadmaps (id, user_id, title, category, status, target_date, progress_pct, created_at)
    VALUES (?, ?, ?, ?, 'in_progress', ?, ?, ?)
  `).run(
    id, req.user.id, title,
    String(req.body?.category || 'Skill').trim(),
    String(req.body?.target_date || '').trim(),
    Math.max(0, Math.min(100, Math.round(rawPct))),
    new Date().toISOString()
  );
  return res.status(201).json({ roadmap: db.prepare('SELECT * FROM learning_roadmaps WHERE id = ?').get(id) });
});

router.patch('/profile/roadmaps/:id', requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM learning_roadmaps WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'Roadmap item not found.' });
  let pct = row.progress_pct;
  if (req.body?.progress_pct !== undefined) {
    const num = Number(req.body.progress_pct);
    if (!Number.isFinite(num)) return res.status(400).json({ error: 'progress_pct must be a valid number.' });
    pct = Math.max(0, Math.min(100, Math.round(num)));
  }
  const status = pct >= 100 ? 'completed' : 'in_progress';
  db.prepare('UPDATE learning_roadmaps SET progress_pct = ?, status = ? WHERE id = ?').run(pct, status, row.id);
  return res.json({ roadmap: db.prepare('SELECT * FROM learning_roadmaps WHERE id = ?').get(row.id) });
});

router.delete('/profile/roadmaps/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM learning_roadmaps WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  return res.json({ ok: true });
});

// Notifications
router.get('/notifications', requireAuth, (req, res) => {
  const db = getDb();
  const notifications = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(req.user.id);
  return res.json({ notifications });
});

router.post('/notifications/read-all', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  return res.json({ ok: true });
});

export default router;
