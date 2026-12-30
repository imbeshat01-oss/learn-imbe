import crypto from 'node:crypto';
import { getAiConfig } from './aiService.js';
import { getDb } from '../db.js';

export function chunkText(text, maxChars = 600, overlap = 80) {
  const clean = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    const end = Math.min(clean.length, start + maxChars);
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

// Deterministic local sparse hash-vector fallback when upstream /v1/embeddings is unavailable
function localLexicalVector(text, dims = 64) {
  const vec = new Array(dims).fill(0);
  const tokens = String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  for (const tok of tokens) {
    let h = 2166136261;
    for (let i = 0; i < tok.length; i++) {
      h ^= tok.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dims;
    vec[idx] += 1;
  }
  const norm = Math.sqrt(vec.reduce((a, b) => a + b * b, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(5)));
}

export async function generateEmbedding(text) {
  const cfg = getAiConfig();
  if (!cfg.configured || !cfg.embeddingUrl) {
    return { vector: localLexicalVector(text), mode: 'local-lexical-fallback' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const resp = await fetch(cfg.embeddingUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`
      },
      body: JSON.stringify({
        model: cfg.embeddingModel || 'auto',
        input: String(text).slice(0, 4000)
      }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return { vector: localLexicalVector(text), mode: 'local-lexical-fallback' };
    }
    const data = await resp.json();
    const vec = data?.data?.[0]?.embedding;
    if (Array.isArray(vec) && vec.length > 0) {
      return { vector: vec, mode: 'neural-embeddings' };
    }
  } catch {
    clearTimeout(timer);
  }
  return { vector: localLexicalVector(text), mode: 'local-lexical-fallback' };
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom ? dot / denom : 0;
}

export async function indexDocument(userId, { title, courseContext, rawText }) {
  const db = getDb();
  const docId = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO kb_documents (id, user_id, title, course_context, raw_text, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(docId, userId, title, courseContext || 'General', rawText, now);

  const chunks = chunkText(rawText);
  const insChunk = db.prepare(`
    INSERT INTO kb_chunks (id, doc_id, user_id, chunk_index, content, embedding_json, embedding_mode, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let modeUsed = 'neural-embeddings';
  for (let i = 0; i < chunks.length; i++) {
    const { vector, mode } = await generateEmbedding(chunks[i]);
    modeUsed = mode;
    insChunk.run(crypto.randomUUID(), docId, userId, i, chunks[i], JSON.stringify(vector), mode, now);
  }

  return {
    docId,
    title,
    chunksIndexed: chunks.length,
    embeddingMode: modeUsed
  };
}

export async function semanticSearch(userId, queryText, topK = 3) {
  const db = getDb();
  const rows = db.prepare(`
    SELECT c.id, c.doc_id, c.content, c.embedding_json, c.embedding_mode, d.title as doc_title
    FROM kb_chunks c
    JOIN kb_documents d ON d.id = c.doc_id
    WHERE c.user_id = ?
  `).all(userId);

  if (rows.length === 0) return [];

  const { vector: qVec, mode: qMode } = await generateEmbedding(queryText);
  const scored = rows.map((r) => {
    let vec = [];
    try { vec = JSON.parse(r.embedding_json); } catch {}
    // If modes differ in dimensionality, score via matching lexical vector
    const sim = vec.length === qVec.length
      ? cosineSimilarity(qVec, vec)
      : cosineSimilarity(localLexicalVector(queryText), localLexicalVector(r.content));
    return {
      chunkId: r.id,
      docId: r.doc_id,
      docTitle: r.doc_title,
      content: r.content,
      score: Number(sim.toFixed(4)),
      mode: r.embedding_mode === qMode ? qMode : 'hybrid-fallback'
    };
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}
