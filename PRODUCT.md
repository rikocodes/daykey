# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Desktop app for Windows, built with web technology inside Electron. Design language is custom, not WinUI/Fluent; it must still respect Windows conventions (title bar controls, Ctrl shortcuts, system tray, file paths with drive letters).

## Stack

Electron + React + TypeScript + Vite (user's choice). Local-first storage on disk; no account and no cloud sync. Cloud is opt-in only: connected apps, attachments and backups.

## Users

3D artists and people working in VFX, animation and film: modelers, lookdev, lighters, compositors, FX artists. Two equally weighted situations:

- **Freelancers** juggling several clients and projects at once, setting their own deadlines, tracking day rates and invoicing.
- **Studio artists** assigned shots and assets in a pipeline, working toward dailies, supervisor notes and versioned deliveries.

They work in dark, color-critical environments (Maya, Houdini, Blender, Nuke, Resolve) on large or multiple monitors, often late, often with renders running in the background.

## Product Purpose

An all-in-one day planner (calendar, tasks, notes) in the spirit of woday.app, rebuilt around the way VFX work is actually scheduled: shots, versions, renders and billable time. Success means an artist can open one window in the morning and know which shots are due across every client, what's rendering, what's waiting on review, and what they can invoice.

## Positioning

Daykey is the one window that gathers work from every studio's tracker, every client's shot list and the artist's own clients, then carries it through to renders on the calendar and an invoice at the end of the week. It runs on Windows, saves to this computer and needs no account.

Why nothing else does this:

- **General planners** (Woday, Sunsama, Akiflow, Todoist) don't know what a shot, a frame range, a version or a render is.
- **Pipeline trackers** (Kitsu, ftrack, Flow Production Tracking) do, and each gives an artist a personal task view. But every tracker is one studio's instance. An artist with three clients has three logins, and none of them knows about the others, about work that arrives as a spreadsheet, about the artist's direct clients, or about money.
- **Time and billing tools** (Toggl, Harvest, Clockify) handle money but know nothing about shots or renders.

The claim is the join, not any single part: each part has a specialist that matches or beats it.

Limits on the claim (revised 28 Nov 2026 after competitor research):

- Don't say trackers are "not for the individual artist". Kitsu's My Tasks page disproves it. Solo artists find Kitsu heavy, but that is a softer point.
- Don't say or imply two-way tracker sync. Kitsu, ftrack and Jira are import-only; only Todoist and Linear sync completion back. Flow Production Tracking is not connected.
- Don't lead with "a planner that speaks pipeline". The vocabulary is a principle of the product, not the reason to choose it.

## Operating Context

- Day starts with a check of what's due and what rendered overnight; ends with logging time and queuing overnight renders.
- Work is organized as Client/Show → Project → Sequence → Shot or Asset → Task (e.g. lighting, comp) → Versions (v001, v002…).
- Shot statuses common in the industry: Not started, WIP, Pending review, CBB (could be better), Approved/Final, On hold, Omitted.
- Frame ranges (e.g. 1001–1120), frame rates (24/25/30), and timecode are everyday units.
- Render time is reasoned about in seconds or minutes per frame times frame count, across one or more machines.

## Capabilities and Constraints

Shipped as of 0.3.2 (28 Nov 2026). The README is the fuller record.

Core (from woday.app reference): Today view, week/month calendar with drag-to-schedule, tasks with subtasks, priorities, estimates and due dates, repeating tasks, task reminders as Windows notifications, notes, quick add with natural language, command palette (Ctrl+K), global search, tags.

VFX features:
1. **Shot & asset tracker** — shots/assets with frame ranges, industry statuses, version history and time logged per shot.
2. **Shot-list import** — a CSV file, or cells pasted from Google Sheets or Excel, with column mapping; a shot with the same code is updated, not duplicated. No `.xlsx`.
3. **Estimates** — a bid in hours or days per shot, shown against time logged.
4. **Render queue** — log renders, estimate finish time from frames × sec/frame ÷ machines, plan overnight renders, running renders drawn on the calendar until their ETA.
5. **Render link** (opt-in) — a token-protected listener on `127.0.0.1` and a Blender add-on that report real frame counts and finish, fail or stall. Other renderers have no adapter; they can post the same JSON from a script.
6. **Time & day-rate tracking** — timer per show or shot, hours to days to money per client day rate, CSV export.
7. **Activity tracking** (opt-in, Windows) — reads the front window's title for 3D and post apps and suggests time blocks matched to shots by code; nothing is logged until the artist adds it.
8. **Invoices** — PDF by the day (as logged, half or full days, with overtime), by the hour or per shot, plus kit rental, tax and an extra line; covered hours are marked billed.

App: signed in-app updates with rollback (Settings → About), per-user installer, a copy of the data file kept before each update.

Role-adaptive workspace (added 27 Nov 2026): onboarding captures name, role and work mode. Roles span film/TV, games (real-time VFX, environment, character, tech art, animation) and other (motion design, archviz, student). Each role turns the shot tracker, asset tracker, render queue, time tracking and billing on or off, and renames things (Show vs Project; Polish/Approved/Cut statuses for games). No sample data ships.

Connected apps (added 27 Nov 2026, after Woday): calendar feeds (Google, Outlook, iCloud, any ICS) shown read-only; Todoist and Linear import tasks and sync completion back; Jira, Kitsu and ftrack import assigned work. Secrets stay in the main process, encrypted with safeStorage. Profile photo supported. Two-way Google Calendar uses Google sign-in (desktop OAuth with PKCE and a loopback redirect); it turns on when a google-oauth.json client is present (docs/google-sign-in.md). Google Drive and MEGA hold files attached to tasks, shots and notes, and daily backups (the 10 most recent are kept).

Deferred / undecided:

- Product: review notes pinned to frames, two-way Outlook and iCloud calendars (feeds are read-only), AI assistant, MCP server, mobile, cloud sync between devices (backups are not sync), macOS and Linux.
- From the competitor research, not yet decided: write-back to Kitsu, ftrack and Jira; Flow Production Tracking import; one merged view of assignments across studios; a waiting-jobs queue for game roles (bakes, shader compiles, builds), which today get no shots and no render queue; render link adapters for Flamenco and Unreal.

## Brand Commitments

- Standing preference: the category standard, a clean dark planner, executed at full craft with no novelty theming. The quality bar is **Woday, Linear and Things 3** (user's choice, 27 Nov 2026).
- Name: Daykey (renamed from Dailies, 27 Nov 2026).

## Evidence on Hand

None. No users, testimonials, pricing or screenshots exist; do not fabricate them. Demo content in the app must read as sample data.

## Product Principles

1. Speak pipeline: shots, versions, frames and renders are first-class objects, not tags on a generic task.
2. One glance answers "what's due, what's rendering, what's billable."
3. Stay out of the way of the viewport: the app sits beside a DCC on a second monitor and must never glare or demand attention.
4. Local and fast: instant startup, keyboard-first, no account.

## Accessibility & Inclusion

Dark-first for color-critical work; text contrast must still meet WCAG AA. Full keyboard operation. Respect reduced-motion.
