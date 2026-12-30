# IMPLEMENTATION_PLAN.md — Learn Imbe

## Architecture Overview
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS + React Router, preserving every token, color, radius, glass material, and layout from `learn_imbe_design_system.md` and the 6 Stitch HTML screens.
- **Backend**: Node.js + Express + WebSocket (`ws`) + built-in `node:sqlite` (`DatabaseSync`) + `bcryptjs` + `jsonwebtoken` + `helmet` + `express-rate-limit`.
- **Mobile**: Capacitor Android wrapper (`com.imbeshat.learnimbe`) pointing to the built Vite `dist/` bundle, tested on connected Android device (`ZN5226GHJ3`) via ADB.

## Phased Execution
1. **Phase 1 — Inspection & Documentation**: Audit ZIP export and create `PROJECT_AUDIT.md`, `IMPLEMENTATION_PLAN.md`, `FEATURE_STATUS.md`, `DATABASE_SCHEMA.md`, `API_DOCUMENTATION.md`.
2. **Phase 2 & 3 — Backend & Database (`server/`)**:
   - SQLite schema & automatic idempotent migrations + initial catalog seed (courses, resources/opportunities, sample public study rooms, community starter posts).
   - Auth endpoints (signup, login, logout, forgot-password, reset-password, me/profile, account settings) with bcryptjs + HTTP-only/Bearer JWT.
   - CRUD endpoints for Tasks, Courses/Progress/Bookmarks, Focus Sessions & Stats, Study Rooms & WebSocket real-time sync, AI Study Assistant (server-side Gemini/OpenAI-compatible integration via `.env` with honest unconfigured fallback), Resources & Opportunities, Community Posts/Comments/Reactions/Reports, Career/Profile/Projects/Roadmaps, Notifications.
3. **Phase 4 — Frontend (`client/`)**:
   - Tailwind config matching `tailwind-config` from the Stitch export.
   - Shared `AppShell` (mobile floating bottom nav + header + slide-over drawer for secondary modules; desktop left sidebar + responsive workspace).
   - Persistent `TimerContext` (Pomodoro timer continues running across route transitions + Web Audio ambient sound + completion chime).
   - All 10 modules implemented with loading, error, empty states, form validation, and toast feedback.
4. **Phase 5 — Testing & Verification**:
   - Backend API integration tests (auth, CRUD, authorization, validation).
   - Frontend TypeScript typecheck & production Vite build.
   - Browser verification of UI, responsiveness, and zero console errors.
5. **Phase 6 — Mobile Build & Device Verification**:
   - Initialize Capacitor Android project, build debug APK with Gradle, install on `ZN5226GHJ3`, set `adb reverse tcp:3001 tcp:3001`, launch app, and verify live rendering & API connectivity on mobile.
