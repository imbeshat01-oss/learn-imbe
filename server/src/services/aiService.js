/**
 * Centralized Multi-Model LLM Service
 * Supports any OpenAI-compatible provider configured via environment variables:
 *   LLM_PROVIDER_BASE_URL (e.g. http://127.0.0.1:31415/v1)
 *   LLM_PROVIDER_API_KEY  (secret, server-only)
 *   LLM_CHAT_ENDPOINT     (default: /chat/completions)
 *   MODEL_PRIORITY / LLM_CHAT_MODELS (comma-separated priority list)
 */

import crypto from 'node:crypto';

const modelStats = new Map();
let availabilityCache = { ts: 0, result: null };

function getStat(modelId) {
  if (!modelStats.has(modelId)) {
    modelStats.set(modelId, {
      modelId,
      attempts: 0,
      successes: 0,
      failures: 0,
      lastStatus: null,
      lastError: null,
      avgLatencyMs: null,
      cooldownUntil: 0
    });
  }
  return modelStats.get(modelId);
}

export function resetAiStateForTests() {
  modelStats.clear();
  availabilityCache = { ts: 0, result: null };
}

function logAiDiag(event, fields = {}) {
  if (process.env.NODE_ENV === 'test') return;
  const safe = { ...fields };
  delete safe.apiKey;
  delete safe.authorization;
  console.log(`[AI] ${event} ${JSON.stringify(safe)}`);
}

export function getAiConfig() {
  const provider = String(process.env.LLM_PROVIDER || 'openai-compatible').trim();
  const baseUrl = String(
    process.env.API_BASE_URL ||
      process.env.LLM_PROVIDER_BASE_URL ||
      process.env.LLM_BASE_URL ||
      process.env.OPENAI_BASE_URL ||
      ''
  )
    .trim()
    .replace(/\/$/, '');
  const apiKey = String(
    process.env.API_KEY ||
      process.env.LLM_PROVIDER_API_KEY ||
      process.env.LLM_API_KEY ||
      process.env.OPENAI_API_KEY ||
      ''
  ).trim();

  let chatPath = String(
    process.env.CHAT_COMPLETIONS_PATH ||
      process.env.LLM_CHAT_ENDPOINT ||
      '/chat/completions'
  ).trim();
  if (!chatPath.startsWith('/')) chatPath = `/${chatPath}`;
  // Avoid duplicating /v1 if baseUrl already ends with /v1 and endpoint starts with /v1/
  if (baseUrl.endsWith('/v1') && chatPath.startsWith('/v1/')) {
    chatPath = chatPath.slice(3);
  }

  let embPath = String(
    process.env.EMBEDDINGS_PATH ||
      process.env.LLM_EMBEDDING_ENDPOINT ||
      '/embeddings'
  ).trim();
  if (!embPath.startsWith('/')) embPath = `/${embPath}`;
  if (baseUrl.endsWith('/v1') && embPath.startsWith('/v1/')) {
    embPath = embPath.slice(3);
  }

  const rawModels = String(
    process.env.MODEL_PRIORITY ||
      process.env.LLM_CHAT_MODELS ||
      process.env.CHAT_MODEL ||
      process.env.LLM_MODEL ||
      process.env.OPENAI_MODEL ||
      'auto'
  );
  const models = rawModels
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  const embeddingModel = String(process.env.LLM_EMBEDDING_MODEL || 'auto').trim();
  const timeoutMs = Math.max(5000, Math.min(60000, Number(process.env.LLM_TIMEOUT_MS || 25000)));
  const defaultTemp = Number(process.env.LLM_TEMPERATURE ?? 0.4);
  const defaultMaxTokens = Number(process.env.LLM_MAX_TOKENS ?? 1024);

  return {
    configured: Boolean(baseUrl && apiKey && models.length > 0),
    provider,
    baseUrl,
    apiKey,
    chatUrl: baseUrl ? `${baseUrl}${chatPath}` : '',
    embeddingUrl: baseUrl ? `${baseUrl}${embPath}` : '',
    models: models.length > 0 ? models : ['auto'],
    embeddingModel,
    timeoutMs,
    defaultTemp,
    defaultMaxTokens
  };
}

export function getModelHealthReport() {
  const cfg = getAiConfig();
  return {
    configured: cfg.configured,
    baseUrl: cfg.baseUrl || null,
    models: cfg.models.map((id) => {
      const s = getStat(id);
      return {
        ...s,
        inCooldown: s.cooldownUntil > Date.now()
      };
    })
  };
}

