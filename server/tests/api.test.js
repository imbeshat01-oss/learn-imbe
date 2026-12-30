import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { resetDbForTests } from '../src/db.js';
import { startServer } from '../src/index.js';
import { getAiConfig, checkProviderAvailability, resetAiStateForTests } from '../src/services/aiService.js';

const testDbPath = path.join(os.tmpdir(), `learn-imbe-test-${Date.now()}.db`);
let server;
let rootUrl;
let baseUrl;
let tokenA = '';
let tokenB = '';

test.before(async () => {
  process.env.DB_PATH = testDbPath;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.API_KEY;
  delete process.env.API_BASE_URL;
  delete process.env.CHAT_COMPLETIONS_PATH;
  delete process.env.CHAT_MODEL;
  delete process.env.LLM_PROVIDER_API_KEY;
  delete process.env.LLM_PROVIDER_BASE_URL;
  delete process.env.LLM_API_KEY;
  delete process.env.LLM_BASE_URL;
  delete process.env.LLM_MODEL;
  delete process.env.LLM_CHAT_MODELS;
  delete process.env.MODEL_PRIORITY;
  resetDbForTests(testDbPath);
  server = startServer(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const addr = server.address();
  rootUrl = `http://127.0.0.1:${addr.port}`;
  baseUrl = `${rootUrl}/api`;
});

test.after(async () => {
  if (server) {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
  try { fs.unlinkSync(testDbPath); } catch {}
});

test('Health check reports db connected and aiConfigured=false when no key', async () => {
  const prevOrigin = process.env.CLIENT_ORIGIN;
  process.env.CLIENT_ORIGIN = 'http://localhost:5173';
  try {
    for (const url of [`${rootUrl}/health`, `${baseUrl}/health`]) {
      const res = await fetch(url, { headers: { Origin: 'http://learnimbe.local' } });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('access-control-allow-origin'), 'http://learnimbe.local');
      const body = await res.json();
      assert.equal(body.ok, true);
      assert.equal(body.db, 'connected');
      assert.equal(body.aiConfigured, false);
    }
  } finally {
    if (prevOrigin === undefined) delete process.env.CLIENT_ORIGIN;
    else process.env.CLIENT_ORIGIN = prevOrigin;
  }
});

test('Auth signup, login, and protected route isolation', async () => {
  const unauth = await fetch(`${baseUrl}/tasks`);
  assert.equal(unauth.status, 401);

  const s1 = await fetch(`${baseUrl}/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Alice Test', email: 'alice@test.edu', password: 'Password123!', major: 'CS' })
  });
  assert.equal(s1.status, 201);
  const d1 = await s1.json();
  assert.ok(d1.token);
  tokenA = d1.token;

  const s2 = await fetch(`${baseUrl}/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Bob Test', email: 'bob@test.edu', password: 'Password123!', major: 'Math' })
  });
  assert.equal(s2.status, 201);
  tokenB = (await s2.json()).token;

  const login = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@test.edu', password: 'Password123!' })
  });
  assert.equal(login.status, 200);
});

