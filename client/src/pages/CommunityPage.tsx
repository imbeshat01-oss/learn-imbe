import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch } from '../lib/api';

export function CommunityPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [posts, setPosts] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('Study Tips');
  const [openCommentsFor, setOpenCommentsFor] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, any[]>>({});
  const [commentDraft, setCommentDraft] = useState('');

  const loadPosts = async () => {
    try {
      const res = await apiFetch<{ posts: any[] }>('/community/posts');
      setPosts(res.posts || []);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadPosts();
  }, []);

  const createPost = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ post: any }>('/community/posts', {
        method: 'POST',
        body: JSON.stringify({ title, body, category })
      });
      setPosts((prev) => [res.post, ...prev]);
      setTitle('');
      setBody('');
      showToast('Post published', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const toggleReact = async (postId: string) => {
    try {
      await apiFetch(`/community/posts/${postId}/react`, { method: 'POST' });
      loadPosts();
    } catch {}
  };

  const toggleSave = async (postId: string) => {
    try {
      await apiFetch(`/community/posts/${postId}/save`, { method: 'POST' });
      loadPosts();
    } catch {}
  };

  const loadComments = async (postId: string) => {
    if (openCommentsFor === postId) {
      setOpenCommentsFor(null);
      return;
    }
    setOpenCommentsFor(postId);
    try {
      const res = await apiFetch<{ comments: any[] }>(`/community/posts/${postId}/comments`);
      setComments((prev) => ({ ...prev, [postId]: res.comments || [] }));
    } catch {}
  };

  const addComment = async (postId: string) => {
    if (!commentDraft.trim()) return;
    try {
      const res = await apiFetch<{ comment: any }>(`/community/posts/${postId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentDraft.trim() })
      });
      setComments((prev) => ({ ...prev, [postId]: [...(prev[postId] || []), res.comment] }));
      setCommentDraft('');
      loadPosts();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const reportPost = async (postId: string) => {
    try {
      await apiFetch('/reports', {
        method: 'POST',
        body: JSON.stringify({ target_type: 'community_post', target_id: postId, reason: 'Flagged by student' })
      });
      showToast('Post reported for moderation review', 'info');
    } catch {}
  };

  return (
    <AppShell title="Community" subtitle="Peer notes, exam strategies, and study Q&A">
      <form onSubmit={createPost} className="rounded-hero glass-elevated p-lg flex flex-col gap-md">
        <div className="flex items-center justify-between gap-sm">
          <h2 className="font-title text-title-md text-primary-text">Share with peers</h2>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="min-h-[36px] rounded-pill bg-surface-elevated border border-white/[0.14] px-md text-label-md text-primary-text"
          >
            <option value="Study Tips">Study Tips</option>
            <option value="STEM Q&A">STEM Q&amp;A</option>
            <option value="Exam Prep">Exam Prep</option>
          </select>
        </div>
        <input
          type="text"
          required
          minLength={3}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Post title"
          className="min-h-[42px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text"
        />
        <textarea
          rows={3}
          required
          minLength={5}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Share a mnemonic, study method, or question..."
          className="rounded-control bg-white/[0.06] border border-white/[0.14] p-md text-primary-text"
        />
        <button type="submit" className="min-h-[42px] rounded-control bg-electric-blue text-white font-label text-label-lg">
          Publish post
        </button>
      </form>

      <div className="flex flex-col gap-md">
        {posts.map((p) => (
          <article key={p.id} className="rounded-hero glass-primary p-lg flex flex-col gap-md">
            <div className="flex items-center justify-between gap-sm">
              <div>
                <div className="font-title text-label-lg text-primary-text">{p.author_name}</div>
                <div className="font-label text-label-sm text-secondary-text">{p.author_major} · {p.category}</div>
              </div>
              {p.user_id === user?.id ? (
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/community/posts/${p.id}`, { method: 'DELETE' });
                    loadPosts();
                  }}
                  className="text-label-sm text-error"
                >
                  Delete
                </button>
              ) : (
                <button type="button" onClick={() => reportPost(p.id)} className="text-label-sm text-secondary-text hover:text-primary-text">
                  Report
                </button>
              )}
            </div>
            <div>
              <h3 className="font-headline text-title-md text-primary-text">{p.title}</h3>
              <p className="font-body text-body-md text-secondary-text mt-xs">{p.body}</p>
            </div>
            <div className="flex items-center gap-sm pt-xs border-t border-white/[0.10]">
              <button
                type="button"
                onClick={() => toggleReact(p.id)}
                className={`min-h-[36px] px-md rounded-pill font-label text-label-md inline-flex items-center gap-xs ${
                  p.user_reacted ? 'glass-active text-cyan' : 'glass-quiet text-secondary-text'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">thumb_up</span>
                <span>{p.reaction_count}</span>
              </button>
              <button
                type="button"
                onClick={() => loadComments(p.id)}
                className="min-h-[36px] px-md rounded-pill glass-quiet text-secondary-text font-label text-label-md inline-flex items-center gap-xs"
              >
                <span className="material-symbols-outlined text-[16px]">chat_bubble_outline</span>
                <span>{p.comment_count}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleSave(p.id)}
                className={`min-h-[36px] px-md rounded-pill font-label text-label-md inline-flex items-center gap-xs ${
                  p.is_saved ? 'glass-active text-cyan' : 'glass-quiet text-secondary-text'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">bookmark</span>
                <span>{p.is_saved ? 'Saved' : 'Save'}</span>
              </button>
            </div>

            {openCommentsFor === p.id && (
              <div className="pt-sm border-t border-white/[0.08] flex flex-col gap-sm">
                {(comments[p.id] || []).map((c) => (
                  <div key={c.id} className="rounded-control glass-quiet px-md py-xs">
                    <span className="font-label text-label-sm text-cyan">{c.author_name}: </span>
                    <span className="font-body text-body-md text-primary-text">{c.body}</span>
                  </div>
                ))}
                <div className="flex gap-sm">
                  <input
                    type="text"
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    placeholder="Write a reply..."
                    className="flex-1 min-h-[38px] rounded-control bg-white/[0.05] border border-white/[0.12] px-md text-body-md text-primary-text"
                  />
                  <button
                    type="button"
                    onClick={() => addComment(p.id)}
                    className="min-h-[38px] px-md rounded-control bg-electric-blue text-white font-label text-label-md"
                  >
                    Reply
                  </button>
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
    </AppShell>
  );
}
