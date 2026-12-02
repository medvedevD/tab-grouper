// Extension service worker: groups the tabs of a window by site.
import { getGroupColor, sortTabsBySite } from './domain.js';
import { createClassifier } from './rules.js';
import { normalizeSettings } from './settings.js';
import { findDuplicateTabs } from './duplicates.js';

const NO_GROUP = chrome.tabGroups.TAB_GROUP_ID_NONE; // -1

// ---------- Entry points ----------

// Clicking the toolbar icon opens popup.html; its buttons send messages here.
const JOBS = { group: groupWindow, ungroup: ungroupWindow, sort: sortWindow, dedupe: closeDuplicates };

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !JOBS[msg?.type]) return false;
  enqueue(msg.windowId, JOBS[msg.type]).then(sendResponse);
  return true; // the response is sent asynchronously
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'group-tabs') enqueue(tab?.windowId, groupWindow);
  if (command === 'ungroup-tabs') enqueue(tab?.windowId, ungroupWindow);
  if (command === 'sort-tabs') enqueue(tab?.windowId, sortWindow);
  if (command === 'close-duplicates') enqueue(tab?.windowId, closeDuplicates);
});

// Runs are strictly sequential, so a double key press can't cause a race.
let queue = Promise.resolve();

function enqueue(windowId, job) {
  const run = queue.then(async () => {
    const id = windowId ?? (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id;
    return job(id);
  });
  queue = run.catch(() => {});
  return run.then(
    (result) => ({ ok: true, result }),
    (err) => {
      console.warn('[tab-grouper]', err?.message ?? err);
      return { ok: false, error: String(err?.message ?? err) };
    },
  );
}

// ---------- Grouping ----------

async function groupWindow(windowId) {
  if (!(await isNormalWindow(windowId))) return;

  const settings = await loadSettings();
  const excluded = new Set(settings.excludedDomains);

  const tabs = await chrome.tabs.query({ windowId });
  tabs.sort((a, b) => a.index - b.index);

  // 1. Bucket tabs by group key (a domain or a custom rule), keeping their
  //    original order. Excluded sites go straight to the singles.
  const classify = createClassifier(settings);
  const buckets = new Map();
  const singles = [];
  for (const tab of tabs) {
    if (tab.pinned) continue;
    const c = classify(tab.url || tab.pendingUrl);
    if (!c) continue; // chrome://, about:, file:// etc.
    if (excluded.has(c.domain)) {
      singles.push({ title: c.title, tabs: [tab] });
      continue;
    }
    if (!buckets.has(c.key)) buckets.set(c.key, { ...c, tabs: [] });
    buckets.get(c.key).tabs.push(tab);
  }

  // 2. Plan the groups: buckets with enough tabs. Everything else stays ungrouped.
  const plans = [];
  for (const bucket of buckets.values()) {
    (bucket.tabs.length >= settings.minTabs ? plans : singles).push(bucket);
  }

  // If two sites produce the same title (google.com and google.co.uk), or a site
  // clashes with a custom group, sites use their full domain so groups don't merge.
  const titleCounts = new Map();
  for (const p of plans) titleCounts.set(p.title, (titleCounts.get(p.title) ?? 0) + 1);
  for (const p of plans) if (titleCounts.get(p.title) > 1 && !p.rule) p.title = p.domain;

  if (settings.sortGroups) plans.sort((a, b) => a.title.localeCompare(b.title));

  const groups = await chrome.tabGroups.query({ windowId });
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const groupByTitle = new Map();
  for (const g of groups) if (!groupByTitle.has(g.title)) groupByTitle.set(g.title, g);

  // 3. Pull singles out of "our" groups (matched by site or rule title), e.g. when
  //    a site is down to one tab or was added to the exclusions.
  //    User groups with other titles are left alone.
  const managedTitles = new Set([...plans, ...singles].map((p) => p.title));
  const strays = singles
    .flatMap((s) => s.tabs)
    .filter((t) => t.groupId !== NO_GROUP && managedTitles.has(groupById.get(t.groupId)?.title))
    .map((t) => t.id);
  if (strays.length) await safe(() => withRetry(() => chrome.tabs.ungroup(strays)), 'ungroup strays');

  // 4. Create groups or add tabs to existing ones.
  const done = [];
  for (const plan of plans) {
    const existing = groupByTitle.get(plan.title);
    const groupId = await groupTabs(windowId, plan.tabs.map((t) => t.id), existing?.id);
    if (groupId == null) continue;
    const props = { title: plan.title };
    // Always set the color, unless "don't recolor existing groups" is on.
    if (!(existing && groupId === existing.id && settings.keepExistingColors)) {
      props.color = getGroupColor(plan.seed);
    }
    await safe(() => withRetry(() => chrome.tabGroups.update(groupId, props)), `update ${plan.title}`);
    done.push(groupId);
  }

  // 5. Order: groups alphabetically right after pinned tabs, everything else at the end.
  //    Move them in reverse order to the same index.
  if (settings.sortGroups) {
    const pinnedCount = tabs.filter((t) => t.pinned).length;
    for (const groupId of [...done].reverse()) {
      await safe(() => withRetry(() => chrome.tabGroups.move(groupId, { index: pinnedCount })), 'move group');
    }
  }

  // 6. Optionally collapse inactive groups.
  if (settings.collapseInactive) {
    const [active] = await chrome.tabs.query({ windowId, active: true });
    for (const groupId of done) {
      const collapsed = groupId !== active?.groupId;
      await safe(() => withRetry(() => chrome.tabGroups.update(groupId, { collapsed })), 'collapse');
    }
  }
}

// Groups tabs, surviving tabs and groups being closed mid-run.
// Returns the group id or null.
async function groupTabs(windowId, tabIds, groupId) {
  const attempt = (ids, gid) =>
    withRetry(() =>
      chrome.tabs.group(gid != null ? { groupId: gid, tabIds: ids } : { tabIds: ids, createProperties: { windowId } }),
    );

  try {
    return await attempt(tabIds, groupId);
  } catch (err) {
    console.warn('[tab-grouper] group failed, retrying with live tabs:', err?.message);
  }

  // Retry: keep only tabs still open in this window and check the group still exists.
  const alive = new Set((await chrome.tabs.query({ windowId })).map((t) => t.id));
  const ids = tabIds.filter((id) => alive.has(id));
  if (groupId != null) {
    const stillThere = await chrome.tabGroups.get(groupId).then(() => true, () => false);
    if (!stillThere) groupId = undefined;
  }
  if (ids.length < 2) return null; // not enough tabs left for a group
  return safe(() => attempt(ids, groupId), 'group retry');
}

// ---------- Auto-grouping ----------

// When a tab opens a new URL, collect it for a short while (redirects, quick
// navigation) and then put it into its site's group. Only runs if enabled.
const AUTO_DELAY_MS = 600;
const pendingAuto = new Map(); // windowId -> Set of tab ids
let autoTimer;

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (!changeInfo.url || tab.pinned) return;
  if (!pendingAuto.has(tab.windowId)) pendingAuto.set(tab.windowId, new Set());
  pendingAuto.get(tab.windowId).add(tabId);
  clearTimeout(autoTimer);
  autoTimer = setTimeout(flushAutoGroup, AUTO_DELAY_MS);
});

