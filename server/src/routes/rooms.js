import { Router } from '../lib/miniExpress.js';
import crypto from 'node:crypto';
import { getDb } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = new Router();

let broadcastFn = () => {};
export function setRoomBroadcaster(fn) {
  broadcastFn = fn;
}

function getRoomDetail(db, roomId, { includeInviteToken = false } = {}) {
  const room = db.prepare('SELECT * FROM study_rooms WHERE id = ?').get(roomId);
  if (!room) return null;
  const safeRoom = includeInviteToken ? room : { ...room, invite_token: undefined };
  const participants = db.prepare(`
    SELECT rp.user_id, rp.role, rp.mic_on, rp.cam_on, rp.joined_at, u.name, u.major
    FROM room_participants rp
    JOIN users u ON u.id = rp.user_id
    WHERE rp.room_id = ?
    ORDER BY rp.joined_at ASC
  `).all(roomId);
  const messages = db.prepare(`
    SELECT id, user_id, user_name, content, created_at
    FROM room_messages
    WHERE room_id = ?
    ORDER BY created_at ASC
    LIMIT 60
  `).all(roomId);
  return { ...safeRoom, participants, messages };
}

router.get('/rooms', requireAuth, (req, res) => {
  const subject = String(req.query.subject || 'all').trim();
  const db = getDb();
  let rooms = db.prepare(`
    SELECT r.id, r.code, r.name, r.subject, r.visibility, r.owner_id, r.max_participants, r.timer_state_json, r.is_closed, r.created_at,
      (SELECT COUNT(*) FROM room_participants rp WHERE rp.room_id = r.id) as participant_count,
      EXISTS(SELECT 1 FROM room_participants rp2 WHERE rp2.room_id = r.id AND rp2.user_id = ?) as is_joined
    FROM study_rooms r
    WHERE r.is_closed = 0 AND (r.visibility IN ('public', 'friends') OR r.owner_id = ? OR EXISTS(SELECT 1 FROM room_participants rp3 WHERE rp3.room_id = r.id AND rp3.user_id = ?))
    ORDER BY r.created_at DESC
  `).all(req.user.id, req.user.id, req.user.id);

  if (subject && subject !== 'all') {
    rooms = rooms.filter((r) => r.subject.toLowerCase() === subject.toLowerCase());
  }
  return res.json({ rooms });
});

router.post('/rooms', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const subject = String(req.body?.subject || 'STEM').trim();
  const visibility = ['public', 'friends', 'invite'].includes(req.body?.visibility) ? req.body.visibility : 'public';
  if (name.length < 3 || name.length > 80) {
    return res.status(400).json({ error: 'Room name must be 3–80 characters.' });
  }

  const db = getDb();
  const id = crypto.randomUUID();
  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  const inviteToken = crypto.randomBytes(8).toString('hex');
  const now = new Date().toISOString();
  const timerState = JSON.stringify({ remainingSec: 1500, running: false, mode: 'focus' });

  db.prepare(`
    INSERT INTO study_rooms (id, code, name, subject, visibility, invite_token, owner_id, max_participants, timer_state_json, shared_notes, is_closed, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 12, ?, '', 0, ?)
  `).run(id, code, name, subject, visibility, inviteToken, req.user.id, timerState, now);

  db.prepare(`
    INSERT INTO room_participants (id, room_id, user_id, role, mic_on, cam_on, joined_at)
    VALUES (?, ?, ?, 'owner', 0, 0, ?)
  `).run(crypto.randomUUID(), id, req.user.id, now);

  return res.status(201).json({ room: getRoomDetail(db, id, { includeInviteToken: true }) });
});

router.get('/rooms/:id', requireAuth, (req, res) => {
  const db = getDb();
  const room = db.prepare('SELECT * FROM study_rooms WHERE id = ? AND is_closed = 0').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Study room not found or closed.' });

  const isMember = db.prepare('SELECT 1 FROM room_participants WHERE room_id = ? AND user_id = ?').get(room.id, req.user.id);
  if (room.visibility === 'invite' && room.owner_id !== req.user.id && !isMember) {
    return res.status(403).json({ error: 'Invite token required to view this private room.' });
  }
  return res.json({ room: getRoomDetail(db, room.id, { includeInviteToken: room.owner_id === req.user.id }) });
});

router.post('/rooms/:id/join', requireAuth, (req, res) => {
  const db = getDb();
  const room = db.prepare('SELECT * FROM study_rooms WHERE id = ? AND is_closed = 0').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Study room not found or closed.' });

  const already = db.prepare('SELECT 1 FROM room_participants WHERE room_id = ? AND user_id = ?').get(room.id, req.user.id);
  if (!already) {
    if (room.visibility === 'invite' && room.owner_id !== req.user.id) {
      const provided = String(req.body?.invite_token || req.query.invite || '').trim();
      if (!provided || provided !== room.invite_token) {
        return res.status(403).json({ error: 'Invalid or missing invite token for this private room.' });
      }
    }
    const count = db.prepare('SELECT COUNT(*) as c FROM room_participants WHERE room_id = ?').get(room.id).c;
    if (count >= room.max_participants) {
      return res.status(409).json({ error: 'This study room is currently full.' });
    }
    const role = room.owner_id === req.user.id ? 'owner' : 'member';
    db.prepare(`
      INSERT INTO room_participants (id, room_id, user_id, role, mic_on, cam_on, joined_at)
      VALUES (?, ?, ?, ?, 0, 0, ?)
    `).run(crypto.randomUUID(), room.id, req.user.id, role, new Date().toISOString());
  }

  const publicDetail = getRoomDetail(db, room.id, { includeInviteToken: false });
  broadcastFn(room.id, { type: 'room_update', room: publicDetail });
  const detail = room.owner_id === req.user.id ? getRoomDetail(db, room.id, { includeInviteToken: true }) : publicDetail;
  return res.json({ room: detail });
});

