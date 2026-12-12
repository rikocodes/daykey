# Daykey: full guide and development

A Windows day planner for 3D, VFX and film artists. Work from every client lands in one window, whether it comes from a studio's Kitsu, ftrack or Jira, from a shot list in a spreadsheet, or from your own direct clients. From there it runs through to renders on the calendar and an invoice at the end of the week.

## Run it

```powershell
npm install
npm run app        # dev: Vite + Electron with hot reload
npm start          # build once and open the desktop app
npm run dist       # build the Windows installer: release/Daykey-Setup-<version>.exe
```

If `npm install` skips Electron's download, run `node node_modules/electron/install.js` once.

### The installer

`npm run dist` builds the app with electron-builder (`--dir`), then `scripts/build-installer.mjs` packs it into Daykey' own installer (source in `installer/`):

- A small native window in the app's own look: install, update, a clear "close Daykey first" step, and a matching uninstaller that keeps your data unless you tick the box.
- Per-user, no admin prompt. Installs to `%LOCALAPPDATA%\Programs\Daykey`, adds Start menu and desktop shortcuts and an entry in Settings → Apps. It also replaces a copy installed by earlier builds.
- About 84 MB, against 116 MB for the standard installer: English-only Chromium language files, no WebGPU shader compiler, and 7-Zip LZMA2 compression. Most of what's left is Electron itself.
- Built with the C# compiler that ships with Windows (.NET Framework 4.8), so there's nothing extra to install. Silent mode: `Daykey-Setup-<version>.exe /S`; uninstall with `"Uninstall Daykey.exe" --uninstall /S`.
- `REUSE_PAYLOAD=1 npm run dist:installer` rebuilds only the installer window, keeping the last compressed app.

Data is saved locally to `%APPDATA%\Daykey\dailies-data.json`. No account, no cloud. The app was called Dailies until version 0.2.0: if you used it then, your data stays in `%APPDATA%\dailies` and is used from there, and the installer replaces the old app.

## Updates

From 0.3.0, Daykey updates itself: Settings → About checks for a new version (also once a day, with a switch to turn that off), downloads it when you ask, and **Restart to update** hands over to the installer, which reopens Daykey. If the new version fails to install or doesn't open within 60 seconds, the old one is put back. Your data file is copied to `dailies-data.before-<version>.json` first, and the three newest copies are kept.

Updates are signed. An installed copy only runs a download signed by one of the two keys built into it.

### Making a release

Once:

1. Create a public GitHub repository that will hold only releases, and put its `owner/name` in `REPO` in `electron/update-config.cjs`.
2. Run `npm run release:key` in a terminal. It makes two keys in `%USERPROFILE%\.daykey\` and writes the public ones into `update-config.cjs`. Move `backup-key.pem` off this computer.

**If both keys, or the passphrase, are lost, installed copies can never accept another update.** Everyone would have to install the next version by hand. `REPO` and the keys are built into the app, so set them before shipping.

Each release:

1. Set the version (`npm version 0.4.0 --no-git-tag-version`) and write what changed in `releases/0.4.0.md`, one `- ` line each.
2. Run `npm run release` (add `-- --key <path>` to sign with the backup key). It builds, starts the built app once, signs, and puts three files in `release/upload/`.
3. On GitHub, publish a release tagged `v0.4.0` (with the `v`) with those three files. Nothing is uploaded for you.
4. Run `npm run release:check`. It asks GitHub for the files exactly as an installed copy will, and names anything missing.

The first version with updates (0.3.0) is installed by hand.

Tests: `npm test`, and `powershell -ExecutionPolicy Bypass -File tests\installer-update.ps1` for the installer.

## What's in it

| View | Shortcut | What it does |
| --- | --- | --- |
| Today | Ctrl 1 | Shots due, tasks, today's schedule, live render ETAs, time logged |
| Calendar | Ctrl 2 | Week and month. Drag tasks and events between days and times, drag their edges to change how long they last, drag unscheduled tasks in, double-click a slot to add an event. Running renders show as hatched blocks until their ETA |
| Tasks | Ctrl 3 | Grouped by Overdue, Today, Tomorrow, This week, Later, Someday. Subtasks, priority, estimates, linked show and shot |
| Shots & assets | Ctrl 4 | Sortable table with frame ranges, timecode length, industry statuses (WIP, Review, CBB, Final, On hold, Omit), version history and time logged per shot |
| Render queue | Ctrl 5 | ETA from frames × sec/frame ÷ machines, correct it by entering the real frame count, and an overnight planner that says whether a job finishes by morning and what per-frame budget fits |
| Time & billing | Ctrl 6 | Timer per show or shot, hours to days to money per client day rate, weekly bars, PDF invoices, CSV export |
| Notes | Ctrl 7 | Supervisor notes, farm settings, shot lists |
| Team folder | Ctrl 8 | Every change to the files of a project's shared folder. There once a project has one |

- **Getting started guide** in the sidebar after setup: four or five real things to do, picked for your role. Hide it any time; Ctrl K or Settings → About brings it back.
- **Ctrl K** command palette: jump anywhere, search shots, tasks, notes and renders.
- **Ctrl N** quick add understands one line:
  - `Fix hair matte fri !2 #north` → task
  - `Back up scenes every fri 18:00 remind 15m` → repeating task with a reminder
  - `Dailies tomorrow 10:00 for 30m #north` → event
  - `render NL_010_0080 v001 196fr 2m30s x2 #north` → render job
  - `shot TW_204_0130 1001-1180 FX #tide` → shot
