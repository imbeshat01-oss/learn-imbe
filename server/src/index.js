import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createMiniApp, attachWebSocketServer, Router } from './lib/miniExpress.js';
import { getDb } from './db.js';
import { verifyToken } from './middleware/auth.js';
import { checkProviderAvailability, getAiConfig } from './services/aiService.js';
import authRoutes from './routes/auth.js';
import tasksAndFocusRoutes from './routes/tasksAndFocus.js';
import coursesAndResourcesRoutes from './routes/coursesAndResources.js';
import roomsRoutes, { setRoomBroadcaster } from './routes/rooms.js';
import aiRoutes, { aiTopLevelRouter } from './routes/ai.js';
import communityAndProfileRoutes from './routes/communityAndProfile.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadDotEnvIfPresent() {
  const envPath = path.resolve(__dirname, '../../.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (k && process.env[k] === undefined) process.env[k] = v;
  }
}

loadDotEnvIfPresent();

export function createApp() {
  getDb();
  const app = createMiniApp();

  const rootHealthRouter = new Router();
  const sendHealth = async (_req, res) => {
    const aiConfigured = getAiConfig().configured;
    const availability = await checkProviderAvailability().catch(() => ({
      state: aiConfigured ? 'provider_unavailable' : 'missing_config',
      operational: false
    }));
    res.json({
      ok: true,
      db: 'connected',
      aiConfigured,
      aiOperational: Boolean(availability.operational),
      aiState: availability.state
    });
  };
  rootHealthRouter.get('/health', sendHealth);

  const healthRouter = new Router();
  healthRouter.get('/health', sendHealth);

  app.use('/', rootHealthRouter);
  app.use('/api', healthRouter);
  app.use('/api/auth', authRoutes);
  app.use('/api', tasksAndFocusRoutes);
  app.use('/api', coursesAndResourcesRoutes);
  app.use('/api', roomsRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api', aiTopLevelRouter);
  app.use('/api', communityAndProfileRoutes);

  // Serve built frontend in production if present
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    const staticRouter = new Router();
    app.use((req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
      const rel = req.path === '/' ? 'index.html' : req.path.replace(/^\/+/, '');
      const full = path.resolve(clientDist, rel);
      if (full.startsWith(clientDist) && fs.existsSync(full) && fs.statSync(full).isFile()) {
        res.sendFile(full);
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
    void staticRouter;
  }

  return app;
}

export function startServer(port = Number(process.env.PORT || 3001)) {
  const app = createApp();
  const server = http.createServer((req, res) => {
    app.handleRequest(req, res).catch((err) => {
      console.error('[Server Error]', err);
      if (!res.writableEnded) res.status(500).json({ error: 'Internal server error' });
    });
  });

  const broadcast = attachWebSocketServer(server, verifyToken, (userId, roomId) => {
    const db = getDb();
    const room = db.prepare('SELECT id, visibility, owner_id FROM study_rooms WHERE id = ? AND is_closed = 0').get(roomId);
    if (!room) return false;
    if (room.owner_id === userId || room.visibility !== 'invite') return true;
    const member = db.prepare('SELECT 1 FROM room_participants WHERE room_id = ? AND user_id = ?').get(roomId, userId);
    return Boolean(member);
  });
  setRoomBroadcaster(broadcast);

  server.listen(port, '0.0.0.0', () => {
    console.log(`Learn Imbe API & WebSocket server listening on http://localhost:${port}`);
  });
  return server;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  startServer();
}
