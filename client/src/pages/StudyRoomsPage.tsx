import React, { useEffect, useState, useRef } from 'react';
import { useSearchParams } from '../lib/router';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, getToken, getWsBase } from '../lib/api';

export function StudyRoomsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [rooms, setRooms] = useState<any[]>([]);
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [activeRoom, setActiveRoom] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  const [roomName, setRoomName] = useState('');
  const [roomSubject, setRoomSubject] = useState('STEM');
  const [roomVisibility, setRoomVisibility] = useState('public');

  const [chatText, setChatText] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [inviteModalRoom, setInviteModalRoom] = useState<any>(null);
  const [inviteInput, setInviteInput] = useState('');

  const wsRef = useRef<WebSocket | null>(null);

  const loadRooms = async () => {
    setLoading(true);
    try {
      const q = subjectFilter !== 'all' ? `?subject=${encodeURIComponent(subjectFilter)}` : '';
      const data = await apiFetch<{ rooms: any[] }>(`/rooms${q}`);
      setRooms(data.rooms || []);

      const joinId = searchParams.get('join');
      if (joinId && !activeRoom) {
        await joinRoom(joinId);
        setSearchParams({});
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRooms();
  }, [subjectFilter]);

  useEffect(() => {
    if (!activeRoom) {
      wsRef.current?.close();
      wsRef.current = null;
      return;
    }
    const token = getToken();
    if (!token || token.startsWith('local-')) return;
    const ws = new WebSocket(`${getWsBase()}?roomId=${encodeURIComponent(activeRoom.id)}&token=${encodeURIComponent(token)}`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'room_update' && msg.room) {
          setActiveRoom(msg.room);
          setNotesDraft(msg.room.shared_notes || '');
        } else if (msg.type === 'room_message' && msg.message) {
          setActiveRoom((prev: any) =>
            prev ? { ...prev, messages: [...(prev.messages || []), msg.message] } : prev
          );
        } else if (msg.type === 'room_closed') {
          showToast('Room was closed by the host', 'info');
          setActiveRoom(null);
          loadRooms();
        }
      } catch {}
    };
    wsRef.current = ws;
    return () => ws.close();
  }, [activeRoom?.id]);

  const joinRoom = async (roomId: string, inviteToken?: string) => {
    try {
      const res = await apiFetch<{ room: any }>(`/rooms/${roomId}/join`, {
        method: 'POST',
        body: JSON.stringify({ invite_token: inviteToken || '' })
      });
      setActiveRoom(res.room);
      setNotesDraft(res.room.shared_notes || '');
      setInviteModalRoom(null);
      setInviteInput('');
    } catch (err: any) {
      if (err.status === 403) {
        const target = rooms.find((r) => r.id === roomId) || { id: roomId, name: 'Private Room' };
        setInviteModalRoom(target);
      } else {
        showToast(err.message, 'error');
      }
    }
  };

  const createRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ room: any }>('/rooms', {
        method: 'POST',
        body: JSON.stringify({ name: roomName, subject: roomSubject, visibility: roomVisibility })
      });
      setCreateOpen(false);
      setRoomName('');
      setActiveRoom(res.room);
      setNotesDraft(res.room.shared_notes || '');
      showToast('Study room created!', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const leaveRoom = async () => {
    if (!activeRoom) return;
    try {
      await apiFetch(`/rooms/${activeRoom.id}/leave`, { method: 'POST' });
    } catch {}
    setActiveRoom(null);
    loadRooms();
  };

  const closeRoom = async () => {
    if (!activeRoom) return;
    try {
      await apiFetch(`/rooms/${activeRoom.id}`, { method: 'DELETE' });
      setActiveRoom(null);
      loadRooms();
      showToast('Study room closed', 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim() || !activeRoom) return;
    try {
      await apiFetch(`/rooms/${activeRoom.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: chatText.trim() })
      });
      setChatText('');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const saveSharedNotes = async () => {
    if (!activeRoom) return;
    try {
      await apiFetch(`/rooms/${activeRoom.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ shared_notes: notesDraft })
      });
      showToast('Shared notes synced', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const reportRoom = async (roomId: string) => {
    try {
      await apiFetch('/reports', {
        method: 'POST',
        body: JSON.stringify({ target_type: 'study_room', target_id: roomId, reason: 'User moderation flag' })
      });
      showToast('Report submitted to moderators', 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <AppShell
      title="Study rooms"
      subtitle={activeRoom ? `${activeRoom.name} · Live session` : `${rooms.length} active · Real-time rooms`}
    >
      {activeRoom ? (
        <div className="flex flex-col gap-lg">
          <div className="rounded-hero glass-elevated p-xl flex flex-col gap-md">
            <div className="flex items-start justify-between gap-md">
              <div>
                <span className="inline-flex items-center gap-xs px-sm py-xs rounded-pill bg-success/15 border border-success/40 font-label text-label-sm text-success">
                  <span className="w-2 h-2 rounded-pill bg-success animate-pulse" />
                  <span>Connected · {activeRoom.participants?.length || 1} studying</span>
                </span>
                <h2 className="font-headline text-headline-md text-primary-text mt-sm">{activeRoom.name}</h2>
                <p className="font-label text-label-md text-secondary-text">
                  {activeRoom.subject} · Code: {activeRoom.code}
                </p>
              </div>
              <div className="flex gap-xs">
                {activeRoom.owner_id === user?.id && (
                  <button
                    type="button"
                    onClick={closeRoom}
                    className="min-h-[40px] px-md rounded-control bg-error/15 border border-error/40 text-error font-label text-label-md"
                  >
                    Close room
                  </button>
                )}
                <button
                  type="button"
                  onClick={leaveRoom}
                  className="min-h-[40px] px-md rounded-control glass-quiet text-primary-text font-label text-label-md"
                >
                  Leave
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-sm pt-xs border-t border-white/[0.10]">
              <button
                type="button"
                onClick={() => {
                  const inviteVal = activeRoom.invite_token || activeRoom.code;
                  navigator.clipboard?.writeText(inviteVal);
                  showToast(`Invite code copied: ${inviteVal}`, 'success');
                }}
                className="min-h-[38px] px-md rounded-control glass-quiet text-cyan font-label text-label-md inline-flex items-center gap-xs"
              >
                <span className="material-symbols-outlined text-[16px]">link</span>
                <span>Copy invite token</span>
              </button>
              <button
                type="button"
                onClick={() => reportRoom(activeRoom.id)}
                className="min-h-[38px] px-md rounded-control glass-quiet text-secondary-text hover:text-primary-text font-label text-label-md inline-flex items-center gap-xs"
              >
                <span className="material-symbols-outlined text-[16px]">flag</span>
                <span>Report</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-xs">
              {(activeRoom.participants || []).map((p: any) => (
                <span key={p.user_id} className="px-md py-xs rounded-pill glass-quiet font-label text-label-sm text-primary-text">
                  {p.name} {p.role === 'owner' ? '(Host)' : ''}
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-lg">
            {/* Room Chat */}
            <div className="rounded-hero glass-primary p-lg flex flex-col gap-md">
              <h3 className="font-title text-title-md text-primary-text">Room chat</h3>
              <div className="h-[240px] overflow-y-auto flex flex-col gap-xs pr-xs">
                {(activeRoom.messages || []).length === 0 ? (
                  <p className="text-body-md text-secondary-text">Say hello to your study group.</p>
                ) : (
                  (activeRoom.messages || []).map((m: any) => (
                    <div key={m.id} className="rounded-control glass-quiet px-md py-xs">
                      <span className="font-label text-label-sm text-cyan">{m.user_name}: </span>
                      <span className="font-body text-body-md text-primary-text">{m.content}</span>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={sendMessage} className="flex gap-sm">
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Share a quick study note..."
                  className="flex-1 min-h-[40px] rounded-control bg-white/[0.05] border border-white/[0.12] px-md text-body-md text-primary-text focus:outline-none focus:border-cyan"
                />
                <button type="submit" className="min-h-[40px] px-md rounded-control bg-electric-blue text-white font-label text-label-md">
                  Send
                </button>
              </form>
            </div>

            {/* Shared Notes */}
            <div className="rounded-hero glass-primary p-lg flex flex-col gap-md">
              <div className="flex items-center justify-between">
                <h3 className="font-title text-title-md text-primary-text">Shared notes</h3>
                <button type="button" onClick={saveSharedNotes} className="font-label text-label-md text-cyan hover:underline">
                  Sync notes
                </button>
              </div>
              <textarea
                rows={9}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Write formulas, outline goals, or problem steps..."
                className="w-full rounded-control bg-white/[0.05] border border-white/[0.12] p-md text-body-md text-primary-text focus:outline-none focus:border-cyan"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-xl">
          {/* Create Room Hero */}
          <article className="rounded-hero glass-elevated p-xl flex flex-col gap-md">
            <div className="flex items-start justify-between gap-md">
              <div>
                <h2 className="font-headline text-headline-md-mobile text-primary-text">Study with peers</h2>
                <p className="font-body text-body-md text-secondary-text mt-xs">
                  Start a quiet Pomodoro or open a subject table with shared notes.
                </p>
              </div>
              <span className="w-11 h-11 rounded-control bg-aurora-purple/20 border border-aurora-purple/40 text-aurora-purple flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">group_add</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="min-h-[44px] rounded-control bg-electric-blue text-white shadow-[0_8px_24px_rgba(40,107,255,0.28)] font-label text-label-lg"
            >
              + Create study room
            </button>
          </article>

          {/* Subject Chips */}
          <div className="flex items-center gap-sm overflow-x-auto no-scrollbar pb-xs">
            {['all', 'STEM', 'Chemistry', 'Computer Science'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSubjectFilter(s)}
                className={`min-h-[36px] px-lg rounded-pill font-label text-label-md whitespace-nowrap shrink-0 ${
                  subjectFilter === s ? 'glass-active text-primary-text' : 'glass-quiet text-secondary-text hover:text-primary-text'
                }`}
              >
                {s === 'all' ? 'All rooms' : s}
              </button>
            ))}
          </div>

          {/* Room Cards */}
          <section className="flex flex-col gap-md">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md-mobile text-primary-text">Active rooms</h2>
              <span className="font-label text-label-md text-secondary-text tabular-nums">{rooms.length} available</span>
            </div>

            {loading ? (
              <div className="h-[140px] rounded-hero glass-primary animate-pulse" />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
                {rooms.map((r, idx) => (
                  <article key={r.id} className="rounded-hero glass-primary p-lg flex flex-col gap-md">
                    <div className="flex items-center gap-xs flex-wrap">
                      <span className="px-sm py-[2px] rounded-pill glass-quiet font-label text-label-sm text-cyan">
                        {r.subject}
                      </span>
                      <span className="px-sm py-[2px] rounded-pill glass-quiet font-label text-label-sm text-secondary-text capitalize">
                        {r.visibility === 'invite' ? 'Invite only' : r.visibility === 'friends' ? 'Friends only' : 'Public'}
                      </span>
                    </div>
                    <div>
                      <h3 className="font-title text-title-md text-primary-text">{r.name}</h3>
                      <p className="font-body text-body-md text-secondary-text mt-xs tabular-nums">
                        {r.participant_count} / {r.max_participants} studying · Code {r.code}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => joinRoom(r.id)}
                      className={`min-h-[42px] rounded-control font-label text-label-lg ${
                        idx === 0 ? 'bg-electric-blue text-white' : 'glass-quiet text-primary-text hover:bg-white/[0.10]'
                      }`}
                    >
                      Join room
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Create Room Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-lg">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setCreateOpen(false)} />
          <form onSubmit={createRoom} className="relative z-10 w-full max-w-[400px] rounded-hero glass-elevated p-xl flex flex-col gap-md">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md-mobile text-primary-text">Create study room</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="w-9 h-9 rounded-pill glass-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <input
              type="text"
              required
              minLength={3}
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder="Room name (e.g. Calculus Exam Prep)"
              className="min-h-[44px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text"
            />
            <select
              value={roomSubject}
              onChange={(e) => setRoomSubject(e.target.value)}
              className="min-h-[44px] rounded-control bg-surface-elevated border border-white/[0.14] px-md text-primary-text"
            >
              <option value="STEM">STEM</option>
              <option value="Chemistry">Chemistry</option>
              <option value="Computer Science">Computer Science</option>
              <option value="Mathematics">Mathematics</option>
            </select>
            <select
              value={roomVisibility}
              onChange={(e) => setRoomVisibility(e.target.value)}
              className="min-h-[44px] rounded-control bg-surface-elevated border border-white/[0.14] px-md text-primary-text"
            >
              <option value="public">Public</option>
              <option value="friends">Friends only</option>
              <option value="invite">Invite only (token required)</option>
            </select>
            <button type="submit" className="min-h-[44px] rounded-control bg-electric-blue text-white font-label text-label-lg">
              Create &amp; enter room
            </button>
          </form>
        </div>
      )}

      {/* Private Invite Token Modal */}
      {inviteModalRoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-lg">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setInviteModalRoom(null)} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              joinRoom(inviteModalRoom.id, inviteInput);
            }}
            className="relative z-10 w-full max-w-[380px] rounded-hero glass-elevated p-xl flex flex-col gap-md"
          >
            <h2 className="font-headline text-headline-md-mobile text-primary-text">Invite token required</h2>
            <p className="font-body text-body-md text-secondary-text">
              Enter the invite token for {inviteModalRoom.name}.
            </p>
            <input
              type="text"
              required
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              placeholder="Paste invite token"
              className="min-h-[44px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text"
            />
            <div className="flex gap-sm">
              <button type="button" onClick={() => setInviteModalRoom(null)} className="flex-1 min-h-[42px] rounded-control glass-quiet text-secondary-text">
                Cancel
              </button>
              <button type="submit" className="flex-1 min-h-[42px] rounded-control bg-electric-blue text-white font-label text-label-lg">
                Join
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
