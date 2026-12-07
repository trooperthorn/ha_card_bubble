# Decisions

Dated decisions for this fork, with the alternative considered and why.

## 2026-10-11: a patch fork that takes every upstream release

The dashboards this fork serves use about 95 Bubble cards, including about 40
pop-ups, on wall tablets that cold-start the Home Assistant frontend often. At
upstream v3.4.1 the card is one eager 1,073,092 byte file (about 259 KB gzipped),
and every client parses all of it at startup, including the visual editor, the
module store, and the module editor that only an admin with the editor open uses.
v3.0.0 was 472,812 bytes; the growth is first-party code, not dependencies.

Upstream pull request Clooos/Bubble-Card#2613 splits the bundle, but it has merge
conflicts and the maintainer's only reply argues the cost is paid once because the
file is cached. Caching removes the download, not the parse and compile work on
every cold start, which is the cost that matters on the tablets.

The fork is upstream's tree plus a small patch set. Each upstream release is
merged into `main` through a PR landed with a merge commit (see `operations.md`),
because `main` is protected against force pushes and a squash would drop upstream's
ancestry. Rejected: a divergent fork that refactors freely, which could not keep up
with upstream's release rate; and waiting for #2613, which has no review.

## 2026-10-11: no `bubble-card.js` release asset; HACS installs the dist folder

HACS installs a plugin from release assets only when an asset has exactly the
`hacs.json` filename (`repositories/plugin.py`, `update_filenames`). Otherwise it
downloads every file directly under `dist/` at the tag. Bubble Card already ships
63 locale dictionaries next to the bundle, and the fork adds lazily loaded chunks,
so a single-file asset would install a card that cannot load its other files.
Releases therefore carried only a `SHA256SUMS` asset listing every shipped file, and
CI fails when the committed `dist/` differs from a fresh build or holds a file the
build did not produce. **Superseded the same day; see "releases have no assets"
below: the `SHA256SUMS` asset alone made HACS skip `dist/`.**

## 2026-10-11: the fork version lives in package.json; the card keeps upstream's

Fork releases use the house CalVer (`vYYYY.MM.DD.N`), written by
`scripts/set_version.py` into `package.json`, whose `version` upstream leaves at
`0.0.0`, so the line never conflicts on an upstream sync. `src/var/version.js` keeps
upstream's version string: the card uses it in the console banner and as the
cache key and cache-busting query for its locale dictionaries, so it should change
exactly when upstream's code does. The module store compares module versions, not
the card's, so it is unaffected either way.

## 2026-10-11: line endings are pinned to LF

On a Windows checkout with `core.autocrlf`, the CSS files that webpack inlines as
raw strings picked up carriage returns, and a fresh build was 1,085,142 bytes
instead of upstream's 1,073,092. With `.gitattributes` pinning LF, the build
reproduces upstream's committed `dist/bubble-card.js` byte for byte, which the
dist-in-sync check depends on.

## 2026-10-11: Dependabot watches GitHub Actions only

`package.json` and `package-lock.json` belong to upstream. Fork-side npm bumps
would conflict on every upstream sync and drift the build from upstream's, so npm updates
arrive with upstream releases. The fork's own workflow actions are pinned by SHA
and kept current by Dependabot.

## 2026-10-11: the editor loads on demand

`src/bubble-card.js` imported the visual editor at the top of the file, only for
its side effect of registering `bubble-card-editor`, so every client parsed the
editor, the module store, and the module editor at startup. The import now
happens inside `getConfigElement()`, through a shared loader in
`src/editor/load-editor.js`. Home Assistant awaits an async `getConfigElement()`
(`hui-element-editor.ts` in home-assistant/frontend), and Mushroom uses the same
pattern. Measured with `npm run dist`:

| File | Raw bytes | gzip -9 |
|---|---|---|
| `bubble-card.js` at upstream v3.4.1 | 1,073,092 | 259,325 |
| `bubble-card.js` with this patch | 736,165 | 192,158 |
| `bubble-card-chunk-editor.<hash>.js` (loaded when an editor opens) | 339,575 | 70,228 |

The nested-card actions inside a pop-up in dashboard edit mode
(`src/cards/pop-up/cards/editor/helpers.js`) create a transient
`bubble-card-editor` bridge and gave up with a console warning when the element
was not registered. They now load the editor once and retry. When an opener
already exists they still open synchronously, so upstream's tests for that
path pass unchanged; `helpers.lazy-editor.test.js` covers the new path.

