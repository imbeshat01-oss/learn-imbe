import { Router } from '../lib/miniExpress.js';
import crypto from 'node:crypto';
import { getDb, seedStarterUserWorkspace } from '../db.js';
import { requireAuth, signToken, hashPassword, verifyPassword } from '../middleware/auth.js';

const router = new Router();

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    major: row.major,
    avatarUrl: row.avatar_url,
    role: row.role,
    emailVerified: Boolean(row.email_verified),
    createdAt: row.created_at
  };
}

router.post('/signup', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const major = String(req.body?.major || 'Undergraduate Student').trim();

  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const now = new Date().toISOString();
  const userId = crypto.randomUUID();
  const hash = hashPassword(password);

  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, major, avatar_url, role, email_verified, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, '/images/avatar-maya.png', 'student', 1, ?, ?)
  `).run(userId, name, email, hash, major, now, now);

  db.prepare(`
    INSERT INTO user_profiles (user_id, university, graduation_year, bio, skills_json, career_goals, is_public, updated_at)
    VALUES (?, '', '', '', '[]', '', 1, ?)
  `).run(userId, now);

  seedStarterUserWorkspace(db, userId);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  const token = signToken(user);
  return res.status(201).json({ token, user: sanitizeUser(user) });
});

router.post('/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const token = signToken(user);
  return res.json({ token, user: sanitizeUser(user) });
});

router.post('/logout', (_req, res) => {
  return res.json({ ok: true });
});

router.post('/forgot-password', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) return res.status(400).json({ error: 'Email is required.' });

  const db = getDb();
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  let devToken = null;
  if (user) {
    const rawToken = crypto.randomBytes(20).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare(`
      INSERT INTO password_resets (id, user_id, token_hash, expires_at, used, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(crypto.randomUUID(), user.id, tokenHash, expiresAt, new Date().toISOString());
    if (process.env.NODE_ENV !== 'production') {
      devToken = rawToken;
    }
  }
  return res.json({
    ok: true,
    message: 'If an account matches that email, a reset token has been generated.',
    ...(devToken ? { devResetToken: devToken } : {})
  });
});

router.post('/reset-password', (req, res) => {
  const token = String(req.body?.token || '').trim();
  const newPassword = String(req.body?.newPassword || '');
  if (!token || newPassword.length < 8) {
    return res.status(400).json({ error: 'Valid reset token and password (8+ chars) are required.' });
  }

  const db = getDb();
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row = db.prepare(`
    SELECT * FROM password_resets
    WHERE token_hash = ? AND used = 0 AND expires_at > ?
    ORDER BY created_at DESC LIMIT 1
  `).get(tokenHash, new Date().toISOString());

  if (!row) {
    return res.status(400).json({ error: 'Reset token is invalid or expired.' });
  }

  const newHash = hashPassword(newPassword);
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(newHash, new Date().toISOString(), row.user_id);
  db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(row.id);

  return res.json({ ok: true, message: 'Password updated successfully. You can now log in.' });
});

router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  return res.json({ user: sanitizeUser(user) });
});

export default router;
