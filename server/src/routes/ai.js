import { Router } from '../lib/miniExpress.js';
import crypto from 'node:crypto';
import { getDb } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  chatCompletion,
  checkProviderAvailability,
  extractJsonFromText,
  getAiConfig,
  getModelHealthReport,
  streamChatCompletion
} from '../services/aiService.js';
import { indexDocument, semanticSearch } from '../services/embeddingsService.js';

const router = new Router();

router.get('/status', requireAuth, async (req, res) => {
  const cfg = getAiConfig();
  const force = req.query.refresh === '1' || req.query.refresh === 'true';
  const availability = await checkProviderAvailability({ force });
  const health = getModelHealthReport();
  return res.json({
    configured: cfg.configured,
    operational: availability.operational,
    state: availability.state,
    reason: availability.reason,
    readyModels: availability.readyModels,
    totalModels: availability.totalModels,
    checkedAt: availability.checkedAt,
    provider: cfg.configured ? cfg.provider : 'none',
    model: cfg.models[0] || '',
    models: cfg.models,
    health
  });
});

router.get('/messages', requireAuth, (req, res) => {
  const threadId = String(req.query.threadId || 'default').trim();
  const db = getDb();
  const messages = db.prepare(`
    SELECT * FROM ai_messages WHERE user_id = ? AND thread_id = ? ORDER BY created_at ASC
  `).all(req.user.id, threadId);
  return res.json({ messages });
});

router.delete('/messages', requireAuth, (req, res) => {
  const threadId = String(req.query.threadId || 'default').trim();
  const db = getDb();
  db.prepare('DELETE FROM ai_messages WHERE user_id = ? AND thread_id = ?').run(req.user.id, threadId);
  return res.json({ ok: true });
});

