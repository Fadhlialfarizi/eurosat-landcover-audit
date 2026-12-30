# Changelog

All notable changes to the **EuroSAT Satellite Land-Cover Audit** web application are documented here.

## Phase C — "Atlas Berwarna" Visual Overhaul (`?v=6`)

- **Dynamic Editorial Typography:** Upgraded from `Newsreader` / `IBM Plex Sans` / `IBM Plex Mono` to expressive variable **`Fraunces`** (`opsz, SOFT=50, WONK=1` on display headings, brand, and verdict numerals), **`Plus Jakarta Sans`** (UI, buttons, tabs, body copy), and **`JetBrains Mono`** (strictly for numbers, IDs, coordinates, and figure captions).
- **Vivid 10-Class CVD-Safe Cartographic Palette:** Elevated `--cls-0`..`--cls-9` (plus `--cls-0-soft`..`--cls-9-soft`) in both Light (`#F4F0E6` paper) and Dark (`#101915` forest ink) modes so every EuroSAT land-cover class has a rich, unmistakable, color-coded identity.
- **Interactive 10-Class Color Key Strip (`#atlas-class-strip`):** Added a clickable 10-class legend strip inside **Overview** displaying each class's color swatch and exact test support count (`n`) from JSON; clicking any chip jumps straight into **Samples** filtered to that class.
- **Consistent Cross-View Class Coding:** Applied the exact same `--cls-{idx}` color language across the **Hero 8×5 mosaic** (`3px` bottom indicator bars + live caption swatch), **Per-Class chart** (rounded swatch rects + `rx="3"` F1 bars), **Confusion Matrix** (top mix-up chips, row/column headers, Selected Pair), **Samples Gallery & Grad-CAM Inspector** (left card borders, inspector badges, probability bars), **Guess First mini-game** (color-coded choice buttons), and **Weather 3 small multiples** (`var(--cls-8)` fog, `var(--cls-4)` darkness, `var(--signal-mark)` noise).
- **Tidy Tactile Shapes:** Introduced cohesive radius tokens (`--radius-tile: 4px`, `--radius-sm: 6px`, `--radius-md: 10px`), subtle matte card elevation (`--shadow-card`), framed 3-card Verdict strip with colored top accent bars, and bumped cache-busting query params to `?v=6`.

## Phase B.2 — Focused 5-Tab Observatory Re-Architecture

