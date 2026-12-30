import React, { useEffect, useRef, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useToast } from '../context/ToastContext';
import { apiFetch, invalidateApiCache, peekApiCache, streamAiChat } from '../lib/api';

type AiTab = 'chat' | 'flashcards' | 'quiz' | 'notes' | 'kb';

interface AiStatusState {
  configured: boolean;
  operational?: boolean;
  state?: string;
  reason?: string;
  readyModels?: number;
  totalModels?: number;
  offline?: boolean;
  provider: string;
  model: string;
  models?: string[];
}

const SUGGESTIONS = [
  { label: 'Explain a topic', prompt: 'Explain R/S stereochemistry assignment simply' },
  { label: 'Summarize notes', prompt: 'Summarize key eigenvalue & diagonalization rules for exam review' },
  { label: 'Make flashcards', action: 'flashcards' as const },
  { label: 'Generate a practice quiz', action: 'quiz' as const }
];

function formatAvailability(status: AiStatusState): { ok: boolean; label: string; detail: string } {
  const state = status.state;
  if (state === 'ready' || status.operational) {
    const ready = status.readyModels ?? status.models?.length ?? 1;
    const total = status.totalModels ?? status.models?.length ?? 1;
    return {
      ok: true,
      label: `Ready (${ready}/${total} models)`,
      detail: 'Ask any question, explain a concept, or use your Knowledge Base context.'
    };
  }
  if (state === 'backend_unavailable' || status.offline) {
    return {
      ok: false,
      label: 'Backend offline',
      detail: status.reason || 'Connect to the Learn Imbe backend server (port 3001) to enable live AI responses.'
    };
  }
  if (state === 'auth_failed') {
    return {
      ok: false,
      label: 'Provider auth failed',
      detail: status.reason || 'LLM provider rejected server credentials. Check server API key.'
    };
  }
  if (state === 'provider_unavailable') {
    return {
      ok: false,
      label: 'Provider unreachable',
      detail: status.reason || 'LLM provider gateway is unreachable. Start the provider service and refresh.'
    };
  }
  if (state === 'models_unavailable') {
    return {
      ok: false,
      label: 'Models unavailable',
      detail: status.reason || 'All configured models are rate-limited or unavailable right now.'
    };
  }
  if (state === 'missing_config' || !status.configured) {
    return {
      ok: false,
      label: 'Provider not configured',
      detail: status.reason || 'Configure API_BASE_URL and API_KEY in server .env to enable live AI responses.'
    };
  }
  return {
    ok: true,
    label: `Connected (${status.models?.length || 1} models)`,
    detail: 'Ask any question, explain a concept, or use your Knowledge Base context.'
  };
}

