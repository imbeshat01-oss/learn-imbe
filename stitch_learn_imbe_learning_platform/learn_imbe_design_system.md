---
name: "Learn Imbe — Dark Liquid Glass"
description: "A calm, tactile dark liquid-glass design system with restrained aurora blue, purple, and cyan lighting for the Learn Imbe student platform."
---

## Overview

Learn Imbe is a student-first learning workspace designed to feel like a polished native app: calm, immersive, tactile, and immediately legible. The visual language pairs a deep charcoal void canvas (`#08090D`) with layered translucent glass surfaces, subtle radial aurora glows, and crisp outline iconography.

- **Brand Personality:** Calm, focused, encouraging, and precise.
- **Target Audience:** University and high-school students managing daily study plans, courses, focus sessions, AI study assistance, and peer study rooms.
- **Design Style:** Dark Liquid Glass (Glassmorphism) with layered translucency, 1px specular edge highlights, and restrained Electric Blue (`#286BFF`) and Aurora Purple (`#9255FF`) accents.
- **Core Principle:** Glass is a material treatment, not a substitute for hierarchy. Content must remain readable, controls must look interactive, and primary actions must never disappear into decoration.

## Colors

The palette anchors on a near-black **Background / Void** (`#08090D`) and **Surface / Night** (`#10121A`) canvas so translucent glass cards read with believable depth without harsh pure-black halation. **Electric Blue** (`#286BFF`) drives primary actions and active navigation; **Aurora Purple** (`#9255FF`) highlights AI assistance and premium moments; **Cyan** (`#43D9FF`) marks progress rings and focus states; **Pink Accent** (`#E58CFF`) is reserved strictly for rare decorative gradients.

```yaml
colors:
  void: "#08090D"
  on-void: "#F5F7FB"
  surface: "#10121A"
  on-surface: "#F5F7FB"
  surface-elevated: "#191B23"
  on-surface-elevated: "#F5F7FB"
  surface-container: "#2E3039"
  on-surface-container: "#F5F7FB"
  primary: "#286BFF"
  on-primary: "#FFFFFF"
  electric-blue: "#286BFF"
  on-electric-blue: "#FFFFFF"
  aurora-purple: "#9255FF"
  on-aurora-purple: "#18003B"
  cyan: "#43D9FF"
  on-cyan: "#001F27"
  pink-accent: "#E58CFF"
  on-pink-accent: "#330044"
  primary-text: "#F5F7FB"
  secondary-text: "#A5A9B8"
  outline: "#454650"
  outline-variant: "#2E3039"
  success: "#34D399"
  on-success: "#052E16"
  warning: "#FBBF24"
  on-warning: "#451A03"
  error: "#FF5449"
  on-error: "#410002"
```

### Background & Glass Material Rules
- Use `#08090D` as the base canvas with large, low-opacity radial aurora glows behind hero widgets, the focus timer, and the AI assistant.
- **Primary glass:** White tint 7–10% (`bg-white/[0.08]`), `backdrop-blur-xl` (24–32px), 1px soft border (`border border-white/[0.14]`) for dashboard cards, navigation, and dialogs.
- **Elevated glass:** White tint 10–14% (`bg-white/[0.12]`), `backdrop-blur-2xl` (28–40px), inner top highlight (`shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]`) for floating timer, music player, and AI panel.
- **Quiet glass:** White tint 4–6% (`bg-white/[0.05]`), `backdrop-blur-md` (16–22px), subtle border (`border border-white/[0.10]`) for secondary cards, list rows, and filters.
- **Active glass:** Electric Blue tint 10–16% (`bg-electric-blue/[0.14]`), brighter border (`border border-electric-blue/40`) and soft glow for selected tabs, active rooms, and running focus states.

## Typography

A single sans-serif family (**Inter**) is used throughout for unified clarity across mobile and desktop, with `tabular-nums` applied to timers, progress percentages, and timestamps. Medium (`500`) and semibold (`600`) weights establish hierarchy; avoid all-caps paragraphs.

```yaml
typography:
  headline-lg:
    fontFamily: "Inter"
    fontSize: 30px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.01em
  headline-md-mobile:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.01em
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.005em
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0em
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0em
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0em
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.01em
```

## Layout & Spacing

Learn Imbe is designed **phone-first** (`390px` single-column layout with a floating translucent bottom navigation bar and one-thumb primary actions), expanding naturally to a two-column tablet dashboard and a desktop workspace with a left sidebar, centered modular widget grid, and optional right rail. Spacing follows a strict `4px` / `8px` rhythm.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  2xl: 24px
  3xl: 32px
  4xl: 40px
```

## Elevation & Depth

Depth is communicated through **layered translucency and hairline specular borders** rather than opaque drop shadows. Cards sit over `#08090D` and `#10121A` with `1px` white borders at `12–18%` opacity and subtle backdrop blur. Never use pure `#000000` everywhere or heavy opaque grey boxes.

## Shapes

Corner radii follow a nested hierarchy: compact controls (`12px`), standard cards (`16px`), hero widgets (`24px`), and pills (`9999px`) for chips, badges, and floating navigation bars.

```yaml
rounded:
  control: 12px
  card: 16px
  hero: 24px
  hero-lg: 28px
  pill: 9999px
```

## Motion & Micro-interaction

Motion communicates state, hierarchy, and continuity without constant distraction. Interactive feedback lands quickly (`120ms`), hover lifts translate `1–2px`, and panels enter with a gentle `6–10px` fade. Always respect `prefers-reduced-motion` and animate only `transform`, `opacity`, and color.

```yaml
motion:
  button-press:
    duration: 130ms
    delay: 0ms
    timingFunction: ease-out
  hover-lift:
    duration: 180ms
    delay: 0ms
    timingFunction: ease-out
  panel-enter:
    duration: 260ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  modal-open:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  nav-switch:
    duration: 200ms
    delay: 0ms
    timingFunction: ease-in-out
  progress-update:
    duration: 450ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Encouraging, clear, and calm. Never use guilt, streak-loss shaming, or manipulative urgency.
- **Capitalisation:** Sentence case for headings, labels, and buttons (`Start focus`, `Continue learning`, `Join room`).
- **Button labels:** Action-oriented verb phrases naming the outcome (`Start focus`, `Continue learning`, `Create study room`, `Save resource`).
- **Numbers & times:** Use `tabular-nums` for timers (`25:00`), progress (`68%`), and due times (`4:30 PM`).
- **Icons:** Simple outline icons with consistent stroke weight (Material Symbols Outlined). Never mix emoji or 3D icons with outline icons.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