Webpack now emits ES modules (`output.module`), so the chunk is fetched with
`import()` relative to the entry's own URL, which is `/hacsfiles/<repo>/`; the
dashboard already loads the resource as `type: module`. Chunk names carry a
content hash, because Home Assistant serves `/hacsfiles` with a 31-day cache and
`?hacstag` only busts the entry file. Upstream PR #2613 names chunks by the
upstream version instead, which would go stale here: a fork patch can change a
chunk without upstream's version changing.

Verified in a browser against the built `dist/` served from
`/hacsfiles/ha_card_bubble/`: at load only `bubble-card` is registered;
`getConfigElement()` fetched the chunk from the same folder, registered
`bubble-card-editor`, and returned the editor element, with no console errors.
Not yet verified on a live Home Assistant dashboard.

Rejected: carrying all of #2613 at once. It also defers js-yaml and most of the
English dictionary, but it was written against v3.3.0, conflicts with v3.4.1,
and touches about 20 files; the editor split alone is most of its saving in
three upstream files.

## 2026-10-11: CodeQL scans src, npm audit covers runtime dependencies

CodeQL analyzed the committed `dist/` files too, so moving the editor into its own
chunk raised five "new" alerts that were the same upstream editor code already in
`bubble-card.js`, at minified locations nobody can review. CodeQL now ignores
`dist/` and `node_modules/` (`.github/codeql/codeql-config.yml`) and reports on
`src/`, where findings point at readable code. Findings in upstream code are
triaged in `docs/backlog.md` rather than patched blindly, since every fork change
is carried across upstream syncs.

`npm audit` runs with `--omit=dev`. The only runtime dependencies, `lit` and
`js-yaml`, are what ships in the bundle; the moderate advisories it reported on
2026-10-11 were in `@babel/core` (under `jest-snapshot`) and
`baseline-browser-mapping`, test and build tooling in upstream's lockfile that
never reaches a client. Bumping them here would put the lockfile in conflict with
every upstream sync. They still run in CI, so they remain a supply-chain exposure
of the build itself; that is accepted and revisited when upstream updates them.

## 2026-10-11: ha-formfield is replaced at build time, not in the templates

Home Assistant's frontend removed `ha-formfield` in home-assistant/frontend#54200
(merged 2026-10-09; present in 20260930.2, absent on `dev`), so it first
disappears with Home Assistant 2026.11. Bubble Card's editors use it 118 times in
14 files. Without it the tag becomes an unknown inline element: labels passed as
`label="..."` vanish, the separate label element drops below its switch, and
clicking a label stops toggling the switch. Dashboards are unaffected; it is all
editor and migration-dialog code.

The fork ships `bubble-formfield` (`src/fork/bubble-formfield.js`), a plain-DOM
element that reproduces `ha-formfield` at 20260930.2: a centered row with a gap,
the `label` property or `label` slot, and a label click that toggles the slotted
control. `build/formfield-loader.cjs` renames the tag in every source module and
stylesheet as webpack bundles them, and leaves the `--ha-formfield-*` custom
properties alone so theme overrides still apply. CI fails if the tag reaches
`dist/`.

Rejected:
- Editing the 59 templates to put the label inside `ha-switch`, which is how the
  frontend itself migrated. Both 20260930.2 and `dev` build `ha-switch` on the
  Web Awesome switch, so it would work, but it rewrites 14 upstream files that
  upstream must change for the same reason, so every sync would conflict.
- Registering a polyfill under the name `ha-formfield`. On 2026.10 the frontend
  registers that name lazily; a fork registration that wins the race makes the
  frontend's own `customElements.define` throw.

When upstream migrates off `ha-formfield`, the loader finds nothing to rename and
the element goes unused; both can then be deleted.

Verified with unit tests for the rename and the label click, and in a browser
against the built `dist/`: `bubble-formfield` registered with `ha-formfield`
absent, attribute and property labels render, a label click toggles the
control, and a separate label element stays on the control's row. Not yet
verified inside the real editor on Home Assistant 2026.11.

## 2026-10-11: stylesheets are minified at build time, conservatively

Webpack inlines the 19 stylesheets under `src/` as raw strings (169,291 bytes of
source), so their comments and indentation shipped to every client.
`build/css-minify-loader.cjs` drops comments and collapses whitespace, and
removes it entirely only next to `{`, `}`, and `;`. It copies quoted strings and
backslash escapes untouched and never rewrites values or merges rules.