router.post('/rooms/:id/leave', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM room_participants WHERE room_id = ? AND user_id = ?').run(req.params.id, req.user.id);
  const detail = getRoomDetail(db, req.params.id);
  if (detail) broadcastFn(req.params.id, { type: 'room_update', room: detail });
  return res.json({ ok: true });
});

router.patch('/rooms/:id', requireAuth, (req, res) => {
  const db = getDb();
  const room = db.prepare('SELECT * FROM study_rooms WHERE id = ? AND is_closed = 0').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found.' });

  const isMember = db.prepare('SELECT 1 FROM room_participants WHERE room_id = ? AND user_id = ?').get(room.id, req.user.id);
  if (!isMember && room.owner_id !== req.user.id) {
    return res.status(403).json({ error: 'Join the room before updating state.' });
  }

  if (req.body?.shared_notes !== undefined) {
    db.prepare('UPDATE study_rooms SET shared_notes = ? WHERE id = ?').run(String(req.body.shared_notes).slice(0, 8000), room.id);
  }
  if (req.body?.timer_state !== undefined && room.owner_id === req.user.id) {
    db.prepare('UPDATE study_rooms SET timer_state_json = ? WHERE id = ?').run(JSON.stringify(req.body.timer_state), room.id);
  }
  if (req.body?.rotate_invite && room.owner_id === req.user.id) {
    const newTok = crypto.randomBytes(8).toString('hex');
    db.prepare('UPDATE study_rooms SET invite_token = ? WHERE id = ?').run(newTok, room.id);
  }
  if (req.body?.mic_on !== undefined || req.body?.cam_on !== undefined) {
    const me = db.prepare('SELECT * FROM room_participants WHERE room_id = ? AND user_id = ?').get(room.id, req.user.id);
    if (me) {
      const mic = req.body.mic_on !== undefined ? (req.body.mic_on ? 1 : 0) : me.mic_on;
      const cam = req.body.cam_on !== undefined ? (req.body.cam_on ? 1 : 0) : me.cam_on;
      db.prepare('UPDATE room_participants SET mic_on = ?, cam_on = ? WHERE id = ?').run(mic, cam, me.id);
    }
  }

  const publicDetail = getRoomDetail(db, room.id, { includeInviteToken: false });
  broadcastFn(room.id, { type: 'room_update', room: publicDetail });
  const detail = room.owner_id === req.user.id ? getRoomDetail(db, room.id, { includeInviteToken: true }) : publicDetail;
  return res.json({ room: detail });
});

router.delete('/rooms/:id', requireAuth, (req, res) => {
  const db = getDb();
  const room = db.prepare('SELECT * FROM study_rooms WHERE id = ?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  if (room.owner_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the room owner can close this room.' });
  }
  db.prepare('UPDATE study_rooms SET is_closed = 1 WHERE id = ?').run(room.id);
  broadcastFn(room.id, { type: 'room_closed', roomId: room.id });
  return res.json({ ok: true });
});

router.post('/rooms/:id/messages', requireAuth, (req, res) => {
  const content = String(req.body?.content || '').trim();
  if (!content || content.length > 1000) {
    return res.status(400).json({ error: 'Message must be 1–1000 characters.' });
  }
  const db = getDb();
  const isMember = db.prepare('SELECT 1 FROM room_participants WHERE room_id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Join the room to send messages.' });

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO room_messages (id, room_id, user_id, user_name, content, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, req.params.id, req.user.id, req.user.name, content, now);

  const msg = db.prepare('SELECT * FROM room_messages WHERE id = ?').get(id);
  broadcastFn(req.params.id, { type: 'room_message', message: msg });
  return res.status(201).json({ message: msg });
});

router.post('/reports', requireAuth, (req, res) => {
  const targetType = String(req.body?.target_type || '').trim();
  const targetId = String(req.body?.target_id || '').trim();
  const reason = String(req.body?.reason || '').trim();
  if (!targetType || !targetId || reason.length < 3) {
    return res.status(400).json({ error: 'Report target and reason are required.' });
  }
  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO moderation_reports (id, reporter_id, target_type, target_id, reason, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'open', ?)
  `).run(id, req.user.id, targetType, targetId, reason.slice(0, 500), new Date().toISOString());
  return res.status(201).json({ ok: true, reportId: id });
});

export default router;