function flushAutoGroup() {
  for (const [windowId, ids] of pendingAuto) {
    enqueue(windowId, (id) => autoGroupTabs(id, [...ids]));
  }
  pendingAuto.clear();
}

// Puts each given tab into its site's group, creating the group once the site
// has enough tabs. Tabs in user groups (titles that aren't a site name) are left alone.
async function autoGroupTabs(windowId, tabIds) {
  const settings = await loadSettings();
  if (!settings.autoGroup || !(await isNormalWindow(windowId))) return;

  const excluded = new Set(settings.excludedDomains);
  const tabs = await chrome.tabs.query({ windowId });
  tabs.sort((a, b) => a.index - b.index);

  const classify = createClassifier(settings);
  const info = new Map(tabs.map((t) => [t.id, classify(t.url || t.pendingUrl)]));
  const siteTitles = new Set([...info.values()].filter(Boolean).map((c) => c.title));

  for (const tabId of tabIds) {
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab || tab.pinned) continue;

    // Re-read groups each time: the previous tab may have created one.
    const groups = await chrome.tabGroups.query({ windowId });
    const current = groups.find((g) => g.id === tab.groupId);
    if (current && !siteTitles.has(current.title)) continue; // a user group

    const c = info.get(tab.id);
    if (current && current.title === c?.title) continue; // already in place

    // The tab left its site: take it out of that site's group.
    if (current) await safe(() => withRetry(() => chrome.tabs.ungroup(tab.id)), 'auto ungroup');
    if (!c || excluded.has(c.domain)) continue;

    const siteTabs = tabs.filter(
      (t) => !t.pinned && info.get(t.id)?.key === c.key && !excluded.has(info.get(t.id).domain),
    );
    if (siteTabs.length < settings.minTabs) continue;

    const existing = groups.find((g) => g.title === c.title);
    const ids = existing
      ? [tab.id]
      // New group: take the site's tabs that aren't in some other group.
      : siteTabs.filter((t) => t.id === tab.id || t.groupId === NO_GROUP).map((t) => t.id);
    if (!existing && ids.length < settings.minTabs) continue;

    const groupId = await groupTabs(windowId, ids, existing?.id);
    if (groupId != null && !existing) {
      await safe(
        () => withRetry(() => chrome.tabGroups.update(groupId, { title: c.title, color: getGroupColor(c.seed) })),
        `auto update ${c.title}`,
      );
    }
  }
}