async function prepareChatExecution(req) {
  const bodyMessages = Array.isArray(req.body?.messages) ? req.body.messages : null;
  const lastUserMsg = bodyMessages
    ? [...bodyMessages].reverse().find((m) => m?.role === 'user')?.content
    : '';
  const prompt = String(req.body?.prompt ?? req.body?.message ?? lastUserMsg ?? '').trim();
  const threadId = String(req.body?.threadId || 'default').trim();
  const courseContext = String(req.body?.courseContext || 'General Study').trim();
  const preferredModel = req.body?.model ? String(req.body.model).trim() : undefined;

  if (!prompt || prompt.length > 4000) {
    return { errorStatus: 400, errorBody: { error: 'Prompt must be 1–4000 characters.' } };
  }

  const cfg = getAiConfig();
  if (!cfg.configured) {
    return {
      errorStatus: 503,
      errorBody: {
        configured: false,
        state: 'missing_config',
        error: 'AI provider credentials are not configured on the server.'
      }
    };
  }

  const requestId = crypto.randomUUID().slice(0, 8);
  const startedAt = Date.now();
  const db = getDb();
  const userMsgId = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO ai_messages (id, user_id, thread_id, role, title, content, course_context, is_saved, created_at)
    VALUES (?, ?, ?, 'user', '', ?, ?, 0, ?)
  `).run(userMsgId, req.user.id, threadId, prompt, courseContext, now);

  const ragStart = Date.now();
  const kbHits = await semanticSearch(req.user.id, prompt, 2).catch(() => []);
  const ragMs = Date.now() - ragStart;
  const ragContext = kbHits.length > 0
    ? `\n\nRelevant student knowledge-base excerpts:\n${kbHits.map((h, i) => `[${i + 1}. ${h.docTitle}] ${h.content}`).join('\n')}`
    : '';

  const history = db.prepare(`
    SELECT role, content FROM ai_messages WHERE user_id = ? AND thread_id = ? ORDER BY created_at DESC LIMIT 10
  `).all(req.user.id, threadId).reverse();

  const systemInstruction = `You are the Learn Imbe AI Study Assistant. Context: ${courseContext}. Give accurate, clear, well-structured educational explanations, summaries, flashcards, or practice questions. Remind students to verify key formulas against their course materials when appropriate.${ragContext}`;

  return {
    requestId,
    startedAt,
    ragMs,
    prompt,
    threadId,
    courseContext,
    preferredModel,
    db,
    userMsgId,
    kbHits,
    llmMessages: [
      { role: 'system', content: systemInstruction },
      ...history.map((m) => ({ role: m.role, content: m.content }))
    ]
  };
}

async function handleChat(req, res) {
  const prep = await prepareChatExecution(req);
  if (prep.errorStatus) {
    return res.status(prep.errorStatus).json(prep.errorBody);
  }

  const reqAbort = new AbortController();
  const onReqClose = () => {
    if (!res.writableEnded) reqAbort.abort();
  };
  req.on('close', onReqClose);

  try {
    const result = await chatCompletion({
      messages: prep.llmMessages,
      preferredModel: prep.preferredModel,
      requestId: prep.requestId,
      signal: reqAbort.signal
    });
    req.off('close', onReqClose);

    const aiMsgId = crypto.randomUUID();
    const aiTime = new Date().toISOString();
    const title = prep.prompt.length > 52 ? `${prep.prompt.slice(0, 49)}...` : prep.prompt;
    prep.db.prepare(`
      INSERT INTO ai_messages (id, user_id, thread_id, role, title, content, course_context, is_saved, created_at)
      VALUES (?, ?, ?, 'assistant', ?, ?, ?, 0, ?)
    `).run(aiMsgId, req.user.id, prep.threadId, title, result.content, prep.courseContext, aiTime);

    if (process.env.NODE_ENV !== 'test') {
      console.log(`[AI] chat_done req=${prep.requestId} ragMs=${prep.ragMs} totalMs=${Date.now() - prep.startedAt} model=${result.modelUsed}`);
    }

    return res.status(201).json({
      requestId: prep.requestId,
      modelUsed: result.modelUsed,
      fallbackTrace: result.fallbackTrace,
      ragSources: prep.kbHits.map((h) => ({ docTitle: h.docTitle, score: h.score })),
      userMessage: prep.db.prepare('SELECT * FROM ai_messages WHERE id = ?').get(prep.userMsgId),
      assistantMessage: prep.db.prepare('SELECT * FROM ai_messages WHERE id = ?').get(aiMsgId)
    });
  } catch (err) {
    req.off('close', onReqClose);
    if (process.env.NODE_ENV !== 'test') {
      console.log(`[AI] chat_fail req=${prep.requestId} status=${err?.status || 502} totalMs=${Date.now() - prep.startedAt} err=${String(err?.message || '').slice(0, 120)}`);
    }
    if (!res.writableEnded) {
      return res.status(err?.status || 502).json({
        requestId: prep.requestId,
        error: err?.message || 'AI request failed.'
      });
    }
  }
}

async function handleChatStream(req, res) {
  const prep = await prepareChatExecution(req);
  if (prep.errorStatus) {
    return res.status(prep.errorStatus).json(prep.errorBody);
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive'
  });

  const sendEvent = (event, data) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('meta', {
    requestId: prep.requestId,
    userMessage: prep.db.prepare('SELECT * FROM ai_messages WHERE id = ?').get(prep.userMsgId)
  });

  const reqAbort = new AbortController();
  const onReqClose = () => {
    if (!res.writableEnded) reqAbort.abort();
  };
  req.on('close', onReqClose);

  try {
    const result = await streamChatCompletion({
      messages: prep.llmMessages,
      preferredModel: prep.preferredModel,
      requestId: prep.requestId,
      signal: reqAbort.signal,
      onToken: (delta) => sendEvent('token', { delta })
    });
    req.off('close', onReqClose);

    if (reqAbort.signal.aborted || res.writableEnded) return;

    const aiMsgId = crypto.randomUUID();
    const aiTime = new Date().toISOString();
    const title = prep.prompt.length > 52 ? `${prep.prompt.slice(0, 49)}...` : prep.prompt;
    prep.db.prepare(`
      INSERT INTO ai_messages (id, user_id, thread_id, role, title, content, course_context, is_saved, created_at)
      VALUES (?, ?, ?, 'assistant', ?, ?, ?, 0, ?)
    `).run(aiMsgId, req.user.id, prep.threadId, title, result.content, prep.courseContext, aiTime);

    sendEvent('done', {
      requestId: prep.requestId,
      modelUsed: result.modelUsed,
      fallbackTrace: result.fallbackTrace,
      ragSources: prep.kbHits.map((h) => ({ docTitle: h.docTitle, score: h.score })),
      userMessage: prep.db.prepare('SELECT * FROM ai_messages WHERE id = ?').get(prep.userMsgId),
      assistantMessage: prep.db.prepare('SELECT * FROM ai_messages WHERE id = ?').get(aiMsgId)
    });
    res.end();
  } catch (err) {
    req.off('close', onReqClose);
    if (!res.writableEnded) {
      sendEvent('error', {
        requestId: prep.requestId,
        status: err?.status || 502,
        error: err?.message || 'AI streaming failed.'
      });
      res.end();
    }
  }
}

router.post('/chat', requireAuth, handleChat);
router.post('/chat/stream', requireAuth, handleChatStream);

router.patch('/messages/:id/save', requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM ai_messages WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'Message not found.' });
  const nextSaved = row.is_saved ? 0 : 1;
  db.prepare('UPDATE ai_messages SET is_saved = ? WHERE id = ?').run(nextSaved, row.id);
  return res.json({ is_saved: Boolean(nextSaved) });
});

// Explain difficult topics with level & examples
router.post('/explain', requireAuth, async (req, res) => {
  const topic = String(req.body?.topic || '').trim();
  const level = String(req.body?.level || 'intermediate').trim();
  const courseContext = String(req.body?.courseContext || 'General Study').trim();
  if (topic.length < 2 || topic.length > 2000) {
    return res.status(400).json({ error: 'Topic must be 2–2000 characters.' });
  }
  try {
    const result = await chatCompletion({
      messages: [
        { role: 'system', content: `You are Learn Imbe Tutor. Explain topics clearly for a "${level}" student studying ${courseContext}. Include intuition, step-by-step breakdown, and 1 concrete worked example.` },
        { role: 'user', content: `Explain this topic clearly at ${level} level with an example: ${topic}` }
      ]
    });
    return res.json({ explanation: result.content, modelUsed: result.modelUsed, fallbackTrace: result.fallbackTrace });
  } catch (err) {
    return res.status(err?.status || 502).json({ error: err?.message || 'Failed to explain topic.' });
  }
});

// Flashcards CRUD + AI Generator
router.get('/flashcards', requireAuth, (req, res) => {
  const db = getDb();
  const cards = db.prepare('SELECT * FROM ai_flashcards WHERE user_id = ? ORDER BY created_at DESC LIMIT 60').all(req.user.id);
  return res.json({ flashcards: cards });
});

async function handleGenerateFlashcards(req, res) {
  const sourceText = String(req.body?.sourceText ?? req.body?.topic ?? req.body?.content ?? '').trim();
  const count = Math.max(1, Math.min(8, Number(req.body?.count || 4)));
  const courseContext = String(req.body?.courseContext || 'General Study').trim();
  if (sourceText.length < 3 || sourceText.length > 4000) {
    return res.status(400).json({ error: 'Topic or study notes (3–4000 chars) required.' });
  }
  try {
    const result = await chatCompletion({
      messages: [
        { role: 'system', content: 'Return ONLY a valid JSON array of objects with keys "question", "answer", "hint". No markdown fences, no extra text.' },
        { role: 'user', content: `Generate ${count} concise study flashcards for (${courseContext}) based on:\n${sourceText}` }
      ],
      temperature: 0.3
    });
    const parsed = extractJsonFromText(result.content);
    const arr = Array.isArray(parsed) ? parsed : [];
    if (arr.length === 0) throw new Error('No flashcards returned by model.');

    const db = getDb();
    const now = new Date().toISOString();
    const ins = db.prepare(`
      INSERT INTO ai_flashcards (id, user_id, course_context, question, answer, hint, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const created = [];
    for (const item of arr.slice(0, count)) {
      const id = crypto.randomUUID();
      const q = String(item.question || '').trim();
      const a = String(item.answer || '').trim();
      const h = String(item.hint || '').trim();
      if (!q || !a) continue;
      ins.run(id, req.user.id, courseContext, q, a, h, now);
      created.push({ id, course_context: courseContext, question: q, answer: a, hint: h, created_at: now });
    }
    return res.status(201).json({ flashcards: created, modelUsed: result.modelUsed });
  } catch (err) {
    return res.status(err?.status || 502).json({ error: err?.message || 'Failed to generate flashcards.' });
  }
}