- **Ctrl T** starts or stops the timer.
- **Repeating tasks**: every day, every weekday, every week, every two weeks or every month. Ticking one off keeps it in Completed and adds the next one; unticking takes the next one back. In quick add, write `every day`, `every weekday`, `every week`, `every 2 weeks`, `every month`, `every fri` or `every other fri`.
- **Reminders**: any task with a date can send a Windows notification, from "at the time" to a day before (tasks without a time are reminded at 09:00). Click the notification to bring Daykey forward. Reminders are sent while Daykey is open; one that came due in the last 12 hours while it was closed is shown at the next launch.
- Click a show in the sidebar to filter every view to it. Double-click it to edit its color and day rate.

## Shot lists, estimates and invoices

- **Import list** (Shots or Assets page) reads a CSV file, or cells pasted from Google Sheets or Excel. Check what each column means, then import. A shot with the same code is updated rather than added twice, and notes written in Daykey are kept. `.xlsx` files need saving as CSV first.
- **Estimates:** a bid in hours or days comes in with the list, or type it on the shot. The table shows logged against bid.
- **New invoice** (Time & billing, when billing is on): by the day (as logged, half days or full days, with overtime), by the hour, or per shot, plus kit rental, tax and an extra line. It saves a PDF, and the hours it covers are marked billed. Invoice rules differ by country, so check yours.

## Render link and activity tracking

Settings → Render and activity. Both are off until you turn them on, work only while Daykey is open, and stay on this computer.

- **Render link:** a listener on `127.0.0.1` that needs a token. Save the Blender add-on from that page and install it in Blender (Preferences → Add-ons → Install from Disk). Animation renders then appear in the render queue with their real frame count; you're told when one finishes, fails or goes quiet. Other renderers can post the same JSON from a script.
- **Activity tracking (Windows):** every 15 seconds, notes the title of the front window if it belongs to a 3D or post app. Blocks of 5 minutes or more appear on the Time page, matched to shots by code. Nothing is logged until you press Add.

## Team folder

Link a project to a folder on this computer, normally one MEGA's desktop app keeps in sync with your team: double-click the project and choose its team folder, or Ctrl K and type "team folder". The Team folder page then lists every file added, replaced, renamed, moved or deleted, including while Daykey was closed, with a line under what is new since you last looked.

- Files stay where they are. A row opens the real file, so you edit it in place. Programs and scripts are shown in their folder instead of run.
- Sharing happens in MEGA: the Share button lists the steps. Teammates need **Full access** for their own MEGA app to sync the folder, and don't need Daykey.
- Daykey can't say who made a change, and it lists your own too. It reads names, sizes and dates, never what is in a file, and sends nothing anywhere.
- The folder must be on a local NTFS drive and hold at most 50,000 files. Engine caches (`Saved`, `Intermediate`, `DerivedDataCache`, `Binaries`, Unity's `Library`, `Temp`, `Logs`, `obj`), version control folders and half-written files are left out.
- Attach file → Copy to team folder puts a copy in the folder, under the asset's name. Other uploads stay private.
- While Daykey follows a folder, Windows won't rename the folders above it or eject its drive. Remove the link, or close Daykey, first.
- If the folder goes missing, nothing is marked as deleted. If 20 or more files vanish at once, Daykey waits a minute before saying so.

## Connected apps

Open Settings (click your name at the bottom of the sidebar, or Ctrl K → Connect a calendar or app):

| App | What comes in | How it connects |
| --- | --- | --- |
| Google Calendar (sign in) | Events, two-way: drag, rename, delete, or move a Daykey event into Google | Sign in with Google. Needs a one-time setup: [docs/google-sign-in.md](google-sign-in.md) |
| Google Calendar, Outlook, Apple iCloud, any ICS or webcal feed | Events, read-only, in Today and Calendar | The calendar's private iCal address |
| Todoist | Open tasks. Ticking one off here closes it in Todoist | API token |
| Linear | Issues assigned to you. Done here moves them to Done | Personal API key |
| Jira Cloud | Open issues assigned to you | Site, email and API token |
| Kitsu | Shot and asset tasks assigned to you | Server address, email and password |
| ftrack | Tasks assigned to you | Server address, username and API key |
| Google Drive | Files you attach to tasks, shots and notes, and daily backups. Daykey only sees the files it adds | Sign in with Google (same setup as Calendar, plus the Drive API) |
| MEGA | The same, end-to-end encrypted. Files open by downloading a copy | Email and password once; only the session is kept |

Apps sync on launch, every 15 minutes, and when you come back to the window. Tokens, passwords and private calendar addresses are stored in `dailies-connections.json` next to your data, encrypted with your Windows account, and only sent to the service they belong to. Imported tasks behave like any other task, and stay if you disconnect the app.

Attached files go in a `Daykey` folder in the cloud, one subfolder per project (shots get their own). Drop files on a task, shot or note, or use Attach file; you can also link a file on this computer without uploading it, choose files that are already in MEGA, or paste a Drive or MEGA share link (no sign-in needed; it opens in your browser). Settings → Data backs up everything except connected-app sign-ins to `Daykey/Backups` every day, keeps the 10 most recent, and can restore any of them (it backs up what you have first).

You can also add a profile photo in Settings or during setup.

The first launch has no sample content. A short setup asks your name, your role (film, TV and animation, games, or other) and how you work, then shows only the tools that role uses. A real-time VFX artist, for example, gets an asset tracker with no shots and no render queue. Change it any time from your profile at the bottom of the sidebar.

## Logo

The Keyframe D: a D whose counter is an animation keyframe. Artwork, the Windows icon and the usage guide are in [brand/](../brand/GUIDELINES.md).

## Stack

Electron 45, React 19, TypeScript, Vite, Zustand, date-fns, Motion, lucide icons. App logos in Connected apps come from Simple Icons (CC0); the marks belong to their owners.
