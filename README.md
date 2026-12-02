# Tab Grouper

A Chrome extension (Manifest V3) that groups the tabs in the current window by site using Chrome's native tab groups, sorts them by site without grouping, and closes duplicate tabs.

- `mail.google.com` and `docs.google.com` go into one `google` group; `news.bbc.co.uk` goes into `bbc`.
- Sites with a single tab, pinned tabs and browser pages (`chrome://`, `about:`, `file://` etc.) are not grouped.
- Groups are sorted alphabetically right after the pinned tabs. A group's color depends only on its domain, so a site always gets the same color.
- Running it again adds new tabs to the existing groups instead of creating duplicates.
- Optional auto-grouping puts tabs into their site's group as you browse.

The interface is available in English and Russian and follows Chrome's language.

Permissions: `tabs`, `tabGroups` and `storage` (for settings). No network requests, no analytics, no dependencies, no build step.

<p align="center">
  <img src="docs/grouping.gif" width="100%" alt="A browser window with tabs of several sites mixed together. After pressing Alt+Shift+G the tabs move into colored figma, github, google and youtube groups, and the two single-tab sites stay at the end.">
</p>

## Install

**From a release:** download `tab-grouper-<version>.zip` from the [Releases](https://github.com/medvedevD/tab-grouper/releases) page, unzip it, then follow steps 2–4 below and select the unzipped folder.

**From source:**

1. Clone the repository:
   ```bash
   git clone https://github.com/medvedevD/tab-grouper.git
   ```
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `tab-grouper` folder (the one that contains `manifest.json`).

## Usage

| Action | How |
|---|---|
| Group tabs in the window | popup button or **Alt+Shift+G** |
| Sort tabs by site, without groups | popup button or **Alt+Shift+S** |
| Close duplicate tabs in the window | popup button or **Alt+Shift+D** |
| Ungroup all tabs in the window | popup button or **Alt+Shift+U** |
| Undo the last action | popup button, or set a shortcut for it |

**Sort by site** lines up ungrouped tabs by site name, so all tabs of a site end up next to each other in their original order. Pinned tabs and existing groups are left alone; sorted tabs go after the groups, and browser pages (`chrome://` etc.) go last.

**Close duplicates** closes tabs whose URL (including query and `#hash`) is already open in the same window. It keeps the active copy if there is one, otherwise a pinned one, otherwise the leftmost. Pinned tabs are never closed.

**Undo** reverts the last group, sort, ungroup or close-duplicates action in the window: tabs go back to their old places, groups are recreated with their names, colors and collapsed state, and closed duplicates are reopened. One step per window, available for 10 minutes; actions that changed nothing don't replace it, and auto-grouping isn't recorded. Tabs opened after the action stay where they are.

Clicking the toolbar icon opens a popup:

<p align="center">
  <img src="docs/popup.png" width="640" alt="The popup in light and dark themes: a preview of the figma, github, google and youtube groups, a Group 4 sites button, Sort, Duplicates and Ungroup tiles, a switch for github.com and the quick settings.">
</p>

- a live preview of the groups this window would get, drawn in the colors Chrome will use, with counts of ungrouped, pinned and browser tabs;
- the **Group** button (it shows how many sites will be grouped) and the **Sort**, **Duplicates** and **Ungroup** tiles; the Duplicates tile shows how many duplicates are open;
- an **Undo** button while the last action can still be undone;
- a switch for the current tab's site: turn it off to keep the site out of groups;
- quick settings (auto-grouping, minimum tabs, group name style, group sorting) under **Settings**, and a link to the full settings page.

## Settings

Quick settings live in the popup. The full settings page (with the exclusion and suffix lists) opens from the popup's **All settings** link, by right-clicking the icon → **Options**, or from `chrome://extensions` → **Details** → **Extension options**. Changes are saved immediately to `chrome.storage.sync` (so they sync across your devices) and apply the next time you group or sort.

| Setting | Default |
|---|---|
| Auto-group new tabs | off |
| Minimum tabs a site needs for a group (2–20) | 2 |
| Never group these sites: domains, subdomains or URLs | empty |
| Custom groups: `name: site, site` per line | empty |
| Group name: `google`, `google.com` or none (a colored dot; custom groups keep their names) | `google` |
| Keep existing group colors | off |
| Sort groups alphabetically | on |
| Collapse inactive groups | off |
| Extra two-part suffixes | empty |

If a site is excluded, or has fewer tabs than the minimum, its tabs leave the group with its name on the next run.

**Auto-group new tabs**: when a tab opens a URL, it joins its site's group; once a site reaches the minimum number of tabs, a group is created for it. A tab that navigates to another site leaves the old site's group. Tabs in your own groups (any title that isn't a site name, or an untitled group with tabs of several sites) are never moved, and auto-grouping doesn't reorder groups or collapse them.

**Reset settings** at the bottom of the page restores the defaults.

### Custom groups

Put several sites into one group with your own name, one group per line:

```
code: github.com, gitlab.com, bitbucket.org
video: youtube.com, twitch.tv
```

Sites can be written as domains, subdomains or URLs; `gist.github.com` counts as `github.com`. The sites of a custom group are grouped together once they have the minimum number of tabs between them, the group gets a color from its name, and **Sort by site** keeps them next to each other. If a site appears in several groups, the first one wins. Excluded sites are never grouped, even if they are listed here.

## Changing keyboard shortcuts

Open `chrome://extensions/shortcuts`, find Tab Grouper and set your own shortcuts. Chrome only assigns the default shortcuts on first install, and skips any that are already taken by another extension, so set any missing ones there too.

## Adding a two-part domain suffix

Domains like `example.co.uk` need to know that `co.uk` is a single suffix. The easiest way to add one is the **Extra suffixes** field in the settings, one per line.

To add a suffix to the built-in list, append it in lowercase to `COMPOUND_SUFFIXES` in `domain.js`:

```js
export const COMPOUND_SUFFIXES = new Set([
  // ...
  'com.ng',
]);
```

Then reload the extension in `chrome://extensions`. To lock the behavior in, add a check to `tests/domain.test.js`.

Only two-part suffixes are supported: `shop.example.com.br` becomes `example.com.br`.

## Translations

UI strings live in `_locales/<lang>/messages.json`, generated from the table in `tools/build-locales.py`. To change a string or add a language, edit that table (add a column for a new language and its code to the `for` loop) and run:

```bash
python3 tools/build-locales.py
```

`tests/locales.test.js` checks that every locale has the same keys and that every key used by the pages exists. Plural forms use `key_one`, `key_few`, `key_many` and `key_other`, picked with `Intl.PluralRules`.

## Tests

Domain detection, duplicate detection and settings parsing are pure modules with no Chrome APIs and have unit tests. `background.js` is covered by integration tests that run it against an in-memory model of the `chrome.tabs` and `chrome.tabGroups` APIs (`tests/fake-chrome.js`). Run everything with Node 20+:

```bash
node --test
```

## Screenshots

The images in `docs/` are rendered from the real popup and a drawn tab strip, using the demo tabs in `tools/screenshots/demo-tabs.js`. To regenerate them after a UI change (needs Chrome and `ffmpeg`):

```bash
node tools/screenshots/capture.mjs
```

## Releasing

1. Bump `version` in `manifest.json` and commit.
2. Tag and push: `git tag v1.5.0 && git push origin v1.5.0`.

The **Release** workflow checks that the tag matches the manifest version, runs the tests, builds the zip with `tools/package.sh` and publishes a GitHub release with it. To build the zip locally, run `sh tools/package.sh`; it lands in `dist/`.

## Project layout

```
tab-grouper/
  manifest.json          MV3 manifest
  background.js          service worker: grouping, sorting, ungrouping, error handling
  domain.js              eTLD+1, group title, group color, sort order (pure functions)
  duplicates.js          duplicate tab detection (pure function)
  settings.js            default settings, validation, list parsing (pure functions)
  rules.js               custom groups and tab classification (pure functions)
  i18n.js                localization helpers (chrome.i18n + data-i18n attributes)
  popup.html/.css/.js    toolbar popup
  options.html/.css/.js  full settings page
  tests/                 unit tests for the pure modules
  icons/                 16/48/128 px icons
  _locales/              UI strings (en, ru)
  tools/build-locales.py generates _locales from one table
  tools/package.sh       builds the release zip
  tools/screenshots/     renders the README images into docs/
  docs/                  README images
  .github/workflows/     CI (tests on every push) and Release (zip on tags)
  package.json           only "type": "module" for Node; Chrome ignores it
```

## License

[MIT](LICENSE)
