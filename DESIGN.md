---
name: Daykey
description: The VFX artist's own day planner; a calm graphite desktop app that speaks shots, versions, frames, renders and billed days.
colors:
  ground: "#0f1012"
  rail: "#141518"
  raised: "#1a1c20"
  raised-2: "#212328"
  hover: "#1d1f24"
  hairline: "#222429"
  hairline-2: "#2c2f35"
  hairline-hover: "#363940"
  text: "#e6e7ea"
  text-2: "#a3a6ad"
  text-3: "#8b8f98"
  periwinkle: "#7c8cff"
  periwinkle-hover: "#909eff"
  periwinkle-soft: "rgba(124, 140, 255, 0.14)"
  periwinkle-text: "#aab5ff"
  on-periwinkle: "#0d0f1f"
  scrim: "rgba(6, 7, 9, 0.55)"
  danger: "#ef7d7d"
  ok: "#5fbf85"
  warn: "#e5b84b"
  status-not-started: "#8b8f98"
  status-wip: "#e5b84b"
  status-review: "#6aa7ff"
  status-cbb: "#e8875a"
  status-final: "#5fbf85"
  status-hold: "#8f8b80"
  status-omit: "#c26a6a"
  hue-lime: "#a9c25d"
  hue-pink: "#e07aa8"
  hue-teal: "#4cb8ad"
  hue-silver: "#b8bcc6"
  hue-cyan: "#5ab9d9"
  hue-magenta: "#c77ee0"
  hue-sand: "#c9b08f"
  hue-violet: "#9a8cf2"
typography:
  headline-note:
    fontFamily: "'Segoe UI Variable Display', 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "'Segoe UI Variable Display', 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "'Segoe UI Variable Display', 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.2
  body-long:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.7
  body:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  body-row:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.45
  section:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.3
  label:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.45
  mono:
    fontFamily: "'JetBrains Mono', ui-monospace, Consolas, monospace"
    fontSize: "12.5px"
    fontWeight: 400
    letterSpacing: "0"
    fontFeature: "'tnum' 1"
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  overlay: "12px"
  full: "9999px"
spacing:
  hair: "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  row: "10px"
  lg: "12px"
  xl: "16px"
  2xl: "24px"
  gutter: "32px"
  end: "48px"
components:
  button-primary:
    backgroundColor: "{colors.periwinkle}"
    textColor: "{colors.on-periwinkle}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "34px"
  button-primary-hover:
    backgroundColor: "{colors.periwinkle-hover}"
  button-ghost:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "34px"
  button-ghost-hover:
    backgroundColor: "{colors.raised-2}"
  button-quiet:
    textColor: "{colors.text-2}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "34px"
  button-quiet-hover:
    backgroundColor: "{colors.hover}"
    textColor: "{colors.text}"
  button-sm:
    padding: "0 10px"
    height: "28px"
  icon-button:
    textColor: "{colors.text-2}"
    rounded: "{rounded.sm}"
    size: "28px"
  input:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.text}"
    typography: "{typography.body-row}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "32px"
  nav-item:
    textColor: "{colors.text-2}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "32px"
  nav-item-active:
    backgroundColor: "{colors.raised-2}"
    textColor: "{colors.text}"
  chip-show:
    typography: "{typography.label}"
    rounded: "{rounded.xs}"
    padding: "0 7px"
    height: "20px"
  kbd:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.text-3}"
    rounded: "{rounded.xs}"
    padding: "0 5px"
    height: "18px"
  task-line:
    rounded: "{rounded.md}"
    padding: "4px 12px 4px 8px"
    height: "40px"
  render-row:
    backgroundColor: "{colors.rail}"
    rounded: "{rounded.md}"
    padding: "14px 16px"
  overlay-panel:
    backgroundColor: "{colors.raised}"
    rounded: "{rounded.overlay}"
  side-panel:
    backgroundColor: "{colors.rail}"
    padding: "14px 20px 20px"
    width: "380px"
---

# Design System: Daykey