A first version also removed the space after commas. Parsing every stylesheet
before and after in a browser showed that this changed the text of `var()`
fallbacks and custom property values, which browsers keep as written (for
example `--rgb-primary-color: 3, 169, 244` became `3,169,244`); anything that
reads such a value as a string would have seen it change, so commas keep their
spacing. With that, all 826 rules in the 19 files serialize identically before
and after, once runs of whitespace are treated as one space (two multi-line
`var()` and `linear-gradient()` values differ only in collapsed indentation).

| File | Before | After | gzip before | gzip after |
|---|---|---|---|---|
| `bubble-card.js` | 738,369 | 696,988 | 192,803 | 180,977 |
| editor chunk | 339,870 | 332,576 | 70,219 | 69,418 |

Rejected: lightningcss or csso, which the research measured at about 14 KB more
raw saving. Either is a dependency in upstream's `package.json` and lockfile, and
every upstream sync would conflict on them.

## 2026-10-11: releases have no assets (correction)

The asset decision above read only half of HACS. `update_filenames` does pick the
`dist/` folder when no asset is named `bubble-card.js`, but the download itself goes
through `gather_files_to_download` (HACS `repositories/base.py`): when
`should_try_releases` is true, which it is for any plugin installed from a tagged
release, and that release has **any** assets, HACS downloads those assets and
returns without looking at `dist/`. v2026.10.11.2 therefore installed exactly one
file, `SHA256SUMS`, into `/hacsfiles/ha_card_bubble/`; the dashboard resource
pointed at a `bubble-card.js` that did not exist, and every Bubble card showed
"Configuration error". Earlier verification served `dist/` directly and never went
through a HACS download, so it could not catch this.

Releases now have no assets, as upstream's do. The `SHA256SUMS` list of every file
in `dist/` goes into the release notes, and the Release workflow fails if the
release ends up with any asset. The `SHA256SUMS` asset was removed from
v2026.10.11.1 and v2026.10.11.2 and their checksums moved into the notes, so a
HACS "Redownload" of v2026.10.11.2 installs the full folder.

## 2026-10-11: entity text is escaped before the scrolling text writes it

`tools/text-scrolling.js` writes every name, state line, media title, and
calendar event through `setHtml()`, which assigns `innerHTML`. Upstream already
escapes template results there (`resolveTemplate(..., html = true)`, with the
comment that a rendered value "is entity data rather than something the
dashboard author typed"), but raw entity text took the same path unescaped:
`getName()`'s `friendly_name`, the sub-button `friendly_name` fallback, every
state and attribute in `renderStateLine()`, media `media_title` and the
description built from media attributes, and calendar `summary` and `location`.
That text comes from integrations and can carry third-party content (stream
metadata, calendar invites, device names). Markup in it was parsed, and
`innerHTML` runs event-handler attributes even though it skips `<script>`, so
it was a script injection path into the dashboard with the viewer's session.
CodeQL flagged the sink (`js/xss-through-dom`, `text-scrolling.js:41`); the
separator alert at `separator/create.js:16` is a false positive, since the
separator title is written with `innerText`.

`src/fork/escape-text.js` escapes `&`, `<`, and `>` (the same replacements as
upstream's `escapeHtml`, kept local so upstream's test mocks of `jinja.js` still
link) at those entry points only. Author-written `name:` values keep their markup
and template results are not escaped twice, so dashboards that put HTML in a
`name:` render as before. Covered by 13 fork tests across the four paths; 7 of
them fail on the unpatched code.

Rejected: escaping inside `setHtml()` itself, which would double-escape template
results and strip intentional author markup; and rewriting text-scrolling to
build text nodes, which is the better structural fix but a large edit to an
upstream file that changes often. That belongs upstream; a draft report is in
`docs/backlog.md`.

## 2026-10-11: closed pop-ups and clock-driven cards skip unrelated updates

Measured in headless Chrome on a synthetic dashboard shaped like Sean's (114
cards: 35 closed standalone pop-ups, 47 separators, 26 buttons, 2 calendars,
3 media players, 1 horizontal stack), 120 unrelated state changes after the
render gate's 10 s settle window, CPU throttled 6x to stand in for the Android
WebView tablets. Bubble's own work per update:

| Build | Mean | Median | Main-thread task per update |
|---|---|---|---|
| `main` before this change | 9.03 ms | 7.6 ms | 11.1 ms |
| With both skips | 4.64 ms | 2.6 ms | 6.7 ms |