- **Eliminated 6,000px Vertical Scroll Wall:** Re-architected the Survey Plate into **5 focused workspaces** (`Overview`, `Errors`, `Samples`, `Trust & Weather`, `Limits`) with WAI-ARIA tabs (`role="tablist"`, `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard nav), a slim underline active tab indicator, and a scrollable row-2 tab rail on mobile (`<= 860px`).
- **Removed Duplication & Empty Gutters:** Eliminated the redundant `#kpi-strip` duplicating the Verdict numbers, removed the redundant `#scroll-progress` bar, and replaced the wasted 25% empty right marginalia gutter with compact full-width horizontal context bars so charts breathe at full width.
- **Sub-View Workspaces:** Added clean 2-mode sub-switchers inside **Samples** (`Audit Gallery & Grad-CAM` vs. dedicated centered `Guess First: You vs. AI` arena) and **Trust & Weather** (`Confidence & Safety Net` vs. 2-tier full-width `Weather & Noise Stress Test` with enlarged `360×264` viewBox 3-panel small multiples).
- **Enhanced Specimen Inspector & Theme Icon:** Added a large crisp `64×64` active specimen preview + `Inspect AI focus` jump inside the Confusion Matrix Selected Pair panel, added hero quick-action CTAs (`Explore 49 mistakes →`, `Try Guess First →`), and corrected the theme button mental model (Moon icon shown in Light mode; Sun icon shown in Dark mode).
- **Full Deep-Link Support:** All legacy and new URL hashes route directly into their workspace and sub-view (`#overview`, `#per-class-panel`, `#confusion?pair=...`, `#gallery?tile=...`, `#guess-game`, `#calibration`, `#conformal-panel`, `#stress`, `#methodology`). Cache-busting query params bumped to `?v=5`.

## Phase B — "The Survey Plate" Visual Redesign

- **Palette & Dark Mode:** Replaced monochrome gray theme with warm paper (`#F3F0E8`), deep forest ink (`#14231C`), survey orange (`#C74118` / `#D2491F`), muted field green (`#2F6B4F`), and 10 CVD-safe earth-toned land-cover tokens (`--cls-0`..`--cls-9`). Added persistent light/dark theme toggle (`#theme-toggle`, `localStorage('eurosat-survey-theme')`, `<meta name="theme-color">`, SVG `hidden` attribute toggling).
- **Typography Discipline:** Adopted three distinct roles — `Newsreader` serif for display headings and verdict numerals, `IBM Plex Sans` for UI copy/buttons/paragraphs, and `IBM Plex Mono` strictly for numbers, IDs, coordinates, section numbers (`01 Errors`–`05 Limits`), and figure captions.
- **Navigation & Scroll Progress:** Slim hairline topbar with thin underline active states and live rAF-throttled `#scroll-progress` indicator.
- **Hero 8×5 Sentinel-2 Mosaic (`#hero-sat-grid`):** Replaced the 6-tile preview with a deterministic 40-tile Sentinel-2 plate (4 tiles per class across all 10 classes, 31 correct + 9 real mistakes interspersed across rows) with pixelated native `64×64` rendering, live hover/focus `#hero-mosaic-caption` readout, and click-to-inspect jump to `#gallery?tile=<id>`.
- **Verdict Strip:** Rendered the 3 top takeaways inside `#verdict-grid` with large `Newsreader` serif numerals (`98.79%`, `0.45%`, `11.1%` dynamically derived from `docs/data/*.json`, localized with Indonesian decimal commas in `id` mode) separated by crisp hairlines without nested cards.
- **Charts & Small Multiples (`docs/js/charts.js`):**
  - Removed gradients, drop shadows, and rounded bar corners across all SVG charts.
  - Per-class chart now encodes F1 bars using earth-toned land-cover tokens paired with direct labels, `(n=...)`, Precision dots, Recall open rings, and 95% Wilson CI whiskers.
  - Reliability diagram adds a lightly shaded gap polygon (`opacity: 0.14`) between the active curve and the ideal diagonal line, plus a direct callout pointing to the largest calibration gap bin (exact pp, confidence, accuracy, and `n`).
  - Weather stress test upgraded to 3 side-by-side small multiples (`Fog / Haze`, `Darkness`, `Static Noise`) sharing one common Y-axis, fine dotted clean baseline (`S0`), computed `<50% at S{s}` annotations (`S2` fog, `S3` darkness, `S1` noise), synced live severity hairline/ring marker, and click-to-jump interaction synced to `#stress-slider`.
- **Confusion Matrix & Specimen Plates (`matrix.js`, `gallery.js`, `guess.js`):** Paper-colored zero cells with blank visuals (preserving full `aria-label`), light `--field` diagonals, `--signal-mark` error scaling, `2px solid var(--ink)` selection outline, full unclipped row labels, and roving-tabindex keyboard arrow navigation (`ArrowUp/Down/Left/Right`, `Home`, `End`). Updated gallery and guess inspector captions to mono specimen-plate format without `.mono` on buttons or headings.
- **Bilingual Keys & Cache Bust:** Added EN/ID keys for section numbers (`sec_num_01`–`05`), `mosaic_caption_default`, `mosaic_caption_tile`, `theme_to_dark`, `theme_to_light`, `weather_below_50`, and `stress_baseline_ref`, maintaining full EN/ID parity.

## Phase A — Content Clarity, Interactivity & Native 64×64 Assets

*(Committed locally at `7a8eebe`)*

- **3-Layer Explanation Flow:** Added the 3-takeaway Verdict block and concise two-line "What you are looking at / What to notice" intros across all major sections.
- **Interactive Modules:** Added **Guess First** mini-game (`guess.js`), live Weather severity slider synced to the chart and degraded tile preview, plain-language Trust calibration sentence, and clickable glossary `?` popovers (`glossary.js`) with viewport clamping and `Escape` dismissal.
- **Confusion Matrix Improvements:** Prioritized ranked top-mix-up chips, added physical plausibility explanations, unclipped labels, caption legend, and multi-example stepper across exported ResNet18 error tiles.
- **Rigorous Context & Caveats:** Added Europe-only saturation caveat, Indonesia feasibility requirements panel, 95% Wilson CI whiskers/tooltips with small-`n` flags, repository/notebook links, deep linking (`#confusion?pair=...`, `#gallery?tile=...`), and copy-link controls.
- **Native Assets & Localization:** Exported crisp native `64×64` WebP tiles, enforced full EN/ID parity with Indonesian decimal comma formatting (`fmtPct` / `fmtNum`), and replaced `IntersectionObserver` scroll-spy with a deterministic rAF-throttled scroll/resize listener. Verified with `14/14` `pytest` tests, `7/7` `node --check` checks, and headless Chrome CDP inspection at `1280×800` desktop and `360×780` mobile.