## Overview

**Creative North Star: "The Quiet Second Monitor"**

Daykey lives beside Maya, Houdini or Nuke, usually on the second screen, often late, often with a render running. Everything in the system follows from that seat: a graphite ground a few points above black, hairline structure instead of boxes, one periwinkle accent that marks only what is selected, focused, primary or today, and color that is only ever information (a show's hue, a shot's status). It is the category standard (a clean dark planner in the line of Linear, Things 3 and Woday) executed at full craft, with no novelty theming.

Density is that of a working tool, not a dashboard: 32-40px rows, 13.5px row text, sections separated by small sentence-case headings and 1px hairlines. There are no big-number summaries; totals read as a sentence-like dayline and per-day figures as a quiet row. Pipeline objects are first-class rows; shot codes, frame ranges, versions, timecode, durations and money are set in JetBrains Mono with tabular figures so columns of numbers align and read as data. The interface is keyboard-first: rows are focusable and move with Up/Down or j/k, the command palette opens with no motion at all, quick add parses a typed line into chips live, and every hover-only control is also reachable on focus.

Motion is small and quick. Entries run 150-250ms on a fast-out curve and exits run at roughly half that on an ease-in curve; things that move between places (the active nav pill, the segmented thumb) glide in 200ms on a settle curve, never a spring. The signature moment is the Things-style completion: the circle fills, the tick draws in, the row holds for 700ms so the check reads, then settles out. Reduced motion collapses every transition and animation.

**Key Characteristics:**
- Graphite tonal layering (ground, rail, raised, raised-2) with 1px hairlines; shadows only on floating layers.
- One periwinkle accent for selection, focus, the primary action and today markers.
- Each show owns one of eight hues, on angles the status set does not use, worn as a dot, a 13% tinted chip or its render's progress bar.
- Segoe UI Variable for all UI text; JetBrains Mono only for frames, timecode, versions, durations and money.
- Fast-out entries (150-250ms), half-length ease-in exits, 200ms settle glides, an instant palette, reduced-motion respected.
- Keyboard rows: Up/Down and j/k rove focus through any list of rows.

## Colors

A graphite neutral ramp carries every surface; periwinkle is the single interface accent, and the remaining color is semantic: eight show hues and an industry status palette that never share a hue angle.

### Primary
- **Periwinkle** (`periwinkle`): the only interface accent. Primary buttons, focus rings (2px, 2px offset; inset on rows), the input focus border, the active inline segmented option, the selected calendar event outline, the checked task circle, and today's date chip in week and month views.
- **Periwinkle Lift** (`periwinkle-hover`): primary button hover only.
- **Periwinkle Wash** (`periwinkle-soft`): selected table rows, the active inline segmented option fill, and the 3px focus halo around inputs.
- **Periwinkle Ink** (`periwinkle-text`): accent as text on dark: links, clear-filter, the toast Undo, the highlighted palette icon, the latest version number, and the running time entry in the log.
- **Accent Ink** (`on-periwinkle`): text and the today date numeral on a periwinkle fill.

### Neutral
- **Graphite Ground** (`ground`): the app background, input fields, kbd caps, the frames box and the verdict panel; the deepest layer.
- **Graphite Rail** (`rail`): title bar, left rail, side panels (shot detail, render planner, event editor), table headers, render rows.
- **Raised** (`raised`): idle cards and floating layers: ghost buttons, the open task, the running timer, the palette, quick add and dialogs.
- **Raised Two** (`raised-2`): the selected state for nav items, shows, notes and palette rows; the segmented thumb; empty progress tracks.
- **Hover Wash** (`hover`): the hover fill for rows, nav items, icon buttons and month cells.
- **Hairline** (`hairline`): structural 1px dividers between rows, columns and panels.
- **Hairline Two** (`hairline-2`): borders of controls: inputs, ghost buttons, kbd caps, the open task card, overlays.
- **Hairline Hover** (`hairline-hover`): the border a control moves to on hover.
- **Paper Text** (`text`): primary text. Never pure white, except the 35% periwinkle text selection.
- **Pencil Text** (`text-2`): secondary text, idle nav labels, the "Rendering" status, and the default progress fill.
- **Graphite Text** (`text-3`): tertiary text, meta, counts, placeholders, labels, and everything dimmed (5.1:1 on ground, the lightest value allowed for readable text).
- **Scrim** (`scrim`): behind the palette, quick add and dialogs.