router.post('/flashcards/generate', requireAuth, handleGenerateFlashcards);

router.patch('/flashcards/:id', requireAuth, (req, res) => {
  const db = getDb();
  const card = db.prepare('SELECT * FROM ai_flashcards WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!card) return res.status(404).json({ error: 'Flashcard not found.' });
  const q = req.body?.question !== undefined ? String(req.body.question).trim() : card.question;
  const a = req.body?.answer !== undefined ? String(req.body.answer).trim() : card.answer;
  const h = req.body?.hint !== undefined ? String(req.body.hint).trim() : card.hint;
  db.prepare('UPDATE ai_flashcards SET question = ?, answer = ?, hint = ? WHERE id = ?').run(q, a, h, card.id);
  return res.json({ flashcard: db.prepare('SELECT * FROM ai_flashcards WHERE id = ?').get(card.id) });
});

router.delete('/flashcards/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM ai_flashcards WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  return res.json({ ok: true });
});

// Quiz Generator (MCQs with 4 options + explanation)
router.get('/quizzes', requireAuth, (req, res) => {
  const db = getDb();
  const quizzes = db.prepare('SELECT * FROM ai_quizzes WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').all(req.user.id);
  return res.json({ quizzes });
});

async function handleGenerateQuiz(req, res) {
  const sourceText = String(req.body?.sourceText ?? req.body?.topic ?? req.body?.content ?? '').trim();
  const difficulty = ['easy', 'intermediate', 'hard'].includes(req.body?.difficulty) ? req.body.difficulty : 'intermediate';
  const count = Math.max(1, Math.min(6, Number(req.body?.count || 3)));
  const courseContext = String(req.body?.courseContext || 'General Study').trim();
  if (sourceText.length < 3 || sourceText.length > 4000) {
    return res.status(400).json({ error: 'Topic or study content (3–4000 chars) required.' });
  }
  try {
    const result = await chatCompletion({
      messages: [
        { role: 'system', content: 'Return ONLY a valid JSON array of MCQ objects, each with keys: "question" (string), "options" (array of exactly 4 strings), "correctIndex" (integer 0-3), "explanation" (string). No markdown fences.' },
        { role: 'user', content: `Generate ${count} ${difficulty}-difficulty multiple-choice questions for (${courseContext}) about:\n${sourceText}` }
      ],
      temperature: 0.3
    });
    const parsed = extractJsonFromText(result.content);
    const questions = (Array.isArray(parsed) ? parsed : [])
      .slice(0, count)
      .filter((q) => q?.question && Array.isArray(q?.options) && q.options.length === 4);

    if (questions.length === 0) throw new Error('Model did not return valid 4-option MCQs.');

    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO ai_quizzes (id, user_id, course_context, difficulty, questions_json, score, created_at)
      VALUES (?, ?, ?, ?, ?, NULL, ?)
    `).run(id, req.user.id, courseContext, difficulty, JSON.stringify(questions), now);

    return res.status(201).json({
      quiz: { id, course_context: courseContext, difficulty, questions, created_at: now },
      modelUsed: result.modelUsed
    });
  } catch (err) {
    return res.status(err?.status || 502).json({ error: err?.message || 'Failed to generate quiz.' });
  }
}

router.post('/quiz/generate', requireAuth, handleGenerateQuiz);

// Structured AI Notes
router.get('/notes', requireAuth, (req, res) => {
  const db = getDb();
  const notes = db.prepare('SELECT * FROM ai_notes WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(req.user.id);
  return res.json({ notes });
});

async function handleGenerateNotes(req, res) {
  const sourceText = String(req.body?.sourceText ?? req.body?.content ?? req.body?.topic ?? '').trim();
  const courseContext = String(req.body?.courseContext || 'General Study').trim();
  if (sourceText.length < 5 || sourceText.length > 6000) {
    return res.status(400).json({ error: 'Content to summarize (5–6000 chars) is required.' });
  }
  try {
    const result = await chatCompletion({
      messages: [
        { role: 'system', content: 'Summarize educational content into clean, structured study notes with: Title, Overview, Key Concepts (bullets), and Formulas/Definitions.' },
        { role: 'user', content: `Course: ${courseContext}\n\nSummarize into structured study notes:\n${sourceText}` }
      ]
    });
    const firstLine = result.content.split('\n')[0].replace(/^#+\s*/, '').trim();
    const title = firstLine.slice(0, 80) || `${courseContext} Summary`;
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO ai_notes (id, user_id, course_context, title, content, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, req.user.id, courseContext, title, result.content, now);

    return res.status(201).json({
      note: db.prepare('SELECT * FROM ai_notes WHERE id = ?').get(id),
      modelUsed: result.modelUsed
    });
  } catch (err) {
    return res.status(err?.status || 502).json({ error: err?.message || 'Failed to generate notes.' });
  }
}

router.post('/notes/generate', requireAuth, handleGenerateNotes);

router.delete('/notes/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM ai_notes WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  return res.json({ ok: true });
});

// Knowledge Base & Embeddings (RAG)
router.get('/kb/documents', requireAuth, (req, res) => {
  const db = getDb();
  const docs = db.prepare(`
    SELECT d.id, d.title, d.course_context, d.created_at,
      (SELECT COUNT(*) FROM kb_chunks c WHERE c.doc_id = d.id) as chunk_count
    FROM kb_documents d
    WHERE d.user_id = ?
    ORDER BY d.created_at DESC
  `).all(req.user.id);
  return res.json({ documents: docs });
});

router.post('/kb/documents', requireAuth, async (req, res) => {
  const title = String(req.body?.title || '').trim();
  const rawText = String(req.body?.rawText || '').trim();
  const courseContext = String(req.body?.courseContext || 'General Study').trim();
  if (title.length < 2 || rawText.length < 20 || rawText.length > 25000) {
    return res.status(400).json({ error: 'Title (2+ chars) and document text (20–25000 chars) are required.' });
  }
  const indexed = await indexDocument(req.user.id, { title, courseContext, rawText });
  return res.status(201).json(indexed);
});

router.delete('/kb/documents/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM kb_documents WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  return res.json({ ok: true });
});

router.post('/kb/search', requireAuth, async (req, res) => {
  const query = String(req.body?.query || '').trim();
  if (!query) return res.status(400).json({ error: 'Search query is required.' });
  const results = await semanticSearch(req.user.id, query, 5);
  return res.json({ results });
});

export const aiTopLevelRouter = new Router();
aiTopLevelRouter.post('/chat', requireAuth, handleChat);
aiTopLevelRouter.post('/chat/stream', requireAuth, handleChatStream);
aiTopLevelRouter.post('/flashcards', requireAuth, handleGenerateFlashcards);
aiTopLevelRouter.post('/quiz', requireAuth, handleGenerateQuiz);
aiTopLevelRouter.post('/notes', requireAuth, handleGenerateNotes);

export default router;