function isRetryableStatus(status) {
  return status === 400 || status === 404 || status === 429 || status === 502 || status === 503 || status === 504;
}

function isProviderUnreachableError(err) {
  const code = err?.cause?.code || err?.code || '';
  const msg = String(err?.cause?.message || err?.message || '');
  return (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'EHOSTUNREACH' ||
    code === 'ECONNRESET' ||
    /ECONNREFUSED|ENOTFOUND|EHOSTUNREACH/i.test(msg)
  );
}

export async function checkProviderAvailability({ force = false } = {}) {
  const cfg = getAiConfig();
  if (!cfg.configured) {
    return {
      state: 'missing_config',
      operational: false,
      configured: false,
      reason: 'LLM base URL, API key, or model list is not configured on the server.',
      readyModels: 0,
      totalModels: cfg.models.length,
      providerModelsCount: 0,
      checkedAt: new Date().toISOString()
    };
  }

  const now = Date.now();
  if (!force && availabilityCache.result && now - availabilityCache.ts < 15000) {
    return availabilityCache.result;
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const modelsUrl = `${cfg.baseUrl}/models`;
    const resp = await fetch(modelsUrl, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      signal: controller.signal
    });
    clearTimeout(timer);
    const latencyMs = Date.now() - startedAt;

    if (resp.status === 401 || resp.status === 403) {
      const res = {
        state: 'auth_failed',
        operational: false,
        configured: true,
        reason: 'LLM provider rejected server credentials (authentication failed).',
        readyModels: 0,
        totalModels: cfg.models.length,
        providerModelsCount: 0,
        latencyMs,
        checkedAt: new Date().toISOString()
      };
      availabilityCache = { ts: Date.now(), result: res };
      return res;
    }

    if (!resp.ok) {
      const res = {
        state: 'provider_unavailable',
        operational: false,
        configured: true,
        reason: `LLM provider health probe returned HTTP ${resp.status}.`,
        readyModels: 0,
        totalModels: cfg.models.length,
        providerModelsCount: 0,
        latencyMs,
        checkedAt: new Date().toISOString()
      };
      availabilityCache = { ts: Date.now(), result: res };
      return res;
    }

    const body = await resp.json().catch(() => ({}));
    const listed = Array.isArray(body?.data) ? new Set(body.data.map((m) => String(m?.id || '').trim()).filter(Boolean)) : null;
    const readyList = cfg.models.filter((m) => {
      const stat = getStat(m);
      const inCooldown = stat.cooldownUntil > Date.now();
      const listedOk = !listed || listed.size === 0 || listed.has(m);
      return !inCooldown && listedOk;
    });

    if (readyList.length === 0) {
      const res = {
        state: 'models_unavailable',
        operational: false,
        configured: true,
        reason: 'All configured models are currently rate-limited or unavailable on the provider.',
        readyModels: 0,
        totalModels: cfg.models.length,
        providerModelsCount: listed ? listed.size : 0,
        latencyMs,
        checkedAt: new Date().toISOString()
      };
      availabilityCache = { ts: Date.now(), result: res };
      return res;
    }

    const res = {
      state: 'ready',
      operational: true,
      configured: true,
      reason: `${readyList.length} of ${cfg.models.length} configured models ready.`,
      readyModels: readyList.length,
      totalModels: cfg.models.length,
      providerModelsCount: listed ? listed.size : 0,
      latencyMs,
      checkedAt: new Date().toISOString()
    };
    availabilityCache = { ts: Date.now(), result: res };
    return res;
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err?.name === 'AbortError';
    const res = {
      state: 'provider_unavailable',
      operational: false,
      configured: true,
      reason: isTimeout
        ? 'LLM provider endpoint timed out during availability check.'
        : 'LLM provider endpoint is unreachable. Ensure the provider gateway is running.',
      readyModels: 0,
      totalModels: cfg.models.length,
      providerModelsCount: 0,
      latencyMs: Date.now() - startedAt,
      checkedAt: new Date().toISOString()
    };
    availabilityCache = { ts: Date.now(), result: res };
    return res;
  }
}