### Semantic
- **Overdue Red** (`danger`): overdue dates and section titles, invalid input borders, the calendar now-line, failed renders, the late verdict.
- **Fits Green** (`ok`): the render verdict that fits the deadline, finished renders.
- **Caution Amber** (`warn`): warning text and paused renders.

### Status palette
Shot statuses, in pipeline order: Not started (`status-not-started`), WIP (`status-wip`), Pending review (`status-review`), CBB (`status-cbb`), Final (`status-final`), On hold (`status-hold`, a warm neutral), Omitted (`status-omit`, also struck through). Render statuses reuse the system and never the accent: Queued and Cancelled take `status-not-started`, Rendering takes `text-2`, Paused `warn`, Finished `ok`, Failed `danger`.

### Show hues
Eight hues a show can own, placed on HSL hue angles the status set leaves free (status sits near 0°, 18°, 45°, 145° and 215°; the per-color OKLCH values are in the sidecar): Lime (`hue-lime`, about 80°), Pink (`hue-pink`, about 330°), Teal (`hue-teal`, about 172°), Silver (`hue-silver`, neutral), Cyan (`hue-cyan`, about 195°), Magenta (`hue-magenta`, about 285°), Sand (`hue-sand`, low chroma), Violet (`hue-violet`, about 250°). Their storage ids are the older tape names (yellow, orange, blue, white, green, red, pink, violet); only the display names above reach the interface. A show with no hue falls back to `text-3`. Hues are applied with `color-mix` against transparent or the ground: 12-14% for chip and all-day fills, 20% for timed calendar events (34% for deliveries), 16% stripes for render blocks, 38-55% for borders and dashed due markers, 35-70% mixed toward white for text on those fills, and the full hue for an active render's progress bar.

### Named Rules
**The Now Rule.** Periwinkle marks what is selected, focused, primary, or today. It never decorates, never fills a large area, never marks a show and never marks a render's state.

**The Information-Only Color Rule.** Outside periwinkle, every color is a fact: a hue says which show, a status color says where a shot stands, red says overdue or failed. A status color appears only on a status; a hue appears only where a show is named or a show's render is drawn.

**The Dot-And-Word Rule.** A status is always a 7px dot plus its label in the status color, never color alone, so it survives color-vision deficiency and a glance from across the room. Show hues sit on separate hue angles; keep any new hue off the status angles.

**The Dim-By-Color Rule.** Past, completed, omitted and out-of-month content dims by stepping its text down the ramp (to `text-3`, with a strike-through where it is finished or omitted), never by lowering opacity. Opacity is reserved for disabled controls and hover-revealed buttons.

## Typography

**UI Font:** Segoe UI Variable Text (with Segoe UI Variable, Segoe UI, system-ui)
**Title Font:** Segoe UI Variable Display (the Display optical size of the same family)
**Mono Font:** JetBrains Mono 400/500, bundled (with ui-monospace, Consolas)

**Character:** The Windows UI family, used at its native optical sizes so the app feels at home in the OS, paired with one disciplined monospace that makes pipeline data look like data.

