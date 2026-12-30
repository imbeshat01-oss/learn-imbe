# PROJECT_AUDIT.md — Learn Imbe Student Super App

## 1. Executive Summary
The uploaded archive (`stitch_learn_imbe_learning_platform.zip`) is a **static HTML/Tailwind CSS design export** created with Google AI Studio / Stitch. It defines the **"Learn Imbe — Dark Liquid Glass"** design system and includes 6 high-fidelity screen prototypes (5 mobile + 1 desktop dashboard) with embedded client-side UI mock interactions, no backend, no database, and no authentication.

## 2. Source Inventory
| Path | Type | Purpose | Interactive / Functional State |
|------|------|---------|--------------------------------|
| `learn_imbe_design_system.md` | Markdown | Design tokens, colors, typography, spacing, glass rules, motion | Documentation only |
| `home_dashboard/code.html` | Static HTML | Mobile dashboard (`390–430px`) with focus hero, today's plan, continue learning, study together, progress overview | Visual + client-only timer/checkbox demo; no persistence |
| `home_dashboard_desktop/code.html` | Static HTML | Desktop workspace (`1024px+`) with left sidebar (Home, Learn, AI Assistant, Focus, Study Rooms, Community, Resources, Career, Pinned spaces, Profile), center grid, right rail | Visual + client-only demo; sidebar links for Community/Resources/Career/Profile have no target pages yet |
| `course_library_catalog/code.html` | Static HTML | Course catalog with search, filter chips, advanced filters, course cards (Hosted & External), detail modal | Visual + hardcoded 4-course array; bookmarks & progress do not persist |
| `study_rooms_collaboration/code.html` | Static HTML | Study room discovery, create-room modal, active room view with shared timer, mic/cam toggles, invite link, chat, shared notes | Visual + simulated local-only state; no real-time multi-user sync or auth |
| `ai_study_assistant/code.html` | Static HTML | AI study chat with suggested prompts, structured answer cards, copy/save/report buttons, composer | Visual + hardcoded mock reply; no server-side AI API |
| `focus_pomodoro/code.html` | Static HTML | Full Pomodoro timer with presets, SVG ring, custom duration modal, task switcher, ambient sound, completion card | Visual + local state; resets on page navigation; no DB persistence |

## 3. Identified Gaps & Missing Modules
1. **Frontend Build & Routing**: No React/Vite SPA, no unified router, no shared state across pages (timer resets when switching HTML files).
2. **Missing Screens**: Desktop sidebar references **Community**, **Resources**, **Career**, **Profile/Settings**, **Notifications**, and **Auth (Login/Signup/Forgot Password)**, which do not have HTML pages in the export.
3. **Backend & Database**: No server, no REST API, no WebSocket server, no SQLite/SQL database, no password hashing or JWT session management.
4. **Security**: No auth guards, no input validation, no CORS/helmet/rate-limiting, no `.env` management for AI API keys.
5. **Mobile Packaging**: No Capacitor Android wrapper for installing and testing on the connected Android device.

## 4. Visual Identity to Preserve
- **Canvas**: `#08090D` (void), `#10121A` (surface), `#191B23` (surface-elevated), `#2E3039` (surface-container)
- **Accents**: `#286BFF` (electric-blue), `#9255FF` (aurora-purple), `#43D9FF` (cyan), `#E58CFF` (pink-accent)
- **Typography**: `Inter` (`tabular-nums` for timers/metrics), Material Symbols Outlined icons
- **Materials**: Primary glass (`bg-white/[0.08] backdrop-blur-xl border-white/[0.14]`), Elevated glass (`bg-white/[0.11] backdrop-blur-2xl`), Quiet glass (`bg-white/[0.05] backdrop-blur-md`), Active glass (`bg-electric-blue/[0.14] border-electric-blue/40`)
- **Navigation**: Floating pill bottom nav on mobile (`Home`, `Learn`, `AI`, `Focus`, `Rooms`) + responsive mobile drawer/header access for `Community`, `Resources`, `Career`, `Profile`; full left sidebar + right rail on desktop.