**Closed pop-ups** (`src/fork/closed-popup-gate.js`, one line in
`tools/render-gate.js`). Upstream never lets the render gate skip a pop-up, so
each closed standalone pop-up re-ran its full `handlePopUp` pass on every state
change in the house: about 3.4 ms of the 9 at 6x. A closed pop-up's shell is
detached and its child cards are torn down, and everything that can open it
(its hash through the global URL listener, a DOM move, a template result) runs
outside the hass tick. The one exception is `trigger` / `trigger_entity`, and
those pop-ups, like any with `background_update`, are never skipped. A skip sets
`_standaloneNeedsShellRefresh`, which upstream's open path already honours, so
the first render on open uses the current state; the benchmark's freshness check
(change the header entity while closed, reopen) shows the new state. As with the
render gate itself, no pop-up skips for more than 30 s.

**Clock-driven cards** (`src/fork/clock-render-throttle.js`, one line in
`bubble-card.js`). Media players, calendars, and timers are exempt from the
render gate because what they show can move with the clock while their state
objects stay the same, so they rendered on every state change in the house.
The clock only needs sampling: a tick is dropped when the card rendered less
than a second ago and nothing it reads changed (its gate entities, its template
reads, and a calendar's `entities:` list); any doubt renders. Timers keep their
own countdown interval, and the media-player card shows no position bar, so
nothing visible lags.

## 2026-10-11: js-yaml and the pop-up onboarding load on demand

Two runtime imports pulled editor-only code into `bubble-card.js`:

- `js-yaml` (about 41 KB) is only needed to read module files (Bubble Card Tools,
  `/local/bubble/bubble-modules.yaml`) and in the editor. Every `js-yaml` import
  now resolves to `src/fork/lazy-js-yaml.js` at build time (a webpack
  `NormalModuleReplacementPlugin`), which loads the library as its own chunk.
  The paths that parse YAML await it first: the editor loader, the Bubble Card
  Tools availability check (which gates every Tools read and the legacy-module
  migration), and `loadYAML` before it parses. Upstream's tests import the real
  library and are unaffected; the shim refuses to parse before loading with a
  clear error, which `lazy-js-yaml.test.js` covers.
- `cards/pop-up/create.js` imported the onboarding preview from
  `cards/pop-up/editor.js`, dragging every pop-up, button, and slider editor into
  the runtime (about 74 KB). That one import is redirected at build time to
  `src/fork/lazy-popup-onboarding.js`, which renders it through Lit's `until()`
  from the editor chunk. The preview only appears in the editor for a pop-up
  that has no hash yet.

| File | Before | After | gzip before | gzip after |
|---|---|---|---|---|
| `bubble-card.js` | 696,988 | 585,318 | 180,977 | 156,871 |
| editor chunk | 332,576 | 406,479 | 69,418 | 80,365 |
| js-yaml chunk | (in the bundle) | 43,336 | | 14,256 |

Verified in a browser against the built `dist/`: only `bubble-card.js` loads at
startup; opening an editor fetches the editor and js-yaml chunks; no console
errors. No upstream file is edited for the onboarding split; js-yaml needs one
`await` in each of `modules/registry.js` and `modules/bct-provider.js`.

## 2026-10-11: mwc-button and mwc-icon-button are renamed at build time

The frontend no longer registers `mwc-button` or `mwc-icon-button` (absent at
20260930.2), so the module store's retry button and three dropdown triggers in
the editors rendered as plain unstyled elements that keyboard users could not
reach. The rename loader that already handles `ha-formfield`
(`build/formfield-loader.cjs`) now also maps them to `ha-button` and
`ha-icon-button`; Bubble puts the label or icon in their default slot, which
both render (`ha-icon-button` does when it has no `path`). CI fails if any of the
three old names reaches `dist/`.

## 2026-12-03: Home Assistant 2026.12 removed mwc and the old ha-list family

Home Assistant 2026.12 removed `ha-list`, `ha-list-item`, `ha-check-list-item`
and `ha-radio-list-item`, and with them `@material/mwc-list` and every other
`mwc-*` element; the `--mdc-list-*` properties no longer do anything (developer
blog, "Frontend component updates in 2026.12", 2026-11-25). Upstream v3.4.3
(2026-10-31) has not changed any of the sites below, so there was nothing to
merge.

Bubble Card never used the removed `ha-list` family or any `--mdc-list-*`
property, so the new `ha-list-base` family is not needed. What it does use:

| Site | What | Reached on 2026.12 | Action |
|---|---|---|---|
| `editor/utils.js`, `renderDropdown` | `ha-button-menu` with `mwc-list-item` when `ha-dropdown` was not registered at render time | Only if the editor rendered before the frontend registered `ha-dropdown` | Fixed, below |
| `components/dropdown/changes.js`, `create.js` | `mwc-list-item`, `ha-menu.mdc-select__menu`, `mwc-menu` | No: behind `isNewHaFrontend`, true from 2026.3.0 | Left alone |
| `sub-button/editor/sectioned.js`, `sub-button/editor/utils.js`, `modules/editor.js`, `modules/store.js` | `mwc-icon-button`, `mwc-button` | No: renamed at build time (2026-10-11 entry) | Left alone |
| `components/dropdown/styles.css` (old HA block), `editor/styles.css`, `modules/styles.css` | `mwc-list-item`, `mwc-list`, `.mdc-*` selectors and `--mdc-shape/theme/menu/select-*` | Shipped, match nothing | Left alone |
| `editor/styles.css`, `cards/pop-up/styles.css` | `--mdc-text-field-disabled-line-color` as a background with no fallback | Yes | Fallback added, below |

Fork divergence in an upstream file: `supportsHaDropdown()` in
`src/editor/utils.js` now returns true without asking the custom element
registry. The fork's floor is 2026.10.0 and upstream's own gate for the
new dropdown is 2026.3.0, so the other branch only ever ran when the editor
rendered before `ha-dropdown` was registered. An `ha-dropdown` rendered early
is upgraded in place once the element is defined; the `mwc-list-item` of the
other branch can never work on 2026.12. The upstream code after the new
`return` is kept, unreachable, so that an upstream merge conflicts on one line.
Whether the frontend can in fact open a card editor before registering
`ha-dropdown` was not verified; the patch makes the question moot.

The two `--mdc-text-field-disabled-line-color` backgrounds (the editor's
`.bubble-badge` and the translate offer in the pop-up) now fall back to
`var(--divider-color, rgba(127, 127, 127, 0.2))`. Whether 2026.12 still defines
the token was not verified; where it does, nothing changes.

The old HA branches and their CSS are upstream code and stay, dead, to keep
upstream merges clean. Not verified, because no frontend source for 2026.12 was
at hand and nothing was tested in a running Home Assistant: the inside of
`ha-select` that the runtime dropdown reaches into, and whether
`--mdc-icon-size` and `--mdc-switch-track-width` are still read.

## 2026-12-06: upstream v3.4.3 merged; four fork patches dropped

Merged upstream v3.4.2 and v3.4.3 (68 commits since the v3.4.1 base). Upstream
now fixes four things the fork patched, so the fork takes upstream's code and
deletes its own:

| Fork patch | Upstream fix | Removed |
|---|---|---|
| `bubble-formfield` (2026-10-11 entry) | `src/components/editor/bubble-formfield.js`, used directly in the templates (`1887108`) | `src/fork/bubble-formfield.js`, its test, and the import in `editor/load-editor.js` |
| Haptics honour Vibrate (#2643) | the same check in `forwardHaptic` (`b2bd6a8`) | the fork's copy and `utils.haptics.test.js` |
| Pop-up content inset re-measured on open (#2641) | rewritten `tools/content-inset.js` (`067f705`, `46e72e0`), which avoids the forced layout on open (`80f0014`) | `refreshContentInset` and its call in `pop-up/helpers.js` |
| Calendar timers outliving the card | `clearTimeout` and event subscriptions (`1847f02`) | the timestamp refresh and `index.refresh.test.js` |

Upstream's `bubble-formfield` is registered unconditionally and imported from
`pop-up/migration.js`, in the main bundle. Keeping the fork's guarded copy
next to it worked only while upstream's import came first; if the order
flipped, defining the name twice would throw and every card would fail to load.
That is why the fork copy is gone rather than left inert. The rename loader
keeps `ha-formfield` as a guard; it now finds nothing in upstream's code.

Upstream's `draft-release.yml` was deleted: it runs only for the repository
owner `Clooos` and attaches release assets, which the fork never does (see the
2026-10-11 entries on releases).

Kept: the editor, js-yaml and onboarding on demand, CSS minification, the
`mwc-*` renames (upstream still writes `mwc-icon-button`), entity-text escaping
(upstream still writes `friendly_name` unescaped), tap-to-slide showing its
value (upstream PR #2623 was closed unmerged), the closed pop-up gate and clock
throttle. The four fork escape tests needed new mocks for upstream's imports
(`syncMainButtonsBottomClass`, `fireEvent`, `addEventListener`), nothing else.

The startup bundle grew from 585,700 to 608,193 bytes, mostly upstream's new
dropdown menus and alarm keypad and `bubble-formfield` with Lit in the
migration notice. It is under the 614,400 byte budget with 6 KB to spare.

Verified: 109 test suites, 1,939 tests pass, and a second `npm run dist`
reproduces `dist/`. Not verified in a running Home Assistant.