### Hierarchy
- **Headline Note** (600, 26px, 1.2, -0.02em): the note title field; the largest type in the app.
- **Headline** (600, 22px, 1.2, -0.02em): view titles ("Today", "Shots & assets"), with a 13px `text-3` meta line on the baseline beside them.
- **Title** (600, 17px, 1.2): dialog titles; the shot code field in the detail panel runs at 17px 600 in the UI face.
- **Body Long** (400, 15px, 1.7): note body, capped at 72ch.
- **Body** (400, 14px, 1.45): base text.
- **Body Row** (400, 13.5px): row titles, table cells, inputs, buttons, and the dayline that states a page's totals.
- **Section** (600, 13px, 1.3, `text-2`): sentence-case section headings ("Due shots", "Tasks") with a 400-weight `text-3` count.
- **Label** (500, 12px, `text-3`): field labels, table headers, rail headings, chips, day labels; 11.5px and 10.5px for secondary meta and calendar hour labels.
- **Mono** (400, 12.5px, no tracking, tabular): shot codes, frame ranges, versions, timecode, durations, money, times. The running timer clock is the one large figure (20px, 500).

### Named Rules
**The Mono-Means-Data Rule.** JetBrains Mono is reserved for values a pipeline measures: frames, timecode, versions, durations, money, clock times, shot codes. Prose, labels and titles never use it.

**The No-Shouting Rule.** Headings are sentence case at 13px; no uppercase, no letter-spaced labels, no type above 26px, no big-number summary tiles. Hierarchy comes from weight and the text ramp; totals are written into a dayline.

## Layout

A fixed desktop shell: a 36px title bar spanning the window (the 240px wordmark column, a centered 440px search trigger, 140px reserved for the window controls), a 240px rail on the left, and the main column filling the rest. The rail stacks the New button, the view nav with counts, the shows list with hue dots, and the timer pinned to the bottom.

Views compose a reading column with an optional fixed side panel separated by a hairline: Today pairs a main column (max 900px) with a 380px agenda and render column; Shots docks a 380px detail panel and Calendar a 280px event editor; Renders docks a 340px planner. Plain pages cap at 960px (time and billing at 1000px). Content pages use a 32px side gutter and a 48px end pad; the view header is 64px minimum with 16px top and 12px bottom padding. Time and billing opens with a dayline of totals and a seven-column day-hours row between hairlines (12px day label, mono hours, a 2px bar in `text-3`, today in `text-2`), then the billing table and the entry log.

Spacing runs on a 2px base with the working steps 4, 6, 8, 10, 12, 16, 24, 32 and 48px: 2px between nav items, 8-12px between inline controls, 22-26px above each section heading, 32px gutters. Below 1240px the Today side column narrows to 300px, the renders planner to 300px, the shot row drops its frame-range column and the calendar hides its unscheduled tray.

## Elevation & Depth