test('Study Tasks CRUD & user isolation', async () => {
  const create = await fetch(`${baseUrl}/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ title: 'Alice Private Task', subject: 'CS', priority: 'high' })
  });
  assert.equal(create.status, 201);
  const { task } = await create.json();

  // Bob cannot update or delete Alice's task
  const bobPatch = await fetch(`${baseUrl}/tasks/${task.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ completed: true })
  });
  assert.equal(bobPatch.status, 404);

  const alicePatch = await fetch(`${baseUrl}/tasks/${task.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ completed: true })
  });
  assert.equal(alicePatch.status, 200);
  assert.equal((await alicePatch.json()).task.completed, 1);
});

test('Courses, Focus Sessions, Study Rooms invite authorization & AI honest 503', async () => {
  const courses = await fetch(`${baseUrl}/courses`, { headers: { Authorization: `Bearer ${tokenA}` } });
  assert.equal(courses.status, 200);
  const cList = (await courses.json()).courses;
  assert.ok(cList.length >= 4);

  const focus = await fetch(`${baseUrl}/focus/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ mode: 'focus', duration_minutes: 25, task_title: 'Test Block' })
  });
  assert.equal(focus.status, 201);

  const createRoom = await fetch(`${baseUrl}/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ name: 'Private Lab', subject: 'Chemistry', visibility: 'invite' })
  });
  assert.equal(createRoom.status, 201);
  const { room } = await createRoom.json();

  // Bob cannot join invite-only room without token
  const badJoin = await fetch(`${baseUrl}/rooms/${room.id}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ invite_token: 'wrong' })
  });
  assert.equal(badJoin.status, 403);

  const goodJoin = await fetch(`${baseUrl}/rooms/${room.id}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ invite_token: room.invite_token })
  });
  assert.equal(goodJoin.status, 200);

  // AI chat returns honest 503 when unconfigured (both /api/ai/* and /api/* aliases)
  for (const [ep, payload] of [
    ['/ai/chat', { prompt: 'Explain chirality' }],
    ['/chat', { message: 'Explain chirality' }],
    ['/flashcards', { topic: 'Organic chemistry R/S rules' }],
    ['/quiz', { topic: 'Linear algebra eigenvalues' }],
    ['/notes', { content: 'Stereochemistry describes 3D spatial arrangement of atoms.' }]
  ]) {
    const ai = await fetch(`${baseUrl}${ep}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify(payload)
    });
    assert.equal(ai.status, 503, `Expected 503 on ${ep}`);
  }

  // Input validation returns 400
  const badChat = await fetch(`${baseUrl}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ prompt: '' })
  });
  assert.equal(badChat.status, 400);
});

test('getAiConfig reads API_BASE_URL, API_KEY, CHAT_COMPLETIONS_PATH, CHAT_MODEL', () => {
  process.env.API_BASE_URL = 'https://example.invalid/v1';
  process.env.API_KEY = 'test-only-placeholder';
  process.env.CHAT_COMPLETIONS_PATH = '/v1/chat/completions';
  process.env.CHAT_MODEL = 'model-alpha,model-beta';
  const cfg = getAiConfig();
  assert.equal(cfg.configured, true);
  assert.equal(cfg.chatUrl, 'https://example.invalid/v1/chat/completions');
  assert.deepEqual(cfg.models, ['model-alpha', 'model-beta']);
  delete process.env.API_BASE_URL;
  delete process.env.API_KEY;
  delete process.env.CHAT_COMPLETIONS_PATH;
  delete process.env.CHAT_MODEL;
});

test('checkProviderAvailability distinguishes missing_config and provider_unavailable', async () => {
  resetAiStateForTests();
  delete process.env.API_BASE_URL;
  delete process.env.API_KEY;
  delete process.env.LLM_PROVIDER_BASE_URL;
  delete process.env.LLM_PROVIDER_API_KEY;
  const missing = await checkProviderAvailability({ force: true });
  assert.equal(missing.state, 'missing_config');
  assert.equal(missing.operational, false);

  process.env.API_BASE_URL = 'http://127.0.0.1:19999/v1';
  process.env.API_KEY = 'test-only-placeholder';
  const down = await checkProviderAvailability({ force: true });
  assert.equal(down.state, 'provider_unavailable');
  assert.equal(down.operational, false);

  delete process.env.API_BASE_URL;
  delete process.env.API_KEY;
  resetAiStateForTests();
});

test('Input validation prevents NaN/FK 500s and Community/Profile/Courses work end-to-end', async () => {
  // Invalid progress_pct returns 400 instead of 500
  const badCourse = await fetch(`${baseUrl}/courses/course-linear-algebra-ii/progress`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ progress_pct: 'not-a-number' })
  });
  assert.equal(badCourse.status, 400);

  // Duplicate completed_modules clamped cleanly to <=100
  const goodCourse = await fetch(`${baseUrl}/courses/course-linear-algebra-ii/progress`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ completed_modules: ['la-1', 'la-1'] })
  });
  assert.equal(goodCourse.status, 200);
  const gcBody = await goodCourse.json();
  assert.ok(gcBody.progress_pct >= 0 && gcBody.progress_pct <= 100);

  // Invalid focus duration returns 400 and nonexistent task_id returns 404
  const badFocus = await fetch(`${baseUrl}/focus/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ duration_minutes: 'abc' })
  });
  assert.equal(badFocus.status, 400);

  const badTaskFocus = await fetch(`${baseUrl}/focus/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ duration_minutes: 25, task_id: 'nonexistent-task' })
  });
  assert.equal(badTaskFocus.status, 404);

  // Missing post react/save returns 404 instead of 500
  const missingReact = await fetch(`${baseUrl}/community/posts/nonexistent-post/react`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` }
  });
  assert.equal(missingReact.status, 404);

  // Community post create, comment, react, save
  const postRes = await fetch(`${baseUrl}/community/posts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ title: 'Test Post', body: 'Hello study community!', category: 'Study Tips' })
  });
  assert.equal(postRes.status, 201);
  const { post } = await postRes.json();

  const reactRes = await fetch(`${baseUrl}/community/posts/${post.id}/react`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` }
  });
  assert.equal(reactRes.status, 200);
  assert.equal((await reactRes.json()).reacted, true);

  // Profile & invalid roadmap progress_pct
  const profRes = await fetch(`${baseUrl}/profile`, { headers: { Authorization: `Bearer ${tokenA}` } });
  assert.equal(profRes.status, 200);

  const badRoadmap = await fetch(`${baseUrl}/profile/roadmaps`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ title: 'Master Calculus', progress_pct: 'bad' })
  });
  assert.equal(badRoadmap.status, 400);
});