export function AiAssistantPage() {
  const { showToast } = useToast();

  const [tab, setTab] = useState<AiTab>('chat');
  const [status, setStatus] = useState<AiStatusState>(
    () => peekApiCache<AiStatusState>('/ai/status', 60000) || { configured: false, state: 'missing_config', provider: 'none', model: '' }
  );
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [messages, setMessages] = useState<any[]>(
    () => peekApiCache<{ messages: any[] }>('/ai/messages?threadId=default', 60000)?.messages || []
  );
  const [prompt, setPrompt] = useState('');
  const [courseContext, setCourseContext] = useState('Organic Chemistry · Ch. 4');
  const [sending, setSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState('');

  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  // Flashcards state
  const [flashcards, setFlashcards] = useState<any[]>(
    () => peekApiCache<{ flashcards: any[] }>('/ai/flashcards', 60000)?.flashcards || []
  );
  const [fcSource, setFcSource] = useState('');
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});

  // Quiz state
  const [quizSource, setQuizSource] = useState('');
  const [quizDifficulty, setQuizDifficulty] = useState<'easy' | 'intermediate' | 'hard'>('intermediate');
  const [activeQuiz, setActiveQuiz] = useState<any>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});

  // Notes state
  const [notes, setNotes] = useState<any[]>(
    () => peekApiCache<{ notes: any[] }>('/ai/notes', 60000)?.notes || []
  );
  const [noteSource, setNoteSource] = useState('');

  // Knowledge Base (RAG) state
  const [kbDocs, setKbDocs] = useState<any[]>(
    () => peekApiCache<{ documents: any[] }>('/ai/kb/documents', 60000)?.documents || []
  );
  const [kbTitle, setKbTitle] = useState('');
  const [kbText, setKbText] = useState('');
  const [kbQuery, setKbQuery] = useState('');
  const [kbResults, setKbResults] = useState<any[]>([]);

  const loadData = async () => {
    try {
      const [st, hist] = await Promise.all([
        apiFetch<AiStatusState>('/ai/status'),
        apiFetch<{ messages: any[] }>('/ai/messages?threadId=default')
      ]);
      setStatus(st);
      setMessages(hist.messages || []);
    } catch (err: any) {
      setStatus({
        configured: false,
        operational: false,
        state: 'backend_unavailable',
        offline: true,
        reason: err?.message || 'Cannot reach Learn Imbe backend server.',
        provider: 'offline',
        model: ''
      });
      if (err?.message) setErrorBanner(err.message);
    }
    // Load secondary tabs in background without blocking chat
    Promise.all([
      apiFetch<{ flashcards: any[] }>('/ai/flashcards').then((r) => setFlashcards(r.flashcards || [])).catch(() => {}),
      apiFetch<{ notes: any[] }>('/ai/notes').then((r) => setNotes(r.notes || [])).catch(() => {}),
      apiFetch<{ documents: any[] }>('/ai/kb/documents').then((r) => setKbDocs(r.documents || [])).catch(() => {})
    ]);
  };

  const refreshStatus = async () => {
    setCheckingStatus(true);
    try {
      invalidateApiCache('/ai/status');
      const st = await apiFetch<AiStatusState>('/ai/status?refresh=1');
      setStatus(st);
      if (st.operational) setErrorBanner('');
    } catch (err: any) {
      setStatus({
        configured: false,
        operational: false,
        state: 'backend_unavailable',
        offline: true,
        reason: err?.message || 'Cannot reach Learn Imbe backend server.',
        provider: 'offline',
        model: ''
      });
    } finally {
      setCheckingStatus(false);
    }
  };

  useEffect(() => {
    loadData();
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const cancelActiveRequest = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    inFlightRef.current = false;
    setSending(false);
    showToast('Generation cancelled', 'info');
  };

  const sendPrompt = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || inFlightRef.current) return;
    inFlightRef.current = true;
    setErrorBanner('');
    setLastFailedPrompt('');
    setSending(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const tempUserId = `temp-u-${Date.now()}`;
    const tempAiId = `temp-a-${Date.now()}`;
    const optimisticUser = { id: tempUserId, role: 'user', content: clean, course_context: courseContext };
    const optimisticAi = { id: tempAiId, role: 'assistant', content: '', course_context: courseContext, streaming: true };

    setMessages((prev) => [...prev, optimisticUser]);
    setPrompt('');

    try {
      let streamOpened = false;
      const res = await streamAiChat({
        prompt: clean,
        threadId: 'default',
        courseContext,
        signal: controller.signal,
        onMeta: () => {
          streamOpened = true;
        },
        onToken: (delta) => {
          setMessages((prev) => {
            const exists = prev.some((m) => m.id === tempAiId);
            if (!exists) {
              return [...prev, { ...optimisticAi, content: delta }];
            }
            return prev.map((m) => (m.id === tempAiId ? { ...m, content: (m.content || '') + delta } : m));
          });
        }
      });

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempUserId && m.id !== tempAiId),
        res.userMessage,
        { ...res.assistantMessage, modelUsed: res.modelUsed }
      ]);
      void streamOpened;
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== tempUserId && m.id !== tempAiId));
      if (err?.isCancelled) {
        setPrompt(clean);
      } else {
        const msg = err?.message || 'AI provider unavailable';
        setLastFailedPrompt(clean);
        setErrorBanner(msg);
        showToast(msg, 'error');
        refreshStatus();
      }
    } finally {
      abortRef.current = null;
      inFlightRef.current = false;
      setSending(false);
    }
  };

  const newThread = async () => {
    try {
      await apiFetch('/ai/messages?threadId=default', { method: 'DELETE' });
      setMessages([]);
      setErrorBanner('');
      showToast('Started new study thread', 'info');
    } catch {}
  };

  const toggleSave = async (msgId: string) => {
    try {
      const res = await apiFetch<{ is_saved: boolean }>(`/ai/messages/${msgId}/save`, { method: 'PATCH' });
      setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, is_saved: res.is_saved ? 1 : 0 } : m)));
      showToast(res.is_saved ? 'Saved to study notes' : 'Removed from saved answers', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const generateFlashcards = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fcSource.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiFetch<{ flashcards: any[]; modelUsed: string }>('/ai/flashcards/generate', {
        method: 'POST',
        body: JSON.stringify({ sourceText: fcSource.trim(), count: 4, courseContext })
      });
      setFlashcards((prev) => [...(res.flashcards || []), ...prev]);
      setFcSource('');
      showToast(`Generated ${res.flashcards?.length || 0} flashcards (${res.modelUsed})`, 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  const generateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quizSource.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiFetch<{ quiz: any; modelUsed: string }>('/ai/quiz/generate', {
        method: 'POST',
        body: JSON.stringify({ sourceText: quizSource.trim(), difficulty: quizDifficulty, count: 3, courseContext })
      });
      setActiveQuiz(res.quiz);
      setQuizAnswers({});
      showToast(`Quiz ready (${res.modelUsed})`, 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  const generateNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteSource.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiFetch<{ note: any; modelUsed: string }>('/ai/notes/generate', {
        method: 'POST',
        body: JSON.stringify({ sourceText: noteSource.trim(), courseContext })
      });
      setNotes((prev) => [res.note, ...prev]);
      setNoteSource('');
      showToast(`Structured notes saved (${res.modelUsed})`, 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  const indexKbDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kbTitle.trim() || !kbText.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiFetch<any>('/ai/kb/documents', {
        method: 'POST',
        body: JSON.stringify({ title: kbTitle.trim(), rawText: kbText.trim(), courseContext })
      });
      setKbTitle('');
      setKbText('');
      showToast(`Indexed ${res.chunksIndexed} chunks (${res.embeddingMode})`, 'success');
      loadData();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  const searchKb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kbQuery.trim()) return;
    try {
      const res = await apiFetch<{ results: any[] }>('/ai/kb/search', {
        method: 'POST',
        body: JSON.stringify({ query: kbQuery.trim() })
      });
      setKbResults(res.results || []);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <AppShell
      title="AI assistant"
      subtitle={`${courseContext} context`}
      headerRight={
        <button
          type="button"
          onClick={newThread}
          aria-label="Start new conversation"
          className="inline-flex items-center justify-center w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-pill glass-primary text-primary-text hover:bg-white/[0.12]"
        >
          <span className="material-symbols-outlined text-[19px]">edit_square</span>
        </button>
      }
    >
      {/* Disclaimer + Multi-Model Gateway Status */}
      {(() => {
        const avail = formatAvailability(status);
        return (
          <div className="rounded-card glass-quiet px-lg py-md flex items-center justify-between gap-md flex-wrap">
            <div className="flex items-center gap-sm">
              <span className="material-symbols-outlined text-[18px] text-aurora-purple shrink-0">auto_awesome</span>
              <p className="font-label text-label-md text-secondary-text">
                AI study aid—verify key formulas and facts against your course materials.
              </p>
            </div>
            <div className="flex items-center gap-xs">
              <span className={`px-sm py-[2px] rounded-pill font-label text-label-sm border ${
                avail.ok
                  ? 'bg-success/15 border-success/40 text-success'
                  : 'bg-warning/15 border-warning/40 text-warning'
              }`}>
                {avail.label}
              </span>
              <button
                type="button"
                onClick={refreshStatus}
                disabled={checkingStatus}
                aria-label="Refresh AI status"
                className="w-7 h-7 rounded-pill glass-primary flex items-center justify-center text-secondary-text hover:text-primary-text disabled:opacity-50"
              >
                <span className={`material-symbols-outlined text-[15px] ${checkingStatus ? 'animate-spin' : ''}`}>refresh</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Mode Switcher */}
      <div className="flex items-center gap-sm overflow-x-auto no-scrollbar pb-xs">
        {([
          { id: 'chat', label: 'Chat & Explain' },
          { id: 'flashcards', label: 'Flashcards' },
          { id: 'quiz', label: 'Quiz Generator' },
          { id: 'notes', label: 'AI Notes' },
          { id: 'kb', label: 'Knowledge Base' }
        ] as { id: AiTab; label: string }[]).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[36px] px-lg rounded-pill font-label text-label-md whitespace-nowrap shrink-0 ${
              tab === t.id ? 'glass-active text-primary-text' : 'glass-quiet text-secondary-text hover:text-primary-text'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'chat' && (
        <>
          <div className="flex items-center gap-sm overflow-x-auto no-scrollbar pb-xs">
            {SUGGESTIONS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => (s.action ? setTab(s.action) : sendPrompt(s.prompt!))}
                className="min-h-[36px] px-lg rounded-pill glass-primary text-primary-text hover:bg-white/[0.12] font-label text-label-md whitespace-nowrap shrink-0"
              >
                {s.label}
              </button>
            ))}
          </div>

          {errorBanner && (
            <div role="alert" className="rounded-card bg-warning/15 border border-warning/40 p-md text-body-md text-primary-text flex items-center justify-between gap-md flex-wrap">
              <span>{errorBanner}</span>
              {lastFailedPrompt && !sending && (
                <button
                  type="button"
                  onClick={() => sendPrompt(lastFailedPrompt)}
                  className="px-md py-xs rounded-control bg-electric-blue text-white font-label text-label-md shrink-0"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          <section className="flex flex-col gap-lg pb-xl">
            {messages.length === 0 ? (
              <div className="rounded-hero glass-primary p-2xl flex flex-col items-center text-center gap-md">
                <span className="inline-flex items-center justify-center w-12 h-12 rounded-pill bg-aurora-purple/20 border border-aurora-purple/40 text-aurora-purple">
                  <span className="material-symbols-outlined text-[24px]">auto_awesome</span>
                </span>
                <div>
                  <h2 className="font-title text-title-md text-primary-text">Start a new study thread</h2>
                  <p className="font-body text-body-md text-secondary-text mt-xs">
                    {formatAvailability(status).detail}
                  </p>
                </div>
              </div>
            ) : (
              messages.map((m) =>
                m.role === 'user' ? (
                  <div key={m.id} className="self-end max-w-[85%] rounded-card glass-active px-lg py-md">
                    <p className="font-body text-body-md text-primary-text">{m.content}</p>
                  </div>
                ) : (
                  <article key={m.id} className="rounded-hero glass-elevated p-xl flex flex-col gap-md">
                    <div className="flex items-center justify-between gap-md flex-wrap">
                      <span className="inline-flex items-center gap-xs px-sm py-xs rounded-pill bg-aurora-purple/20 border border-aurora-purple/40 font-label text-label-sm">
                        <span className="material-symbols-outlined text-[14px] text-aurora-purple">auto_awesome</span>
                        <span>{m.streaming ? 'Streaming...' : `Answer${m.modelUsed ? ` · ${m.modelUsed}` : ''}`}</span>
                      </span>
                      <span className="px-sm py-xs rounded-pill glass-quiet font-label text-label-sm text-secondary-text">
                        {m.course_context || courseContext}
                      </span>
                    </div>
                    <div className="font-body text-body-md text-secondary-text whitespace-pre-wrap leading-relaxed">
                      {m.content}
                    </div>
                    {!m.streaming && (
                      <footer className="flex items-center justify-between gap-sm pt-xs border-t border-white/[0.10]">
                        <div className="flex items-center gap-sm">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(m.content);
                              showToast('Answer copied', 'success');
                            }}
                            className="inline-flex items-center gap-xs min-h-[36px] px-md rounded-control glass-quiet text-primary-text font-label text-label-md"
                          >
                            <span className="material-symbols-outlined text-[16px]">content_copy</span>
                            <span>Copy</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSave(m.id)}
                            className={`inline-flex items-center gap-xs min-h-[36px] px-md rounded-control font-label text-label-md ${
                              m.is_saved ? 'glass-active text-cyan' : 'glass-quiet text-primary-text'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[16px]">bookmark_add</span>
                            <span>{m.is_saved ? 'Saved' : 'Save'}</span>
                          </button>
                        </div>
                      </footer>
                    )}
                  </article>
                )
              )
            )}

            {sending && (
              <div className="self-start rounded-card glass-primary px-lg py-md flex items-center gap-sm">
                <span className="material-symbols-outlined text-[18px] text-aurora-purple animate-spin">hourglass_top</span>
                <span className="font-body text-body-md text-secondary-text">Drafting study response...</span>
              </div>
            )}
          </section>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt(prompt);
            }}
            className="rounded-hero glass-elevated p-sm flex items-center gap-sm sticky bottom-20 lg:bottom-6"
          >
            <input
              type="text"
              value={courseContext}
              onChange={(e) => setCourseContext(e.target.value)}
              aria-label="Course context"
              className="hidden sm:block w-[210px] min-h-[40px] rounded-control bg-white/[0.05] border border-white/[0.10] px-sm text-label-md text-secondary-text"
            />
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask a question or paste notes..."
              className="flex-1 min-h-[42px] bg-transparent px-md text-body-md text-primary-text placeholder:text-secondary-text focus:outline-none"
            />
            {sending ? (
              <button
                type="button"
                onClick={cancelActiveRequest}
                aria-label="Cancel AI response"
                className="w-[42px] h-[42px] rounded-control bg-error/20 border border-error/50 text-error flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-[20px]">stop_circle</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!prompt.trim()}
                aria-label="Send prompt"
                className="w-[42px] h-[42px] rounded-control bg-electric-blue text-white flex items-center justify-center disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[20px]">send</span>
              </button>
            )}
          </form>
        </>
      )}

      {tab === 'flashcards' && (
        <div className="flex flex-col gap-lg">
          <form onSubmit={generateFlashcards} className="rounded-hero glass-elevated p-lg flex flex-col gap-md">
            <h2 className="font-title text-title-md text-primary-text">Generate AI Flashcards</h2>
            <textarea
              rows={3}
              required
              value={fcSource}
              onChange={(e) => setFcSource(e.target.value)}
              placeholder="Enter a topic or paste study notes (e.g. Cahn-Ingold-Prelog R/S rules)..."
              className="rounded-control bg-white/[0.06] border border-white/[0.14] p-md text-primary-text"
            />
            <button type="submit" disabled={sending} className="min-h-[42px] rounded-control bg-electric-blue text-white font-label text-label-lg disabled:opacity-50">
              {sending ? 'Generating...' : 'Generate 4 flashcards'}
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
            {flashcards.map((fc) => {
              const flipped = Boolean(flippedIds[fc.id]);
              return (
                <article key={fc.id} className="rounded-hero glass-primary p-lg flex flex-col gap-md justify-between">
                  <button
                    type="button"
                    onClick={() => setFlippedIds((p) => ({ ...p, [fc.id]: !flipped }))}
                    className="text-left flex flex-col gap-xs"
                  >
                    <span className="font-label text-label-sm text-cyan">
                      {flipped ? 'Answer' : 'Question · Tap to flip'}
                    </span>
                    <p className="font-title text-title-md text-primary-text">
                      {flipped ? fc.answer : fc.question}
                    </p>
                    {!flipped && fc.hint && (
                      <p className="font-body text-label-md text-secondary-text">Hint: {fc.hint}</p>
                    )}
                  </button>
                  <div className="flex justify-end pt-xs border-t border-white/[0.08]">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/ai/flashcards/${fc.id}`, { method: 'DELETE' });
                        setFlashcards((p) => p.filter((x) => x.id !== fc.id));
                      }}
                      className="font-label text-label-sm text-error"
                    >
                      Delete
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'quiz' && (
        <div className="flex flex-col gap-lg">
          <form onSubmit={generateQuiz} className="rounded-hero glass-elevated p-lg flex flex-col gap-md">
            <div className="flex items-center justify-between gap-sm">
              <h2 className="font-title text-title-md text-primary-text">AI Quiz Generator</h2>
              <select
                value={quizDifficulty}
                onChange={(e) => setQuizDifficulty(e.target.value as any)}
                className="min-h-[36px] rounded-pill bg-surface-elevated border border-white/[0.14] px-md text-label-md text-primary-text"
              >
                <option value="easy">Easy</option>
                <option value="intermediate">Intermediate</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <textarea
              rows={3}
              required
              value={quizSource}
              onChange={(e) => setQuizSource(e.target.value)}
              placeholder="Enter topic or notes to test yourself on..."
              className="rounded-control bg-white/[0.06] border border-white/[0.14] p-md text-primary-text"
            />
            <button type="submit" disabled={sending} className="min-h-[42px] rounded-control bg-electric-blue text-white font-label text-label-lg disabled:opacity-50">
              {sending ? 'Generating MCQs...' : 'Generate 3-question quiz'}
            </button>
          </form>

          {activeQuiz && (
            <div className="flex flex-col gap-md">
              {(activeQuiz.questions || []).map((q: any, qi: number) => {
                const picked = quizAnswers[qi];
                const answered = picked !== undefined;
                return (
                  <article key={qi} className="rounded-hero glass-primary p-lg flex flex-col gap-md">
                    <h3 className="font-title text-title-md text-primary-text">{qi + 1}. {q.question}</h3>
                    <div className="flex flex-col gap-xs">
                      {q.options.map((opt: string, oi: number) => {
                        const isCorrect = oi === q.correctIndex;
                        const isPicked = picked === oi;
                        let cls = 'glass-quiet text-primary-text';
                        if (answered) {
                          if (isCorrect) cls = 'bg-success/20 border border-success/50 text-primary-text';
                          else if (isPicked) cls = 'bg-error/20 border border-error/50 text-primary-text';
                        }
                        return (
                          <button
                            key={oi}
                            type="button"
                            onClick={() => setQuizAnswers((p) => ({ ...p, [qi]: oi }))}
                            className={`min-h-[40px] px-md py-xs rounded-control text-left font-body text-body-md ${cls}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {answered && (
                      <p className="font-body text-body-md text-cyan">
                        {q.explanation}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'notes' && (
        <div className="flex flex-col gap-lg">
          <form onSubmit={generateNotes} className="rounded-hero glass-elevated p-lg flex flex-col gap-md">
            <h2 className="font-title text-title-md text-primary-text">AI Structured Notes</h2>
            <textarea
              rows={4}
              required
              value={noteSource}
              onChange={(e) => setNoteSource(e.target.value)}
              placeholder="Paste lecture transcript, textbook paragraph, or topic to summarize..."
              className="rounded-control bg-white/[0.06] border border-white/[0.14] p-md text-primary-text"
            />
            <button type="submit" disabled={sending} className="min-h-[42px] rounded-control bg-electric-blue text-white font-label text-label-lg disabled:opacity-50">
              {sending ? 'Summarizing...' : 'Generate & save structured notes'}
            </button>
          </form>

          {notes.map((n) => (
            <article key={n.id} className="rounded-hero glass-primary p-lg flex flex-col gap-sm">
              <div className="flex items-center justify-between gap-sm">
                <h3 className="font-title text-title-md text-primary-text">{n.title}</h3>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/ai/notes/${n.id}`, { method: 'DELETE' });
                    setNotes((p) => p.filter((x) => x.id !== n.id));
                  }}
                  className="font-label text-label-sm text-error"
                >
                  Delete
                </button>
              </div>
              <div className="font-body text-body-md text-secondary-text whitespace-pre-wrap">{n.content}</div>
            </article>
          ))}
        </div>
      )}

      {tab === 'kb' && (
        <div className="flex flex-col gap-lg">
          <form onSubmit={indexKbDoc} className="rounded-hero glass-elevated p-lg flex flex-col gap-md">
            <h2 className="font-title text-title-md text-primary-text">Index Study Material (RAG Knowledge Base)</h2>
            <input
              type="text"
              required
              value={kbTitle}
              onChange={(e) => setKbTitle(e.target.value)}
              placeholder="Document title (e.g. Ch. 4 Lecture Notes)"
              className="min-h-[42px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text"
            />
            <textarea
              rows={4}
              required
              value={kbText}
              onChange={(e) => setKbText(e.target.value)}
              placeholder="Paste study material (20+ chars) to chunk, embed, and use in AI Chat..."
              className="rounded-control bg-white/[0.06] border border-white/[0.14] p-md text-primary-text"
            />
            <button type="submit" disabled={sending} className="min-h-[42px] rounded-control bg-electric-blue text-white font-label text-label-lg disabled:opacity-50">
              {sending ? 'Indexing...' : 'Index into Knowledge Base'}
            </button>
          </form>

          <form onSubmit={searchKb} className="flex gap-sm">
            <input
              type="text"
              value={kbQuery}
              onChange={(e) => setKbQuery(e.target.value)}
              placeholder="Semantic search your indexed notes..."
              className="flex-1 min-h-[42px] rounded-pill bg-white/[0.07] border border-white/[0.14] px-lg text-primary-text"
            />
            <button type="submit" className="min-h-[42px] px-lg rounded-pill bg-electric-blue text-white font-label text-label-md">
              Search
            </button>
          </form>

          {kbResults.length > 0 && (
            <div className="flex flex-col gap-sm">
              {kbResults.map((r) => (
                <div key={r.chunkId} className="rounded-card glass-active p-md">
                  <div className="font-label text-label-sm text-cyan">{r.docTitle} · score {r.score} ({r.mode})</div>
                  <p className="font-body text-body-md text-primary-text mt-xs">{r.content}</p>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-xs">
            <h3 className="font-title text-title-md text-primary-text">Indexed documents ({kbDocs.length})</h3>
            {kbDocs.map((d) => (
              <div key={d.id} className="rounded-card glass-quiet px-md py-sm flex items-center justify-between">
                <div>
                  <div className="font-body text-body-md text-primary-text">{d.title}</div>
                  <div className="font-label text-label-sm text-secondary-text">{d.chunk_count} chunks</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/ai/kb/documents/${d.id}`, { method: 'DELETE' });
                    loadData();
                  }}
                  className="font-label text-label-sm text-error"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </AppShell>
  );
}
