# StyleKnight SketchPad — Handoff

_Last updated: December 19, 2026 · Live build: **110** (111 waiting for Steve's yes)_

**Live app (the one and only Home Screen address):** https://styleknight72.github.io/Sketchpad/
**Repo:** `Styleknight72/Sketchpad` · default branch `main` · served by GitHub Pages from the root of `main`.

SketchPad is a single-file drawing app (PWA): `index.html` (all HTML, CSS and JavaScript), `sw.js` (offline cache),
`manifest.webmanifest`, and icons. No build step, no dependencies.

---

## 1. How Steve works (read first)

- Steve is the owner. He is **not a coder** and does not want to do checks himself. **Checking is our job**: test everything
  ourselves and ask him only for things we truly can't do (for example, a real iPhone install).
- He dictates by voice, so some words get garbled ("SketchUp" meant SketchPad). Say what you guessed.
- Be plain and honest. Say when something falls short and fix it. No hooks or nudges at the end of replies.
- He keeps **one Home Screen icon**, made from the root address above. He updates it with the in-app **Refresh** button,
  which updates the app and restores his drawing.
- **No autosave.** He said: "If I want something, I'll save it."
- He gave **standing permission to merge** release PRs. If an automated safety check blocks a production merge, ask him for a plain yes.
- Original art only. A Hello Kitty sticker pack was **declined** (Sanrio's art). The Stickers pack is original StyleKnight art.

## 2. Release procedure (every build)

1. Branch: `git checkout -B experiment/vNN-short-name origin/main` (bring `tests/` and `.github/` along if missing).
2. Make the change in `index.html`.
3. **Bump the version in two places, and they must match:**
   - `<meta name="sketchpad-build" content="NN">` in `index.html`
   - `const BUILD=NN,` in `sw.js`
4. Add or extend a regression test in `tests/` for the new behaviour (measured numbers, not eyeballing).
5. Run every suite locally (Section 4). Also look at screenshots in both WebKit (iPhone engine) and Chromium.
6. Commit with the neutral identity (a privacy plugin blocks the account email):
   `git -c user.name="SketchPad Build" -c user.email="sketchpad-build@users.noreply.github.com" commit -m "..."`
   then push with `git -c push.negotiate=true push`.
7. Wait for the GitHub Actions run **"Experimental browser regression"** on the experiment branch to pass.
8. **Back up production first:** `git push origin origin/main:refs/heads/backup/production-build-<current>`
9. Create `release/production-build-NN` from `origin/main`, then copy in `index.html` and `sw.js` (plus any new asset files)
   from the experiment branch. Commit, push, open a PR to `main`, and merge it.
   - If the merge API answers **405 "Base branch was modified"** right after the PR is opened, nothing changed.
     Wait about 10 seconds and merge again.
10. About 90 seconds later, confirm the live `index.html` and `sw.js` are **byte-identical** to the release files.
    Then run the upgrade test (previous build → new build in WebKit). It must show "SketchPad updated to vNN. Your drawing was restored."
11. Tell Steve: **"NN is live"**, then what changed and how to use it, in plain words.

Backups exist for builds 63 and 77–98 (`backup/production-build-NN`). Old `preview/build-NN/` folders are from Builds 65–78 and no longer used.

## 3. Tests

All tests are in `tests/`:

| File | What it covers |
|---|---|
| `stability-regression.cjs` | 30 static checks, including that the meta build matches `sw.js` BUILD |
| `adaptive-dock-regression.cjs` | Toolbar (dock) slot math and presets |
| `adaptive-dock-browser.cjs` | Chromium + WebKit: portrait/landscape/tablet toolbar sizing, persistence, drawing, Undo/Redo, Refresh, reload |
| `toolbar-tidy-browser.cjs` | Chromium + WebKit: measured toolbar gaps, centred colour dot, Undo/Redo size and touch area, Eraser bar, own colour per tool, at 8 screen sizes |
| `color-tools-browser.cjs` | Chromium + WebKit: any-colour picker (touch, drag, typed code, Cancel), movable popup and picker, eyedropper on ink/photo/sticker/zoomed view, colour box editing |
| `paint-browser.cjs` | Chromium + WebKit: brush tools in menu/dock, taper widths, flat-brush thin/broad, opacity coat maths, undo/redo/eraser/stay-inside/rotation, eyedropper, Refresh, live-stroke speed and stability on a 2,000-point stroke, 300-stroke busy painting. `ENGINE=webkit` runs one engine |
| `status-bar-browser.cjs` | Chromium + WebKit: status bar position (under the paper, no overlap), every tool's text, selection name/size/turn/Locked, zoom, takes no touch, 5 screen sizes |
| `refresh-paint-race-browser.cjs` | Chromium + WebKit: Refresh with see-through paint when the restore finishes before the paint code loads (forced) |
| `coloring-page-browser.cjs` | Chromium + WebKit: Coloring Page menu/chooser, own PNG and JPG pages, fill areas measured against the shapes (shading not a border, 2 px gap holds, 30 px gap leaks), lines on top read from real screenshots in both modes, zoom, phone turned, stay inside with a brush, eyedropper, 18 decals above paint, undo/redo, Refresh; Chromium also Export PNG and Save/Open Project; motorcycle parts; no stale borders after a page change. Fixtures: `tests/fixtures-coloring-page.png/.jpg` |
| `performance-stability-browser.cjs` | Chromium + WebKit: about 45 checks covering every feature from Builds 68–99 (photos, ink cache, windows, handles, stickers, zoom, quick bar, install card, lines, snapping, splitting, curves, line Transform, coloring, Fill, colour button) |

Run them locally:
```
npm install --no-save playwright && npx playwright install chromium webkit
node tests/stability-regression.cjs && node tests/adaptive-dock-regression.cjs
node tests/adaptive-dock-browser.cjs && node tests/performance-stability-browser.cjs && node tests/toolbar-tidy-browser.cjs && node tests/color-tools-browser.cjs && node tests/paint-browser.cjs && node tests/status-bar-browser.cjs && node tests/refresh-paint-race-browser.cjs && node tests/coloring-page-browser.cjs
```
CI runs the same ten on every push to an `experiment/**` branch (`.github/workflows/experimental-browser-regression.yml`).

Test hooks the app exposes on `window` (for tests only): `skLineEnds`, `skCurves`, `skCurveCtrl`, `skLineJoints`, `skLineTool`,
`skSplitLines`, `skSetZoom`, `skView`, `skMakeEditable`, `skSmoothJoin`, `skPalette`, `skUseColor`, `skSharedColor`,
`skStayInside`, `skFillAt`, `skShowInstallGuide`, `skToolbarBalance`, `skShade`, `skDropper`, `skColorPop`, `skPaint`, `skSelection`, `skStatusBar`, `skPages`, `skAddPage`, `skRemovePages`, `skSyncPages`, `skPageChooser`, `skDecals`, `skAddDecal`, `skDrawPages`, `skPageMask`.

## 4. Code map (inside `index.html`)

- **First script (globals):** `strokes`, `paint(s,ctx)`, ink `render()` with an incremental ink cache, `current`, `pointer`, `erase`,
  `drawTool`, `point(e)`, `resize()`. Ink resolution is boosted while zoomed (`skQuality`, capped at 8 MP).
- **Main IIFE:** `items` (objects), `select()`, `setmode('draw'|'object')`, `art(o)`, `group(name)` windows, the Tools menu, and the dock.
- **Item kinds:** 0 aquarium · 1 bucket · 2 air pump · 4 PVC pipe · 5 elbow · 6 tee · 7 valve · 8 sponge filter · 9 water pump · 10 photo ·
  11 text · 12/13 manifolds · 14 bucket cutaway · 15 Smart Water · 16 primitive · 17 media bucket · 18 PVC reducer · 19 sticker.
  Hoses have `kind===undefined`. Items are boxes: `x,y` is the centre, `w,h` the size, `a` the rotation in degrees.
- **Lines, arrows and curves** are kind 16 with `shape:'line'|'arrow'`. The straight ends sit at ±0.46·w along the item's axis.
  A curve stores `bend:{c1:[u,v],c2:[u,v]}` (u = 0–1 along the line, v = pixels to the side). Helpers: `lineEnds`, `curveCtrl`,
  `setCurve`, `splitLineAt`, `polyCross`, `endSnap`, `onLineSnap`. Options: `outline`, `outlineWidth`, `dash`, `startHead`.
- **Fill:** a stroke with `tool:'fill'` and `fill:{W,H,r}`, rows of spans on a 2× grid, drawn with `destination-over` so it sits under the lines.
  "Stay inside the lines" adds `clip` (same format) to a stroke.
- **Colour:** each tool keeps its own ink colour by default (Build 100; `sk-shared-color-v2` = `on` shares one colour). The Eraser has no colour.
  Do not extend the Undo/Redo touch area downward: browsers retarget a tap on the separator to the nearest button (the dock test catches it).
  There is a toolbar colour button (`#sk-color-chip`) with a popup,
  and the Colors window (64 editable swatches).
- **Never rely on a hidden `<input type=color>` and `.click()`** to open the phone's colour picker: it did not open on Steve's iPhone. Use `window.skShade.open(color,{done,cancel})`.
- **Paint plan (Steve, Dec 18 2026: "do the best we can without skipping any steps").** One tested build per step:
  1. done in 102-103: opacity, Round/Flat brush, own sizes, Dry brush, Brush settings. 2. Airbrush (soft edge). 3. A paint sheet under the ink lines (touches stroke storage, undo, eraser, Refresh: the riskiest step). 4. Watercolour that builds up. 5. Blend/smudge, shipped only if it meets a speed limit in the tests.
  Adding a paint tool: add it to `inkColors`, `penNames`, `penIds`, the tool button list and its glyph, the Tools menu section and `instrumentByName`, the size multiplier in `c.onpointerdown`, and `PAINT`/`stamps` in the Build 102 script. Keep "settled" stamps truly unchangeable (the test checks), keep `draw(from,to)` in fixed groups of `BATCH`, and give each tool a `trace()` that is one same-wound shape (no separate outline stroke), so a stroke of up to `DIRECT` stamps is filled once with no spare sheet. That single fill is what keeps Undo fast: repainting 301 paint strokes went from 239 ms to 14 ms in Chromium. Dry hairs are drawn as one outline per unbroken run (`ribbon()`), not a quad per step: 0.2 ms a stroke instead of 1 ms. A hair's load may depend only on distance along the stroke, never on the stroke's final length.
  Speed facts measured in 102 (Playwright, 430x932): a frame of a 2,000-point brush stroke costs about 1-1.6 ms in Chromium and 4-5 ms in WebKit; repainting the whole stroke costs 14-37 ms in Chromium. Playwright's WebKit can differ by one edge pixel between repaints of many see-through coats; the paint test's tolerance is written around that measurement.
- **Layer order depends on the mode:** `setmode('draw')` puts `#pad` (ink) above `#objects`; object mode puts `#objects` above. Anything that composes a picture of the paper must check, as the eyedropper does. `html.sk-draw-mode` is set while a drawing tool is in hand.
- **Open questions (not fixed, not reproducible in the test engines):** the navy band at the bottom of Steve's iPhone screen: his Build 106 screenshot showed the paper ending where it did in 105 and the status bar filling the band, so the band was inside the page (not the phone opening the app short, as first guessed). The bar now reads as the top of that strip. Actions diagnostics print screen size, innerHeight and the gap if it needs measuring again. Tapping empty paper in Select / Move does not deselect (by design or oversight, unconfirmed). A dry Flat brush stroke can show a small notch at its starting corner.
- **Later scripts** (near the end of the file): pinch zoom, install card, Fill/Stay-inside, colour button, then the brand theme `<style>`.
- **Saved settings (localStorage):** `sk-current-tools-v1`, `sk-current-tools-recency-v1`, `sk-current-tool-last-v1`,
  `sk-drawing-preferences-v1`, `sk-palette-v1`, `sk-recent-colors-v1`, `sk-shared-color-v1`, `sk-stay-inside-v1`, `sk-line-split-v1`,
  `sk-tools-menu-pos-v1`, `sk-install-dismissed-v1`, `sk-portrait-inset-v1`, `sk-flight-v1`. Refresh checkpoints use `sk-refresh-recovery-v1:`.

## 5. What each recent build did

| Build | Change |
|---|---|
| 77–78 | Stable base; restore message waits until after paint |
| 79 | Edge to edge (portrait keeps the top; landscape about 1/8 in margin) |
| 80–81 | PVC reducer in Equipment; Transform/Layers switch to object mode |
| 82–84 | Layer thumbnails; Windows-style selection handles that scale with the item |
| 85 | Original Stickers pack (Tools → Create → Stickers) |
| 86 | Navy/silver StyleKnight theme matching the app icon |
| 87 | Tools menu can be dragged by its title bar (double-tap to reset) |
| 88 | Pinch to zoom 100–500% with a Reset pill |
| 89 | Quick action bar on a selected item: Copy, Delete, Flip, Front, Lock (+ Points from 95) |
| 90 | Install guide card for people opening the link in a browser; StyleKnight icons in the manifest |
| 91 | Line and Arrow tools (45° snap); Tools menu always opens at the top |
| 92 | Line ends snap together; end handles follow the finger |
| 93 | A new line splits the lines it crosses or ends on (switch in the Drawing window) |
| 94 | Join dots (filled = join, ring = free end) and a split pulse |
| 95 | Curves: Curve tool, bend and control handles, curve splitting; connection points and **Points** on primitives |
| 96 | Line-aware Transform: colour, thickness, length, bend, Even out, Smooth join, dashes, arrowheads, Reverse |
| 97 | Crayon, Colored pencil, Colors window (64 editable swatches + recent) |
| 98 | Fill tool (closes small gaps; refill replaces) and Stay inside the lines |
| 99 | One shared colour for all tools; colour button on the toolbar; tighter portrait toolbar spacing so 5 tool slots remain |
| 100 | Toolbar tidy: Undo/Redo the same size as the other buttons (toolbar is 16 pt shorter), even spacing with the colour dot centred in portrait, no colour bar on the Eraser; **each tool keeps its own colour by default** (shared colour is now the option, key `sk-shared-color-v2`) |
| 101 | SketchPad's own any-colour picker (`#sk-shade`, `window.skShade`) replaces the hidden system colour inputs, which did not open on Steve's iPhone; colour popup has a title bar and can be dragged (`sk-color-pop-pos-v1`); **Eyedropper** in the colour popup picks the visible colour from ink, shapes, stickers and photos (`window.skDropper`) |
| 102 | **Paint, step 1.** Round brush (`brush`) and Flat brush (`flatbrush`) with **Paint opacity** 5-100% per brush (`sk-paint-opacity-v1`, slider in the Colors box and Drawing window). A stroke may carry `alpha`. `paint()` is wrapped for these tools: opaque shape on a spare sheet, laid down once at the stroke's opacity (one even coat per stroke; separate strokes build up). While drawing, only the moving end is repainted (`window.skPaint`) |
| 103 | **Brushes that look and handle like brushes** (Steve, Dec 18: "looks like I'm writing with a pencil or pen", and he looked for brush thickness under Transform). Each brush owns its Size (defaults 14 and 12; pens keep theirs, `penSize`); **Dry brush** 0-100% lays the stroke as hairs that run short of paint (`s.dry`); a **Brush settings** block (Size, Paint opacity, Dry brush, sample stroke) shows in the Colors box, Drawing window and Transform window while a brush is in hand. Settings key `sk-paint-settings-v1`. Also fixes the Flat brush's side directions (102 drew its edge slightly rough) |
| 104 | Two fixes. The eyedropper now follows the on-screen stacking (ink is above shapes/photos in draw mode, below them in Select / Move; before, shapes always won, so ink drawn over a photo could not be picked). Transform's line controls (`#sk-line-controls`) show only for a selected line and are put away while a drawing tool is in hand (an inline `display:grid` had kept them always visible) |
| 105 | **Brush and Transform work together** (Steve, Dec 18: "not working seamlessly"). Opening Transform used to switch to Select / Move, so the brush stopped painting while its settings still showed, and Transform took the brush's toolbar slot. Now a brush is "in hand" only in drawing mode (`skPaint.inHand()`, `html.sk-brush-in-hand`); opening Transform with a brush in hand stays in drawing mode, keeps the brush on the toolbar, and shows only Brush settings plus Select / Move; Select / Move puts the brush down everywhere |
| 106 | **Status bar** (`#sk-statusbar`, Steve, Dec 18: use the bottom blue area to show the active tool and what's selected). One line under the paper: tool, colour dot, size (thickness for line tools), a brush's opacity and dryness, "Inside the lines"; in Select / Move the selection's name, size or length, turn, Locked; zoom on the right. Report only, `pointer-events:none`. Listens for `sk-status` (fired by the object layer's render/select, zoom, brush settings, Stay inside) and `sk-drawing-state`. New hook `window.skSelection()`. Diagnostics now include screen size and the bottom-gap measurement. Also: the dry Flat brush's hair load is squared, so it streaks as clearly as the Round brush (it was covering about 90% at Dry 80%; now about 75%); the paint test measures dryness at five stroke positions. **Bug fix (present in 102-105):** Refresh restores the drawing in an async step that can finish before the Build 102 paint script runs; the pen painter then drew the brush strokes solid and the ink cache kept that picture. The paint script now drops the cache and redraws when it loads (`inkCacheList=null;render()`). `tests/refresh-paint-race-browser.cjs` forces that order (a 1 s hold before the paint script, status bar removed) and fails without the fix |
| 107 | **Coloring Page and Dual Velocity decals** (Steve, Dec 18). Tools menu > Create > **Coloring Page** opens a chooser: the built-in **Motorcycle** (`coloring/motorcycle.png`, Steve's page, 16-level greyscale, 111 KB), **Choose your own picture** (`#sk-page-file`, PNG/JPG), **Remove**. A page is a locked photo item `page:true` with its place kept as a share of the paper (`fx,fy,fw,fh`; `skSyncPages` keeps it fitted when the paper changes shape, the way ink is stretched). It is not drawn in `#objects`; `#sk-page-lines` (z 3, `mix-blend-mode:multiply`) shows it above the paint in both modes. Fill / Stay inside read its dark pixels (luminance < 110) as borders (`skPageMask`). **Decals**: 18 designs cut from Steve's DV sheet (`coloring/decals/*.png`, transparent), in a Decals section of the Stickers window; a decal is a photo item `decal:true` drawn in `#sk-decals` (z 4, above paint and page lines); it starts at a fifth of the page's width on a colouring page. Eyedropper and Export PNG draw page lines (multiply) and decals on top (`skDrawPages`). All picture files are in the service worker's install list (one missing file stops the offline install). **Fixes:** Fill could use the borders of a page that had just been replaced (the border map was rebuilt while a tap waited; flaw since 98, `ensure()` now waits for a fresh map); windows are capped to the space under the toolbar and scroll; Size is at the top of the Drawing window; tick-box rows (`.sk-check-row`) keep the box beside its words; "Ink pen" renamed Calligraphy pen everywhere; Add Photo uses the Tools menu text size |
| 108 | **The paper takes the colouring page's shape** (Steve, Dec 19: the motorcycle, loaded upright, came out squashed after turning the phone to landscape). In Build 107 the page stretched with the paper so its paint stayed inside the lines, but that squashed the drawing (measured 7.76 wide-to-high instead of 1.5). Now, while a page is on the paper, `#stage` is sized to the page's own shape (`o.ar`, width/height), as large as the space between the toolbar and the status bar allows, on whole pixels, centred (script before `#sk-brand-theme`, `window.skPaperFit`, `window.skPaperShape`, class `sk-page-paper`). Ink is kept as shares of the paper, so when the paper grows or shrinks it stays on its part of the page. Pictures, decals and stickers (kinds 10 and 19) carry `pw`, the paper width their numbers belong to; `skSyncPages` scales them when the paper width changes, also for Undo/Redo steps saved at another size. A page from Build 107 (no `ar`) gets its shape from its own picture. Automatic fitting makes no Undo step: `window.skQuiet` and `runHistoryCommand` keep the step on record in line with the fit (before, turning the phone with a page added an Undo step, and Undo after turning could not get past it). Remove gives the whole screen back. Known: paint made on a Build 107 colouring page before this update does not line up after it (that paint was made on the squashed shape); a drawing already on the paper when a page is added follows the paper's new shape. Tests: `tests/page-shape-browser.cjs` (new, in CI); `coloring-page-browser.cjs` re-reads where the paper sits, and its eyedropper-on-decal check is judged point by point (20 of 25) instead of an average that swung with the paper's position.  Release note: the first merge (PR 67) carried a local `node_modules` link by mistake and GitHub Pages refused to build; PR 68 removed it and `.gitignore` now ignores `node_modules`. Check `git ls-files -s` for mode 120000 before a release. |
| 109 | **The toolbar and status bar agree on what is in hand** (Steve, Dec 19: status said Flat brush, he believed it wasn't). Measured: the status bar was right (the next stroke was the Flat brush), but the toolbar could not show it — his Drawing button copied the Flat brush picture next to the Flat brush's own button (two identical buttons), and the lit button was the Actions window, so nothing marked the tool in hand. Now: the Drawing button shows its own window picture whenever the tool in hand has a button of its own (`shown` in `syncDrawingDock`); the button of the tool in hand carries `data-in-hand` and keeps a blue ring while a window's button is lit; the status bar shows the open window(s) on the right (`window.skOpenWindows`, `.win`), only when the tool's details fit in full. Test: `tests/status-truth-browser.cjs` (new, in CI). |
| 110 | **One lit button: what is in hand** (Steve, Dec 19 5:22 pm: two buttons lit — the Drawing window's and the Flat brush — but the status bar describes one). Lighting is now `data-lit`, set by `syncLit()` after every toolbar sync: the tool in hand while drawing; in Select / Move the Transform button (else the last-used non-window button). A window's button never lights up (the old `button[aria-expanded=true]` glow now skips toolbar slots); it gets a small blue dot (`data-window-open`) while its window is open, the Drawing button included. Also fixed: the status bar's open-window note was shown while the tool details were cut short ('Dry …') — the fit check now measures the whole tool area. Test: `status-truth-browser.cjs` extended with Steve's exact case. Flaky check seen once: online run 50548404126, `color-tools-browser.cjs` WebKit, the photo eyedropper tap landed on an unnamed BUTTON covering the photo; passed on rerun and never failed locally — find which button. |
| 111 | **Tools menu keeps a manageable size; its corner is always reachable** (Steve, Dec 19 7:10 pm: dragged up it stretched very long; dragged down it ran under the status bar and its corner could not be reached). Before: the menu's height was 'from its top to the bottom of the screen' and it had no size handle. Now `position()` keeps a fixed height while it moves (moving only stops at the toolbar and above the status bar); until sized it opens at its natural height, at most 60% of the space. Two handles outside the scrolling list (`#sk-master-grip-s` bottom edge = height, `#sk-master-grip-c` corner = width and height; min 220 x 160), size kept in `sk-tools-menu-size-v1`; double-tap the title resets size and place. Test: `tests/tools-menu-size-browser.cjs` (new, in CI). |

## 6. Known limits (intended, told to Steve)

- Fill: photos are not outlines; a primitive with a fill colour counts as solid; crayon/pencil/highlighter/fill marks are colouring, not outlines.
- Freehand pen ink cannot be split or bent. Only Line/Arrow/Curve items can.
- **Points** on a shape drops its fill (lines have no fill); outline colour and thickness are kept.
- On narrow phones (375–390 pt wide) the toolbar shows 4 tool slots; Steve's phone (430) shows 5.
- Apple does not allow one-tap install of a website; the install card shows the steps. A real App Store app would need an Apple Developer account.

## 7. Recommended next steps

1. **Cleanup/stabilization build (recommended next, before new features):**
   - The Tools menu has 13+ drawing instruments. Group them (Pens · Coloring · Lines) or make the menu more compact.
   - Add a built-in **"How to"** page: Points, Smooth join, Stay inside the lines and Fill are not discoverable for new users.
   - Stress test a busy drawing (many fills, curves and items) for speed on iPhone.
2. Labels and measurements on parts (a tag that moves with the part).
3. Select several items at once (box select; move, copy and delete together).
4. Grid on/off with alignment guides.
5. Share to Photos/Messages and PDF export.
6. Optional: a private "My stickers" import (Steve's own images, kept on his phone only).