Depth is tonal, not shadowed. Surfaces step up from ground to rail to raised to raised-2, and 1px hairlines carry all structure. Shadows exist only on layers that float above the window.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 12px 32px -8px rgba(0, 0, 0, 0.6), 0 2px 6px rgba(0, 0, 0, 0.35)`): the command palette, quick add, dialogs and toasts.
- **Thumb** (`box-shadow: 0 1px 2px rgba(0, 0, 0, 0.4)`): the segmented control's sliding thumb only.
- **Focus Halo** (`box-shadow: 0 0 0 3px` periwinkle-soft): input focus, paired with a periwinkle border.

### Named Rules
**The Flat-Until-It-Floats Rule.** In-window surfaces never cast shadows; they separate by tone and hairline. Only overlays and toasts lift.

## Shapes

Gently rounded and consistent: 6px on controls (buttons, inputs, nav items, list rows in rails), 8px on rows and containers (task lines, shot and render rows, tables, banners, the timer), 10px on toasts, 12px on overlays. Small inline pieces (chips, kbd caps, tokens, all-day items) use 4px; calendar events 5px. Circles are reserved for show dots, status dots, the check, the timer stop button and hue swatches. Borders are always 1px; dashed hairlines mean "empty or add here" (the idle timer, inline add fields, subtask add, due-date markers in the calendar). Render blocks in the calendar carry a 135° hue stripe, the one patterned fill.

## Components

### Buttons
Quiet and solid; they press rather than glow.
- **Shape:** gently curved (6px), 34px tall at medium, 28px at small with 10px padding and 12.5px text; 500 weight.
- **Primary:** periwinkle fill with accent ink text; lifts to periwinkle-hover on hover.
- **Ghost:** raised fill with a hairline-2 border; hover moves to raised-2 and hairline-hover.
- **Quiet:** no fill, text-2; hover adds the hover wash and full text color.
- **Press / Disabled:** all buttons nudge down 0.5px on press; disabled drops to 45% opacity. Transitions run 120ms on background, border and color.
- **Icon button:** 28px square, 6px radius, text-2, hover wash; the subtle variant is hidden until its row is hovered or it receives focus.

### Chips and status
- **Show chip:** 20px tall, 4px radius, 7px padding, 12px 500 text in the show's hue on a 13% hue tint.
- **Status pill:** a 7px dot and the short label (WIP, Review, CBB) in the status color, 12.5px 500; Omitted is struck through.
- **Status picker:** 26px outlined buttons, 5px radius; the active one takes its status color as text, a 60% border and a 14% tint.
- **Kbd:** 18px cap on ground, hairline-2 border with a 2px bottom edge, 10.5px 500 text-3.

### Rows and containers
- **Keyboard rows:** task lines, Today's shot rows and table rows are focusable; Up/Down and j/k move focus to the sibling row, and a focused row shows a 2px periwinkle outline inset by 2px.
- **Task line:** 40px minimum, 8px radius, a 22px check on the left, 12px gaps, meta at 12.5px text-3 on the right; hover adds the hover wash. Opening a task turns it into a raised card with a hairline-2 border and the detail fields below.
- **Shot rows and tables:** one hairline-bordered container (8px radius) with internal hairline dividers; table headers sit on rail at 12px 500 text-3; selected rows take periwinkle-soft; omitted rows dim to text-3 with a struck-through code.
- **Render row:** rail fill, hairline border, 8px radius, 14px 16px padding, a 4px progress bar in the show's hue (danger when failed, ok when finished, warn when paused); the status label is text-2 while rendering; finished and cancelled renders drop their fill; the border steps to hairline-2 while a control inside has focus.
- **Side panels:** rail fill, a hairline on the leading edge, 14-20px padding, 14px vertical gap.

### Inputs / Fields
- **Style:** 32px tall, ground fill, hairline-2 border, 6px radius, 13.5px text, periwinkle caret.
- **Focus:** border turns periwinkle with a 3px periwinkle-soft halo (120ms).
- **Error:** border turns danger, with a 12px danger message below. Add-here fields use a dashed border that becomes solid on focus.
- **Labels:** 12px 500 text-3 stacked 5px above the field.

### Navigation
- **Rail nav:** 32px items 2px apart, 6px radius, text-2 with an icon, a 12px text-3 count on the right; hover adds the hover wash. The active item is marked by a raised-2 pill that glides between items in 200ms on cubic-bezier(0.22, 1, 0.36, 1).
- **Shows list:** an 8px hue dot, the show name at 13.5px and its client at 11.5px text-3 beneath; the selected show takes raised-2.
- **Segmented control:** a 2px-padded raised track with a hairline border and a raised-2 thumb that glides between options with the same 200ms settle.

### Calendar boxes
Tasks, events and Google events you own carry 6px drag edges top and bottom, marked on hover by a 20px grip in the box's own text color. A box being resized takes a periwinkle border and shows its range; it snaps to quarter hours, saves on release, and Escape puts it back. A box being moved stays behind as a dashed outline while a hue-tinted preview steps from slot to slot in 80ms. A task's length on the calendar is its own: it starts from the estimate, up to 8h, and resizing never changes the estimate. The Ends field in the task does the same by keyboard.

### Getting started guide
A raised card in the rail above the timer, one step at a time: a 12px count, a 13.5px title, a 12.5px body, one ghost button and a quiet Skip. It keeps its height from step to step and stays in view in a short window. The control to press next takes a 1px periwinkle outline, offset 1px; keyboard focus keeps its heavier 2px ring. A finished step draws the completion tick beside the count and holds 700ms, then the next one enters in 200ms.

### Team folder
One 36px row per change on a five-column grid: a 15px `text-3` icon, the file at 13.5px, what happened at 12.5px `text-2`, its folder at 12.5px `text-3`, and the mono time. Many files of one kind are one row with a chevron that opens a bounded list. Day names are 12px labels. What is new sits above a hairline-2 rule with its label in the middle, never a dot or a color. A row whose file is gone steps to `text-3` and is not a button. A folder that can't be followed shows a hairline-2 notice above the list, which stays.

### Overlays
- **Command palette:** 600px raised panel, 12px radius, float shadow, 50px input at 15.5px, 36px items; the active item takes raised-2. It opens instantly with no animation.
- **Quick add:** 640px panel that enters in 180ms (fade, 0.985 scale, slight rise) and exits in 80ms; parsed tokens appear as 22px raised-2 chips in mono as you type, each fading up in 150ms; a rail-colored footer carries the key hints.
- **Dialog:** 460px panel, 22px padding, 17px title; enters in 200ms, exits in 90ms.
- **Toast:** bottom-centered, 10px radius, float shadow, an Undo action in periwinkle-text; enters in 220ms, exits in 100ms.

### Completion check (signature)
A 22px hit area around a 16px circle. Unchecked: a 1.5px text-3 stroke that brightens to text-2 on hover. Checking fills the circle periwinkle in 150ms and draws the tick (ground-colored, 1.8px, round caps) in 220ms on the fast-out curve; unchecking erases it in 80ms. The circle scales to 0.88 on press. The row keeps its place for 700ms so the check reads, then collapses out in 160ms on the ease-in curve while its title steps to struck-through text-3.

### Running timer
Pinned to the bottom of the rail. Idle, it is a 34px dashed hairline button; running, it becomes a raised card with the task name at 12.5px text-2, the clock in 20px mono, the earned amount at 11.5px text-3, and a 28px round stop button in paper text that scales to 0.92 on press. It carries no accent.

## Do's and Don'ts

### Do:
- **Do** separate surfaces by tone (ground, rail, raised, raised-2) and 1px hairlines; reserve the float shadow for the palette, quick add, dialogs and toasts.
- **Do** keep periwinkle to selection, focus, the primary action and today markers.
- **Do** give every show one of the eight hues and show it as a dot, a 13% tinted chip or its render's progress bar wherever the show is named.
- **Do** pair every status color with its dot and label, in pipeline order.
- **Do** set frames, timecode, versions, durations, money and shot codes in JetBrains Mono with tabular figures and no tracking, and nothing else.
- **Do** enter in 150-250ms on cubic-bezier(0.16, 1, 0.3, 1), exit in half the time on cubic-bezier(0.7, 0, 0.84, 0), and glide moving indicators in 200ms on cubic-bezier(0.22, 1, 0.36, 1); keep the command palette instant.
- **Do** dim past, finished and omitted content by stepping its text to text-3, keeping it in place rather than hiding it.
- **Do** make every list of rows focusable with Up/Down and j/k, and every hover-revealed control visible on keyboard focus, with the 2px periwinkle focus ring.

### Don't:
- **Don't** use glows, decorative gradients, purple haze or colored shadows; the thesis rejects the generic dark SaaS look. The 135° hue stripe on calendar render blocks is the one patterned fill, and it encodes a render, not decoration.
- **Don't** use pure white for text or surfaces; paper text (#e6e7ea) is the ceiling so the app never glares beside a color-critical viewport.
- **Don't** use a status color for decoration, place a show hue on a status hue angle, or use periwinkle for a render state.
- **Don't** set headings in uppercase or letter-spaced caps, exceed 26px type, or build big-number summary tiles.
- **Don't** dim content with opacity, or let text fall below graphite text (#8b8f98) on the ground; that is the WCAG AA floor.
- **Don't** use springs or bounce, or add motion to the command palette or any action repeated dozens of times a day.