async function attemptSingleModel(cfg, modelId, { messages, temperature, maxTokens, timeoutMs, externalSignal, requestId }) {
  const stat = getStat(modelId);
  stat.attempts += 1;
  const startedAt = Date.now();

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(cfg.chatUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`
      },
      body: JSON.stringify({
        model: modelId,
        messages,
        temperature: temperature ?? cfg.defaultTemp,
        max_tokens: maxTokens ?? cfg.defaultMaxTokens
      }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);

    if (resp.status === 401 || resp.status === 403) {
      stat.failures += 1;
      stat.lastStatus = resp.status;
      stat.lastError = 'Authentication failed';
      logAiDiag('model_auth_failed', { requestId, modelId, status: resp.status, latencyMs: Date.now() - startedAt });
      const authErr = new Error('LLM provider authentication failed. Check server API key.');
      authErr.status = resp.status;
      authErr.fatal = true;
      throw authErr;
    }

    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      const msg = errData?.error?.message || `HTTP ${resp.status}`;
      stat.failures += 1;
      stat.lastStatus = resp.status;
      stat.lastError = msg;

      if (isRetryableStatus(resp.status)) {
        const retryAfterSec = Number(resp.headers.get('retry-after') || 0);
        const cooldownMs = retryAfterSec > 0 ? Math.min(60000, retryAfterSec * 1000) : 15000;
        stat.cooldownUntil = Date.now() + cooldownMs;
      }
      logAiDiag('model_http_error', { requestId, modelId, status: resp.status, latencyMs: Date.now() - startedAt, reason: msg.slice(0, 120) });
      const err = new Error(`${modelId} returned ${resp.status}: ${msg}`);
      err.status = resp.status;
      err.reason = msg;
      err.fatal = !isRetryableStatus(resp.status);
      throw err;
    }

    const data = await resp.json();
    const text = data?.choices?.[0]?.message?.content?.trim() || '';
    if (!text) {
      stat.failures += 1;
      stat.lastStatus = 502;
      stat.lastError = 'Empty completion';
      logAiDiag('model_empty', { requestId, modelId, latencyMs: Date.now() - startedAt });
      const err = new Error(`${modelId} returned empty content`);
      err.status = 502;
      err.reason = 'Empty completion';
      throw err;
    }

    const elapsed = Date.now() - startedAt;
    stat.successes += 1;
    stat.lastStatus = 200;
    stat.lastError = null;
    stat.cooldownUntil = 0;
    stat.avgLatencyMs = stat.avgLatencyMs == null ? elapsed : Math.round(stat.avgLatencyMs * 0.6 + elapsed * 0.4);
    logAiDiag('model_success', { requestId, modelId, returnedModel: data?.model || modelId, latencyMs: elapsed });

    return {
      content: text,
      modelUsed: data?.model || modelId,
      requestedModel: modelId
    };
  } catch (err) {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    if (err?.fatal || err?.status) throw err;

    if (externalSignal?.aborted) {
      const cancelErr = new Error('Request cancelled.');
      cancelErr.status = 499;
      cancelErr.fatal = true;
      throw cancelErr;
    }

    if (isProviderUnreachableError(err)) {
      stat.failures += 1;
      stat.lastStatus = 503;
      stat.lastError = 'Provider unreachable';
      availabilityCache = { ts: 0, result: null };
      logAiDiag('provider_unreachable', { requestId, modelId, latencyMs: Date.now() - startedAt });
      const unreachErr = new Error('LLM provider endpoint is unreachable. Ensure the provider gateway is running.');
      unreachErr.status = 503;
      unreachErr.fatal = true;
      throw unreachErr;
    }

    const isTimeout = err?.name === 'AbortError';
    stat.failures += 1;
    stat.lastStatus = isTimeout ? 504 : 502;
    stat.lastError = isTimeout ? 'Request timeout' : err?.message || 'Network error';
    stat.cooldownUntil = Date.now() + 10000;
    logAiDiag('model_network_or_timeout', { requestId, modelId, status: stat.lastStatus, latencyMs: Date.now() - startedAt });
    const wrapped = new Error(`${modelId}: ${stat.lastError}`);
    wrapped.status = stat.lastStatus;
    wrapped.reason = stat.lastError;
    throw wrapped;
  }
}

export async function chatCompletion({
  messages,
  temperature,
  maxTokens,
  preferredModel,
  requestId = crypto.randomUUID().slice(0, 8),
  signal
}) {
  const cfg = getAiConfig();
  if (!cfg.configured) {
    const err = new Error('AI provider credentials are not configured on the server.');
    err.status = 503;
    throw err;
  }

  const orderedModels = preferredModel
    ? [preferredModel, ...cfg.models.filter((m) => m !== preferredModel)]
    : [...cfg.models];

  const now = Date.now();
  // Prefer models not currently in cooldown, then cooled-down ones as last resort
  const ready = orderedModels.filter((m) => getStat(m).cooldownUntil <= now);
  const cooled = orderedModels.filter((m) => getStat(m).cooldownUntil > now);
  const candidates = (ready.length > 0 ? [...ready, ...cooled] : cooled).slice(0, 6);

  const deadlineAt = Date.now() + Math.min(cfg.timeoutMs + 8000, 28000);
  const fallbackTrace = [];
  let lastErr = null;
  let idx = 0;

  while (idx < candidates.length && Date.now() < deadlineAt) {
    if (signal?.aborted) {
      const cancelErr = new Error('Request cancelled.');
      cancelErr.status = 499;
      throw cancelErr;
    }
    const remainingBudget = deadlineAt - Date.now();
    if (remainingBudget < 1500) break;

    const primary = candidates[idx];
    const hasBackup = idx + 1 < candidates.length && remainingBudget > 6000;
    const perAttemptMs = hasBackup ? Math.min(cfg.timeoutMs, 11000, remainingBudget) : Math.min(cfg.timeoutMs, remainingBudget);

    if (!hasBackup) {
      try {
        const res = await attemptSingleModel(cfg, primary, { messages, temperature, maxTokens, timeoutMs: perAttemptMs, externalSignal: signal, requestId });
        return { ...res, fallbackTrace, requestId };
      } catch (err) {
        if (err?.fatal) throw err;
        fallbackTrace.push({ model: primary, status: err?.status || 502, reason: err?.reason || err?.message });
        lastErr = err;
        idx += 1;
        continue;
      }
    }

    const backup = candidates[idx + 1];
    const raceCancel = new AbortController();
    const linkExternal = () => raceCancel.abort();
    signal?.addEventListener('abort', linkExternal, { once: true });

    const p1 = attemptSingleModel(cfg, primary, {
      messages,
      temperature,
      maxTokens,
      timeoutMs: perAttemptMs,
      externalSignal: raceCancel.signal,
      requestId
    });

    let hedgeTimer = null;
    let backupStarted = false;
    let rejectBackup = null;
    const p2Promise = new Promise((resolve, reject) => {
      rejectBackup = reject;
      hedgeTimer = setTimeout(() => {
        backupStarted = true;
        attemptSingleModel(cfg, backup, {
          messages,
          temperature,
          maxTokens,
          timeoutMs: Math.min(cfg.timeoutMs, Math.max(4000, deadlineAt - Date.now())),
          externalSignal: raceCancel.signal,
          requestId
        }).then(resolve, reject);
      }, 4500);
    });

    try {
      const winner = await Promise.any([
        p1.catch((e) => {
          if (e?.fatal) {
            if (hedgeTimer) {
              clearTimeout(hedgeTimer);
              hedgeTimer = null;
            }
            raceCancel.abort();
            rejectBackup?.(e);
            throw e;
          }
          fallbackTrace.push({ model: primary, status: e?.status || 502, reason: e?.reason || e?.message });
          lastErr = e;
          if (!backupStarted && hedgeTimer) {
            clearTimeout(hedgeTimer);
            hedgeTimer = null;
            backupStarted = true;
            return attemptSingleModel(cfg, backup, {
              messages,
              temperature,
              maxTokens,
              timeoutMs: Math.min(cfg.timeoutMs, Math.max(4000, deadlineAt - Date.now())),
              externalSignal: raceCancel.signal,
              requestId
            });
          }
          throw e;
        }),
        p2Promise
      ]);
      if (hedgeTimer) clearTimeout(hedgeTimer);
      signal?.removeEventListener('abort', linkExternal);
      raceCancel.abort();
      return { ...winner, fallbackTrace, requestId };
    } catch (aggErr) {
      if (hedgeTimer) clearTimeout(hedgeTimer);
      signal?.removeEventListener('abort', linkExternal);
      raceCancel.abort();
      const firstFatal = Array.isArray(aggErr?.errors) ? aggErr.errors.find((e) => e?.fatal) : (aggErr?.fatal ? aggErr : null);
      if (firstFatal) throw firstFatal;
      const errList = Array.isArray(aggErr?.errors) ? aggErr.errors : [aggErr];
      const bErr = errList[errList.length - 1];
      if (bErr && !fallbackTrace.some((t) => t.model === backup)) {
        fallbackTrace.push({ model: backup, status: bErr?.status || 502, reason: bErr?.reason || bErr?.message });
        lastErr = bErr;
      }
      idx += 2;
    }
  }

  const finalErr = new Error(lastErr?.message || 'All configured AI models failed or are rate-limited.');
  finalErr.status = lastErr?.status || 503;
  finalErr.fallbackTrace = fallbackTrace;
  throw finalErr;
}

export async function streamChatCompletion({
  messages,
  temperature,
  maxTokens,
  preferredModel,
  requestId = crypto.randomUUID().slice(0, 8),
  signal,
  onToken
}) {
  const cfg = getAiConfig();
  if (!cfg.configured) {
    const err = new Error('AI provider credentials are not configured on the server.');
    err.status = 503;
    throw err;
  }

  const orderedModels = preferredModel
    ? [preferredModel, ...cfg.models.filter((m) => m !== preferredModel)]
    : [...cfg.models];
  const now = Date.now();
  const ready = orderedModels.filter((m) => getStat(m).cooldownUntil <= now);
  const cooled = orderedModels.filter((m) => getStat(m).cooldownUntil > now);
  const candidates = (ready.length > 0 ? [...ready, ...cooled] : cooled).slice(0, 6);

  const deadlineAt = Date.now() + Math.min(cfg.timeoutMs + 8000, 28000);
  const fallbackTrace = [];
  let lastErr = null;

  for (const modelId of candidates) {
    if (signal?.aborted) {
      const cancelErr = new Error('Request cancelled.');
      cancelErr.status = 499;
      throw cancelErr;
    }
    const remaining = deadlineAt - Date.now();
    if (remaining < 2000) break;

    const stat = getStat(modelId);
    stat.attempts += 1;
    const startedAt = Date.now();
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });
    const firstByteTimer = setTimeout(() => controller.abort(), Math.min(remaining, 15000));

    let emittedAny = false;
    let assembled = '';
    let returnedModel = modelId;

    try {
      const resp = await fetch(cfg.chatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`
        },
        body: JSON.stringify({
          model: modelId,
          stream: true,
          messages,
          temperature: temperature ?? cfg.defaultTemp,
          max_tokens: maxTokens ?? cfg.defaultMaxTokens
        }),
        signal: controller.signal
      });
      clearTimeout(firstByteTimer);

      if (resp.status === 401 || resp.status === 403) {
        signal?.removeEventListener('abort', onExternalAbort);
        stat.failures += 1;
        stat.lastStatus = resp.status;
        stat.lastError = 'Authentication failed';
        const authErr = new Error('LLM provider authentication failed. Check server API key.');
        authErr.status = resp.status;
        throw authErr;
      }

      if (!resp.ok) {
        signal?.removeEventListener('abort', onExternalAbort);
        const errData = await resp.json().catch(() => ({}));
        const msg = errData?.error?.message || `HTTP ${resp.status}`;
        stat.failures += 1;
        stat.lastStatus = resp.status;
        stat.lastError = msg;
        if (isRetryableStatus(resp.status)) {
          stat.cooldownUntil = Date.now() + 15000;
          fallbackTrace.push({ model: modelId, status: resp.status, reason: msg });
          lastErr = new Error(`${modelId} returned ${resp.status}: ${msg}`);
          lastErr.status = resp.status;
          continue;
        }
        const err = new Error(msg);
        err.status = resp.status;
        throw err;
      }

      const contentType = String(resp.headers.get('content-type') || '');
      if (!contentType.includes('text/event-stream') || !resp.body) {
        const data = await resp.json().catch(() => ({}));
        const text = data?.choices?.[0]?.message?.content?.trim() || '';
        signal?.removeEventListener('abort', onExternalAbort);
        if (!text) {
          stat.failures += 1;
          fallbackTrace.push({ model: modelId, status: 502, reason: 'Empty completion' });
          lastErr = new Error(`${modelId} returned empty content`);
          continue;
        }
        stat.successes += 1;
        stat.lastStatus = 200;
        stat.lastError = null;
        stat.cooldownUntil = 0;
        onToken?.(text);
        return { content: text, modelUsed: data?.model || modelId, requestedModel: modelId, fallbackTrace, requestId };
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let sseBuf = '';
      let inThink = false;

      const emitClean = (chunkText) => {
        let s = chunkText;
        // Strip <think>...</think> segments cleanly across chunks
        while (s.length > 0) {
          if (inThink) {
            const closeIdx = s.indexOf('</think>');
            if (closeIdx === -1) return;
            s = s.slice(closeIdx + 8);
            inThink = false;
          } else {
            const openIdx = s.indexOf('<think>');
            if (openIdx === -1) {
              assembled += s;
              if (s.trim() || emittedAny) {
                emittedAny = true;
                onToken?.(s);
              }
              return;
            }
            const before = s.slice(0, openIdx);
            if (before) {
              assembled += before;
              if (before.trim() || emittedAny) {
                emittedAny = true;
                onToken?.(before);
              }
            }
            s = s.slice(openIdx + 7);
            inThink = true;
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuf += decoder.decode(value, { stream: true });
        const lines = sseBuf.split(/\r?\n/);
        sseBuf = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data:')) continue;
          const dataStr = trimmed.slice(5).trim();
          if (dataStr === '[DONE]') continue;
          try {
            const evt = JSON.parse(dataStr);
            if (evt?.model) returnedModel = evt.model;
            const delta = evt?.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              emitClean(delta);
            }
          } catch {}
        }
      }

      signal?.removeEventListener('abort', onExternalAbort);
      const finalText = assembled.trim();
      if (!finalText) {
        stat.failures += 1;
        stat.lastStatus = 502;
        stat.lastError = 'Empty stream';
        fallbackTrace.push({ model: modelId, status: 502, reason: 'Empty stream' });
        lastErr = new Error(`${modelId} returned empty stream`);
        continue;
      }

      const elapsed = Date.now() - startedAt;
      stat.successes += 1;
      stat.lastStatus = 200;
      stat.lastError = null;
      stat.cooldownUntil = 0;
      stat.avgLatencyMs = stat.avgLatencyMs == null ? elapsed : Math.round(stat.avgLatencyMs * 0.6 + elapsed * 0.4);
      logAiDiag('stream_success', { requestId, modelId, returnedModel, latencyMs: elapsed });
      return { content: finalText, modelUsed: returnedModel, requestedModel: modelId, fallbackTrace, requestId };
    } catch (err) {
      clearTimeout(firstByteTimer);
      signal?.removeEventListener('abort', onExternalAbort);
      if (signal?.aborted) {
        const cancelErr = new Error('Request cancelled.');
        cancelErr.status = 499;
        throw cancelErr;
      }
      if (isProviderUnreachableError(err)) {
        availabilityCache = { ts: 0, result: null };
        const unreachErr = new Error('LLM provider endpoint is unreachable. Ensure the provider gateway is running.');
        unreachErr.status = 503;
        throw unreachErr;
      }
      if (emittedAny && assembled.trim()) {
        return { content: assembled.trim(), modelUsed: returnedModel, requestedModel: modelId, fallbackTrace, requestId };
      }
      const isTimeout = err?.name === 'AbortError';
      stat.failures += 1;
      stat.lastStatus = isTimeout ? 504 : err?.status || 502;
      stat.lastError = isTimeout ? 'Stream timeout' : err?.message || 'Stream failed';
      stat.cooldownUntil = Date.now() + 10000;
      fallbackTrace.push({ model: modelId, status: stat.lastStatus, reason: stat.lastError });
      lastErr = err;
    }
  }

  const finalErr = new Error(lastErr?.message || 'All configured AI models failed or are rate-limited.');
  finalErr.status = lastErr?.status || 503;
  finalErr.fallbackTrace = fallbackTrace;
  throw finalErr;
}

export function extractJsonFromText(raw) {
  const cleaned = String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  const firstBracket = cleaned.indexOf('[');
  const firstBrace = cleaned.indexOf('{');
  const isArr = firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace);
  const start = isArr ? firstBracket : firstBrace;
  if (start === -1) throw new Error('Model did not return valid JSON.');
  const endChar = isArr ? ']' : '}';
  const end = cleaned.lastIndexOf(endChar);
  if (end <= start) throw new Error('Model returned incomplete JSON.');
  return JSON.parse(cleaned.slice(start, end + 1));
}
