# API_DOCUMENTATION.md — Learn Imbe REST & WebSocket API

Base URL: `/api` (default local server `http://localhost:3001/api`). Protected routes require `Authorization: Bearer <token>`.

## Health
- `GET /api/health` — Returns `{ ok: true, db: "connected", aiConfigured: boolean }`

## Authentication (`/api/auth`)
- `POST /api/auth/signup` — `{ name, email, password, major? }` -> `{ token, user }`
- `POST /api/auth/login` — `{ email, password }` -> `{ token, user }`
- `POST /api/auth/logout` — Revokes client session acknowledgement
- `POST /api/auth/forgot-password` — `{ email }` -> Generates time-limited reset token (returns dev preview notice only in non-prod)
- `POST /api/auth/reset-password` — `{ token, newPassword }` -> Updates password hash
- `GET /api/auth/me` — Returns current user & profile

## Dashboard (`/api/dashboard`)
- `GET /api/dashboard` — Returns aggregated greeting stats, tasks, recent courses, active rooms, focus weekly minutes & rhythm days, unread notification count

## Study Tasks (`/api/tasks`)
- `GET /api/tasks` — List user's tasks
- `POST /api/tasks` — Create task `{ title, subject, due_label?, priority? }`
- `PATCH /api/tasks/:id` — Update task / toggle `completed`
- `DELETE /api/tasks/:id` — Delete task

## Courses (`/api/courses`)
- `GET /api/courses?q=&category=&filter=` — List courses with user's `progress_pct` & `is_saved`
- `POST /api/courses/:id/bookmark` — Toggle bookmark
- `PATCH /api/courses/:id/progress` — Update `{ progress_pct, completed_modules? }` and `last_viewed_at`

## Focus Timer (`/api/focus`)
- `GET /api/focus/stats` — Today minutes, weekly minutes, daily rhythm count, recent sessions
- `POST /api/focus/sessions` — Record completed/ended session `{ task_id?, task_title, mode, duration_minutes, completed }`

## Study Rooms (`/api/rooms` & WebSocket `/ws`)
- `GET /api/rooms?subject=` — List authorized active rooms
- `POST /api/rooms` — Create room `{ name, subject, visibility }`
- `POST /api/rooms/:id/join` — Join room (validates `invite_token` for invite-only rooms)
- `POST /api/rooms/:id/leave` — Leave room
- `PATCH /api/rooms/:id` — Owner updates shared notes, timer state, or rotates invite token
- `DELETE /api/rooms/:id` — Owner closes room
- `POST /api/rooms/:id/messages` — Post room chat message
- `POST /api/reports` — Submit moderation report `{ target_type, target_id, reason }`
- WebSocket `/ws?roomId=...&token=...` — Broadcasts room participant updates, timer sync, notes, and chat messages

## AI Study Assistant (`/api/ai`)
- `GET /api/ai/status` — Returns `{ configured: boolean, provider: string }`
- `GET /api/ai/messages?threadId=` — List user's AI conversation history
- `POST /api/ai/chat` — `{ prompt, threadId?, courseContext? }` -> Calls server-side LLM if `GEMINI_API_KEY` or `OPENAI_API_KEY` is configured in `.env`; otherwise returns structured 503/unconfigured guidance without fabricating AI responses
- `PATCH /api/ai/messages/:id/save` — Toggle saved state

## Resources & Opportunities (`/api/resources`)
- `GET /api/resources?category=&q=&savedOnly=` — List educational resources, scholarships, internships, competitions
- `POST /api/resources/:id/bookmark` — Toggle saved resource

## Community (`/api/community`)
- `GET /api/community/posts` — List posts with comment counts, reactions, user saved state
- `POST /api/community/posts` — Create post `{ title, body, category }`
- `GET /api/community/posts/:id/comments` — List comments
- `POST /api/community/posts/:id/comments` — Add comment `{ body }`
- `POST /api/community/posts/:id/react` — Toggle reaction
- `POST /api/community/posts/:id/save` — Toggle save post

## Career & Profile (`/api/profile`)
- `GET /api/profile` — Get user profile, projects, roadmaps
- `PATCH /api/profile` — Update user info, university, bio, skills, career goals, privacy
- `POST /api/profile/projects` / `DELETE /api/profile/projects/:id`
- `POST /api/profile/roadmaps` / `PATCH /api/profile/roadmaps/:id` / `DELETE /api/profile/roadmaps/:id`

## Notifications (`/api/notifications`)
- `GET /api/notifications` — List user notifications
- `POST /api/notifications/read-all` — Mark all read
