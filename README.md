<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo-light.svg" alt="Daykey" width="260">
  </picture>
</p>

<p align="center"><b>A day planner for 3D, VFX and film artists.</b><br>
Calendar, tasks and notes, plus shots, renders and billable time, in one window on Windows.</p>

<p align="center">
  <a href="https://github.com/rikocodes/daykey-releases/releases/latest"><b>Download for Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/rikocodes/daykey-releases/releases">All versions</a>
</p>

<p align="center">
  <img src="assets/today.png" alt="The Today view: shots due, today's tasks, the schedule and a render in progress" width="900">
</p>

## Why Daykey

Work from every client lands in one place, whether it comes from a studio's Kitsu, ftrack or Jira, from a shot list in a spreadsheet, or from your own direct clients. From there it runs through to renders on the calendar and an invoice at the end of the week.

- **Saved on your computer.** No account and no cloud unless you connect one.
- **Speaks your units.** Frame ranges, versions, shot statuses (WIP, Review, CBB, Final), seconds per frame.
- **Shows only what you use.** Setup asks your role, so a real-time VFX artist gets an asset tracker with no render queue, and a compositor gets shots.

## What's in it

### Today
Shots due, tasks, the day's schedule, live render ETAs and time logged, all on one screen. Start the morning here.

### Calendar
Week and month. Drag tasks and events between days and times, drag their edges to change how long they last, and drag unscheduled tasks in. Running renders show as hatched blocks until their ETA.

<img src="assets/calendar.png" alt="Week calendar with tasks, dailies, a review and a render block" width="900">

### Shots and assets
A sortable table with frame ranges, versions, industry statuses, due dates, and hours logged against the bid. Import a shot list from CSV, Google Sheets or Excel.

<img src="assets/shots.png" alt="Shots table with codes, shows, frame ranges, versions and statuses" width="900">

### Render queue
ETA from frames × seconds per frame ÷ machines. The overnight planner tells you whether a job finishes by morning and what per-frame budget fits. The Blender add-on reports real progress.

<img src="assets/renders.png" alt="Render queue with a running job, a queued job and the overnight planner" width="900">

### Time and billing
A timer per show or shot, hours turned into days and money at each client's day rate, CSV export and PDF invoices by the day, the hour or the shot.

<img src="assets/time.png" alt="Week of logged hours, billable amounts per show and time entries" width="900">

### Find anything, add anything
**Ctrl K** jumps anywhere and searches shots, tasks, notes and renders. **Ctrl N** understands one line:

```
Fix hair matte fri !2 #north                 → task
Back up scenes every fri 18:00 remind 15m    → repeating task with a reminder
Dailies tomorrow 10:00 for 30m #north        → event
render NL_010_0080 v001 196fr 2m30s x2       → render job
shot TW_204_0130 1001-1180 FX #tide          → shot
```

<img src="assets/palette.png" alt="Command palette searching for NL_010" width="900">

### Also
- **Notes** for supervisor feedback, farm settings and shot lists.
- **Repeating tasks** and **reminders** as Windows notifications.
- **Team folder:** follow a folder your team syncs (with MEGA, for example) and see every file added, changed, renamed or deleted.
- **Attachments** on tasks, shots and notes, stored in your Google Drive or MEGA, with daily backups.

## Connected apps

| App | What comes in |
| --- | --- |
| Google Calendar | Events, two-way when you sign in with Google |
| Outlook, Apple iCloud, any ICS feed | Events, read-only |
| Todoist, Linear | Your tasks. Finishing one in Daykey closes it there |
| Jira Cloud, Kitsu, ftrack | Tasks assigned to you, read-only |
| Google Drive, MEGA | Attachments and backups |

Sign-ins and tokens are stored encrypted with your Windows account and only sent to the service they belong to.

## Install

1. Download `Daykey-Setup-<version>.exe` from the [latest release](https://github.com/rikocodes/daykey-releases/releases/latest).
2. Run it. It installs for your Windows account only, so there's no admin prompt.
3. Windows SmartScreen may warn that the app is unrecognised, because the installer isn't code-signed yet. Click **More info → Run anyway**.

Needs Windows 10 or 11, 64-bit. About 88 MB.

**Updates** arrive inside the app: Settings → About checks once a day and installs when you say so. Every update is signed, and an installed copy only runs one signed by Daykey's own keys. If an update fails to start, the previous version is put back, and your data is copied first.

**Your data** lives in `%APPDATA%\Daykey\dailies-data.json`. Uninstalling keeps it unless you tick the box.

## Feedback

Found a bug or want something? [Open an issue](https://github.com/rikocodes/daykey-releases/issues).

---

<sub>This repository holds Daykey's releases. Each release has the installer plus `latest.json` and its signature, which the app reads to update itself.</sub>