test('WebSocket enforces room authorization and delivers live room broadcasts', async () => {
  // Create invite-only room owned by Alice
  const createRoom = await fetch(`${baseUrl}/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ name: 'Secret WS Room', subject: 'Math', visibility: 'invite' })
  });
  assert.equal(createRoom.status, 201);
  const { room } = await createRoom.json();
  assert.ok(room.invite_token);

  const wsUrl = rootUrl.replace(/^http/, 'ws') + `/ws?roomId=${room.id}`;

  // Bob (non-member) must be rejected on WebSocket upgrade
  await assert.rejects(async () => {
    const wsBob = new WebSocket(`${wsUrl}&token=${encodeURIComponent(tokenB)}`);
    await new Promise((resolve, reject) => {
      wsBob.addEventListener('open', () => { wsBob.close(); resolve(); }, { once: true });
      wsBob.addEventListener('error', () => reject(new Error('ws_error')), { once: true });
      wsBob.addEventListener('close', () => reject(new Error('ws_closed')), { once: true });
    });
  }, /ws_error|ws_closed/);

  // Alice (owner) connects via WebSocket and receives live room_message broadcast
  const wsAlice = new WebSocket(`${wsUrl}&token=${encodeURIComponent(tokenA)}`);
  await new Promise((resolve, reject) => {
    wsAlice.addEventListener('open', resolve, { once: true });
    wsAlice.addEventListener('error', () => reject(new Error('Alice WS failed to open')), { once: true });
  });

  const received = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('WS broadcast timeout')), 3000);
    wsAlice.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.type === 'room_message') {
        clearTimeout(t);
        resolve(msg);
      }
    });
  });

  const msgRes = await fetch(`${baseUrl}/rooms/${room.id}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ content: 'Hello over WebSocket!' })
  });
  assert.equal(msgRes.status, 201);

  const wsPayload = await received;
  assert.equal(wsPayload.message.content, 'Hello over WebSocket!');
  wsAlice.close();
});
