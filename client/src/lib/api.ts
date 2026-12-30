import { handleLocalFallback } from './localFallback';

const TOKEN_KEY = 'learn_imbe_token';
const API_OVERRIDE_KEY = 'learn_imbe_api_base';
const SESSION_BASE_KEY = 'learn_imbe_resolved_base';

const CACHE_TTL_MS = 15000;
const apiGetCache = new Map<string, { data: any; ts: number }>();
const inflightGets = new Map<string, Promise<any>>();

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  apiGetCache.clear();
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function peekApiCache<T = any>(path: string, maxAgeMs = 60000): T | null {
  const entry = apiGetCache.get(path);
  if (!entry) return null;
  if (Date.now() - entry.ts > maxAgeMs) return null;
  return entry.data as T;
}

export function invalidateApiCache(prefix?: string) {
  if (!prefix) {
    apiGetCache.clear();
    return;
  }
  for (const key of apiGetCache.keys()) {
    if (key.startsWith(prefix)) apiGetCache.delete(key);
  }
}

const ENV_API_BASE = String((import.meta as any).env?.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/$/, '');

const DEV_CANDIDATE_BASES: string[] = String((import.meta as any).env?.VITE_DEV_API_BASES || '')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);

const MOBILE_CANDIDATE_BASES = ENV_API_BASE
  ? [ENV_API_BASE]
  : DEV_CANDIDATE_BASES;

let resolvedMobileBase: string | null =
  typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(SESSION_BASE_KEY) : null;
let inflightProbe: Promise<string | null> | null = null;

function isMobileRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    (window.location.protocol === 'capacitor:' ||
      window.location.hostname === 'learnimbe.local' ||
      (window.location.hostname === 'localhost' && window.location.port !== '5173' && window.location.port !== '3001'))
  );
}

export function getApiBase(): string {
  const override = localStorage.getItem(API_OVERRIDE_KEY);
  if (override && override.trim()) return override.trim().replace(/\/$/, '');
  if (ENV_API_BASE) return ENV_API_BASE;
  if (resolvedMobileBase) return resolvedMobileBase;
  if (isMobileRuntime() && MOBILE_CANDIDATE_BASES.length > 0) {
    return MOBILE_CANDIDATE_BASES[0];
  }
  return '/api';
}

async function resolveReachableMobileBase(excludeBase?: string): Promise<string | null> {
  if (inflightProbe && !excludeBase) return inflightProbe;

  const override = localStorage.getItem(API_OVERRIDE_KEY)?.trim().replace(/\/$/, '');
  let baseList: string[];
  if (override) {
    const isLocalOrLan = /^https?:\/\/(127\.0\.0\.1|localhost|10\.\d+\.\d+\.\d+|11\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?(\/|$)/i.test(override);
    baseList = isLocalOrLan ? Array.from(new Set([override, ...MOBILE_CANDIDATE_BASES])) : [override];
  } else {
    baseList = [...MOBILE_CANDIDATE_BASES];
  }
  if (baseList.length === 0) return null;
  const filtered = excludeBase ? baseList.filter((b) => b !== excludeBase) : baseList;
  const candidates = filtered.length > 0 ? filtered : baseList;

  const controllers = candidates.map(() => new AbortController());

  const probe = (async () => {
    try {
      const winner = await Promise.any(
        candidates.map(async (base, idx) => {
          const controller = controllers[idx];
          const timer = setTimeout(() => controller.abort(), 2500);
          try {
            const resp = await fetch(`${base}/health`, { signal: controller.signal });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            return base;
          } finally {
            clearTimeout(timer);
          }
        })
      );
      resolvedMobileBase = winner;
      try {
        sessionStorage.setItem(SESSION_BASE_KEY, winner);
      } catch {}
      controllers.forEach((c, idx) => {
        if (candidates[idx] !== winner) c.abort();
      });
      return winner;
    } catch {
      return null;
    } finally {
      if (!excludeBase) inflightProbe = null;
    }
  })();

  if (!excludeBase) inflightProbe = probe;
  return probe;
}

export function getWsBase(): string {
  const api = getApiBase();
  if (api.startsWith('http://') || api.startsWith('https://')) {
    return api.replace(/^http/, 'ws').replace(/\/api$/, '/ws');
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function setApiBaseOverride(url: string) {
  resolvedMobileBase = null;
  try {
    sessionStorage.removeItem(SESSION_BASE_KEY);
  } catch {}
  apiGetCache.clear();
  if (url.trim()) localStorage.setItem(API_OVERRIDE_KEY, url.trim());
  else localStorage.removeItem(API_OVERRIDE_KEY);
}

async function tryUpgradeOfflineDemoToken(): Promise<string | null> {
  const base = resolvedMobileBase || (await resolveReachableMobileBase());
  if (!base) return null;
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), 3500);
  try {
    const resp = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'maya@learnimbe.edu', password: 'LearnImbe2026!' }),
      signal: controller.signal
    });
    clearTimeout(tid);
    if (resp.ok) {
      const data = await resp.json();
      if (data?.token) {
        setToken(data.token);
        return data.token;
      }
    }
  } catch {
    clearTimeout(tid);
  }
  return null;
}

