# Learn Imbe — Student Super App

A full-stack, mobile-first Student Super App built with the **Learn Imbe — Dark Liquid Glass** design system (`#08090D` void canvas, layered translucent glass cards, `#286BFF` electric blue, `#9255FF` aurora purple, `#43D9FF` cyan).

## Architecture
- **Frontend (`client/`)**: React + TypeScript + Tailwind CSS (`build.mjs` via `esbuild`), HashRouter SPA, persistent Pomodoro `TimerContext` with Web Audio ambient sounds.
- **Backend (`server/`)**: Zero-dependency Node.js 26 HTTP + WebSocket (`/ws`) server with built-in `node:sqlite` (`DatabaseSync`), `scrypt` password hashing, HMAC-SHA256 JWT authentication, rate limiting, and server-side AI integration.
- **Android Mobile App (`android/`)**: Native Kotlin WebView shell (`com.imbeshat.learnimbe`) bundling `client/dist/` assets and connecting to the backend via `adb reverse tcp:3001 tcp:3001` or configurable API base URL.

## Environment Variables
Copy `.env.example` to `.env` in `learn-imbe/`:
- `PORT=3001`
- `JWT_SECRET` — long random string for signing session tokens
- `GEMINI_API_KEY` or `OPENAI_API_KEY` — optional server-side AI Study Assistant credentials (never exposed to frontend)
- `DB_PATH` — optional custom SQLite database file path

## Local Development & Testing
```powershell
# 1. Run backend API integration tests
cd server
npm test

# 2. Build frontend bundle
cd ../client
node build.mjs

# 3. Start full-stack server (API + WebSocket + built frontend)
cd ../server
npm start
```
Open `http://localhost:3001` in your browser.
Demo student credentials (for local evaluation): `maya@learnimbe.edu` / `LearnImbe2026!`.

## Android Mobile Build & USB Testing
```powershell
cd android
.\gradlew.bat assembleDebug --no-daemon
adb reverse tcp:3001 tcp:3001
adb install -r app\build\outputs\apk\debug\app-debug.apk
adb shell am start -n com.imbeshat.learnimbe/.MainActivity
```

## Documentation
- `PROJECT_AUDIT.md` — Inspection of original Google AI Studio / Stitch export
- `IMPLEMENTATION_PLAN.md` — Architecture & execution plan
- `FEATURE_STATUS.md` — Module-by-module completion status
- `DATABASE_SCHEMA.md` — SQLite schema & relationships
- `API_DOCUMENTATION.md` — REST & WebSocket endpoint reference
