# FEATURE_STATUS.md — Learn Imbe

| Module | Design Source | Backend API | Frontend UI | Persistence | Status |
|--------|---------------|-------------|-------------|-------------|--------|
| Auth & User Accounts | Dark Liquid Glass Auth | `POST /api/auth/*`, `GET /api/auth/me` | `AuthPage.tsx` (Sign in, Sign up, Forgot/Reset, Demo helper) | SQLite `users`, `password_resets` | Completed & Tested |
| Student Dashboard | `home_dashboard` & `home_dashboard_desktop` | `GET /api/dashboard` | `DashboardPage.tsx` | Aggregated live DB queries | Completed & Tested |
| Pomodoro Focus Timer | `focus_pomodoro` | `GET /api/focus/stats`, `POST /api/focus/sessions` | `FocusPage.tsx` + `TimerContext.tsx` (persists across routes + Web Audio) | SQLite `focus_sessions` | Completed & Tested |
| Study Together / Rooms | `study_rooms_collaboration` | `/api/rooms*` + `/ws` WebSocket + `/api/reports` | `StudyRoomsPage.tsx` | SQLite `study_rooms`, `room_participants`, `room_messages` | Completed & Tested |
| Course Library | `course_library_catalog` | `/api/courses*` | `CoursesPage.tsx` (Hosted & External badges, bookmarks, module progress) | SQLite `courses`, `course_progress` | Completed & Tested |
| AI Study Assistant | `ai_study_assistant` | `/api/ai/*` (server-side Gemini/OpenAI via `.env`, honest 503 if unconfigured) | `AiAssistantPage.tsx` | SQLite `ai_messages` | Completed & Tested |
| Study Tasks & Productivity | `home_dashboard` Today's plan + Tasks | `/api/tasks*` | `TasksPage.tsx` + Dashboard widget | SQLite `study_tasks` | Completed & Tested |
| Resources & Opportunities | Desktop sidebar `Resources` | `/api/resources*` | `ResourcesPage.tsx` | SQLite `resources`, `saved_resources` | Completed & Tested |
| Community | Desktop sidebar `Community` | `/api/community/*`, `/api/reports` | `CommunityPage.tsx` | SQLite `community_posts`, `post_comments`, `post_reactions`, `saved_posts` | Completed & Tested |
| Career & Student Profile | Desktop sidebar `Career` + Profile | `/api/profile*` | `CareerAndProfilePage.tsx` | SQLite `user_profiles`, `user_projects`, `learning_roadmaps` | Completed & Tested |
| Mobile Android App | Mobile-first `390px` layout | Connects via `adb reverse` / configurable API URL | `android/` WebView shell (`com.imbeshat.learnimbe`) | Local + Server | Building & Testing |