function invalidateForMutation(path: string) {
  const root = `/${path.split('/').filter(Boolean)[0] || ''}`;
  if (root && root !== '/') invalidateApiCache(root);
  if (['/tasks', '/focus', '/courses', '/rooms', '/resources', '/notifications'].includes(root)) {
    invalidateApiCache('/dashboard');
  }
  if (['/ai', '/chat', '/flashcards', '/quiz', '/notes'].includes(root)) {
    invalidateApiCache('/ai/');
  }
}

function isAiRequestPath(path: string): boolean {
  return (
    path.startsWith('/ai/') ||
    path.startsWith('/chat') ||
    path.startsWith('/flashcards') ||
    path.startsWith('/quiz') ||
    path.startsWith('/notes')
  );
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isCacheableGet = method === 'GET' && !path.startsWith('/auth/');

  if (isCacheableGet) {
    const cached = peekApiCache<T>(path, CACHE_TTL_MS);
    if (cached !== null) return cached;
    const inflight = inflightGets.get(path);
    if (inflight) return inflight as Promise<T>;
  } else {
    invalidateForMutation(path);
  }

  const run = async (): Promise<T> => {
    let token = getToken();

    // If the user previously got an offline local- demo token while unplugged,
    // automatically upgrade to a live backend JWT whenever the server is reachable!
    if (token === 'local-user-maya-demo' && !path.startsWith('/auth/login') && !path.startsWith('/auth/signup')) {
      const upgraded = await tryUpgradeOfflineDemoToken();
      if (upgraded) {
        token = upgraded;
      } else {
        return handleLocalFallback(path, options, token) as T;
      }
    } else if (token?.startsWith('local-') && !path.startsWith('/auth/login') && !path.startsWith('/auth/signup')) {
      const reachableBase = resolvedMobileBase || (await resolveReachableMobileBase());
      if (reachableBase) {
        setToken(null);
        const err: any = new Error('Server connection restored. Please sign in again to continue.');
        err.status = 401;
        throw err;
      }
      return handleLocalFallback(path, options, token) as T;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((options.headers as Record<string, string>) || {})
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    if (isMobileRuntime() && !ENV_API_BASE && !resolvedMobileBase) {
      await resolveReachableMobileBase();
    }

    const timeoutMs = isAiRequestPath(path) ? 38000 : path.startsWith('/auth/') ? 10000 : 6000;
    const executeFetch = async (base: string) => {
      const controller = new AbortController();
      let timedOut = false;
      const extSignal = options.signal;
      const onExtAbort = () => controller.abort();
      if (extSignal) {
        if (extSignal.aborted) controller.abort();
        else extSignal.addEventListener('abort', onExtAbort, { once: true });
      }
      const timerId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
      try {
        const resp = await fetch(`${base}${path}`, {
          ...options,
          headers,
          signal: controller.signal
        });
        clearTimeout(timerId);
        if (extSignal) extSignal.removeEventListener('abort', onExtAbort);

        const text = await resp.text();
        let data: any = {};
        try {
          data = text ? JSON.parse(text) : {};
        } catch {
          data = { error: text || 'Invalid server response' };
        }

        if (!resp.ok) {
          const err: any = new Error(data?.error || `Request failed (${resp.status})`);
          err.status = resp.status;
          err.data = data;
          throw err;
        }
        return data as T;
      } catch (err: any) {
        clearTimeout(timerId);
        if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
        if (extSignal?.aborted) {
          const cancelErr: any = new Error('Request cancelled.');
          cancelErr.name = 'AbortError';
          cancelErr.isCancelled = true;
          throw cancelErr;
        }
        if (timedOut || err?.name === 'AbortError') {
          const timeoutErr: any = new Error(
            isAiRequestPath(path)
              ? 'AI request timed out while waiting for the model provider. Please retry.'
              : 'Request timed out. Please check your connection.'
          );
          timeoutErr.name = 'TimeoutError';
          timeoutErr.isTimeout = true;
          timeoutErr.status = 504;
          throw timeoutErr;
        }
        throw err;
      }
    };

    const currentBase = getApiBase();
    try {
      const data = await executeFetch(currentBase);
      if (isCacheableGet) {
        apiGetCache.set(path, { data, ts: Date.now() });
      }
      return data;
    } catch (err: any) {
      if (err?.isCancelled) throw err;
      if (err?.isTimeout) {
        if (isAiRequestPath(path)) throw err;
        if (isMobileRuntime()) {
          const stillUp = await resolveReachableMobileBase();
          if (!stillUp) return handleLocalFallback(path, options, token) as T;
        }
        throw err;
      }
      const isDisconnectErr = err instanceof TypeError || /failed to fetch|network/i.test(String(err?.message));
      if (isDisconnectErr && isMobileRuntime()) {
        resolvedMobileBase = null;
        try {
          sessionStorage.removeItem(SESSION_BASE_KEY);
        } catch {}
        const fallbackBase = await resolveReachableMobileBase(currentBase);
        if (fallbackBase && fallbackBase !== currentBase) {
          try {
            const retried = await executeFetch(fallbackBase);
            if (isCacheableGet) {
              apiGetCache.set(path, { data: retried, ts: Date.now() });
            }
            return retried;
          } catch {}
        }
        return handleLocalFallback(path, options, token) as T;
      }
      throw err;
    }
  };

  if (isCacheableGet) {
    const p = run().finally(() => inflightGets.delete(path));
    inflightGets.set(path, p);
    return p;
  }

  return run();
}

export async function streamAiChat(params: {
  prompt: string;
  threadId?: string;
  courseContext?: string;
  model?: string;
  signal?: AbortSignal;
  onMeta?: (meta: any) => void;
  onToken?: (delta: string) => void;
}): Promise<any> {
  let token = getToken();
  if (token === 'local-user-maya-demo') {
    const upgraded = await tryUpgradeOfflineDemoToken();
    if (upgraded) token = upgraded;
    else return handleLocalFallback('/ai/chat', { method: 'POST', body: JSON.stringify(params) }, token);
  } else if (token?.startsWith('local-')) {
    const reachableBase = resolvedMobileBase || (await resolveReachableMobileBase());
    if (reachableBase) {
      setToken(null);
      const err: any = new Error('Server connection restored. Please sign in again to continue.');
      err.status = 401;
      throw err;
    }
    return handleLocalFallback('/ai/chat', { method: 'POST', body: JSON.stringify(params) }, token);
  }

  if (isMobileRuntime() && !ENV_API_BASE && !resolvedMobileBase) {
    await resolveReachableMobileBase();
  }

  const runStreamOnBase = async (base: string): Promise<any> => {
    const controller = new AbortController();
    let timedOut = false;
    const onExtAbort = () => controller.abort();
    if (params.signal) {
      if (params.signal.aborted) controller.abort();
      else params.signal.addEventListener('abort', onExtAbort, { once: true });
    }
    const resetIdleTimer = () =>
      setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 36000);
    let idleTimer = resetIdleTimer();
    let receivedAnyToken = false;

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const resp = await fetch(`${base}/ai/chat/stream`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: params.prompt,
          threadId: params.threadId || 'default',
          courseContext: params.courseContext || 'General Study',
          ...(params.model ? { model: params.model } : {})
        }),
        signal: controller.signal
      });

      if (!resp.ok) {
        clearTimeout(idleTimer);
        const txt = await resp.text().catch(() => '');
        let data: any = {};
        try { data = txt ? JSON.parse(txt) : {}; } catch {}
        const err: any = new Error(data?.error || `Request failed (${resp.status})`);
        err.status = resp.status;
        throw err;
      }

      const ctype = String(resp.headers.get('content-type') || '');
      if (!ctype.includes('text/event-stream') || !resp.body) {
        clearTimeout(idleTimer);
        const json = await resp.json();
        invalidateApiCache('/ai/');
        return json;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';
      let donePayload: any = null;

      while (true) {
        const { done, value } = await reader.read();
        clearTimeout(idleTimer);
        if (done) break;
        idleTimer = resetIdleTimer();
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) {
            currentEvent = 'message';
            continue;
          }
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
            continue;
          }
          if (line.startsWith('data:')) {
            const dataStr = line.slice(5).trim();
            if (!dataStr) continue;
            let payload: any = null;
            try { payload = JSON.parse(dataStr); } catch { continue; }
            if (currentEvent === 'meta') params.onMeta?.(payload);
            else if (currentEvent === 'token' && typeof payload?.delta === 'string') {
              receivedAnyToken = true;
              params.onToken?.(payload.delta);
            } else if (currentEvent === 'done') donePayload = payload;
            else if (currentEvent === 'error') {
              const err: any = new Error(payload?.error || 'AI generation failed.');
              err.status = payload?.status || 502;
              throw err;
            }
          }
        }
      }

      if (params.signal) params.signal.removeEventListener('abort', onExtAbort);
      invalidateApiCache('/ai/');
      if (!donePayload) {
        throw new Error('Stream ended before completion.');
      }
      return donePayload;
    } catch (err: any) {
      clearTimeout(idleTimer);
      if (params.signal) params.signal.removeEventListener('abort', onExtAbort);
      if (params.signal?.aborted) {
        const cancelErr: any = new Error('Request cancelled.');
        cancelErr.name = 'AbortError';
        cancelErr.isCancelled = true;
        throw cancelErr;
      }
      if (timedOut || err?.name === 'AbortError') {
        const timeoutErr: any = new Error('AI streaming timed out. Please retry.');
        timeoutErr.isTimeout = true;
        throw timeoutErr;
      }
      err._receivedAnyToken = receivedAnyToken;
      throw err;
    }
  };

  const currentBase = getApiBase();
  try {
    return await runStreamOnBase(currentBase);
  } catch (err: any) {
    if (err?.isCancelled) throw err;
    const isDisconnect = err instanceof TypeError || /failed to fetch|network/i.test(String(err?.message));
    if (isDisconnect && isMobileRuntime() && !err?._receivedAnyToken) {
      resolvedMobileBase = null;
      try {
        sessionStorage.removeItem(SESSION_BASE_KEY);
      } catch {}
      const alive = await resolveReachableMobileBase(currentBase);
      if (alive && alive !== currentBase) {
        return await runStreamOnBase(alive);
      }
      if (!alive) {
        return handleLocalFallback('/ai/chat', { method: 'POST', body: JSON.stringify(params) }, token);
      }
    }
    throw err;
  }
}