// ---------- Sorting without grouping ----------

// Lines up ungrouped tabs by site. Pinned tabs and groups are left alone:
// sorted tabs go to the end, after the groups.
async function sortWindow(windowId) {
  if (!(await isNormalWindow(windowId))) return;

  const settings = await loadSettings();
  const tabs = await chrome.tabs.query({ windowId });
  tabs.sort((a, b) => a.index - b.index);

  const loose = tabs.filter((t) => !t.pinned && t.groupId === NO_GROUP);
  if (loose.length < 2) return;
  const ids = sortTabsBySite(loose, createClassifier(settings)).map((t) => t.id);

  // One call: Chrome puts the tabs at the end of the window in array order.
  try {
    await withRetry(() => chrome.tabs.move(ids, { index: -1 }));
  } catch (err) {
    console.warn('[tab-grouper] sort failed, retrying with live tabs:', err?.message);
    const alive = new Set((await chrome.tabs.query({ windowId })).map((t) => t.id));
    const liveIds = ids.filter((id) => alive.has(id));
    if (liveIds.length) await withRetry(() => chrome.tabs.move(liveIds, { index: -1 }));
  }
}

// ---------- Duplicates ----------

// Closes tabs whose URL is already open in this window. Returns how many were closed.
async function closeDuplicates(windowId) {
  if (!(await isNormalWindow(windowId))) return 0;

  const tabs = await chrome.tabs.query({ windowId });
  tabs.sort((a, b) => a.index - b.index);
  const ids = findDuplicateTabs(tabs);
  if (!ids.length) return 0;

  try {
    await chrome.tabs.remove(ids);
    return ids.length;
  } catch {
    // Some tab is already gone: close the rest one by one.
    let closed = 0;
    for (const id of ids) if ((await safe(() => chrome.tabs.remove(id), `close ${id}`)) !== null) closed++;
    return closed;
  }
}

// ---------- Ungrouping ----------

async function ungroupWindow(windowId) {
  if (!(await isNormalWindow(windowId))) return;

  const tabs = await chrome.tabs.query({ windowId });
  const ids = tabs.filter((t) => t.groupId !== NO_GROUP).map((t) => t.id);
  if (!ids.length) return;

  try {
    await withRetry(() => chrome.tabs.ungroup(ids));
  } catch {
    // Some tab was closed: ungroup one by one.
    for (const id of ids) await safe(() => withRetry(() => chrome.tabs.ungroup(id)), `ungroup ${id}`);
  }
}

// ---------- Helpers ----------

// Settings are read on every run, so changes apply immediately.
async function loadSettings() {
  try {
    return normalizeSettings(await chrome.storage.sync.get(null));
  } catch (err) {
    console.warn('[tab-grouper] settings:', err?.message ?? err);
    return normalizeSettings();
  }
}

async function isNormalWindow(windowId) {
  try {
    const win = await chrome.windows.get(windowId);
    return win.type === 'normal'; // popup/app/devtools windows don't support groups
  } catch {
    return false; // the window is already closed
  }
}

// Chrome rejects tab edits while the user is dragging a tab.
async function withRetry(fn, attempts = 5) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= attempts || !/cannot be edited right now/i.test(err?.message ?? '')) throw err;
      await new Promise((r) => setTimeout(r, 150 * i));
    }
  }
}

// Runs an action and logs its error instead of failing the whole run.
async function safe(fn, label) {
  try {
    return await fn();
  } catch (err) {
    console.warn(`[tab-grouper] ${label}:`, err?.message ?? err);
    return null;
  }
}
