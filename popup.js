// Toolbar popup: a live preview of the groups this window would get,
// the bulk actions, the active site's toggle and quick settings.
import { MIN_TABS_RANGE, normalizeSettings } from './settings.js';
import { getGroupColor } from './domain.js';
import { createClassifier, planGroups } from './rules.js';
import { findDuplicateTabs } from './duplicates.js';
import { localizePage, t, tPlural } from './i18n.js';

localizePage();

const $ = (id) => document.getElementById(id);
const SWITCHES = ['autoGroup', 'sortGroups']; // the rest live on the options page
const MAX_CHIPS = 8;
const UNDO_TTL_MS = 10 * 60 * 1000; // same as background.js

let settings = normalizeSettings(await chrome.storage.sync.get(null));
const win = await chrome.windows.getCurrent();

// Keyboard shortcuts by command name, shown on buttons and in tooltips.
const shortcuts = Object.fromEntries(
  (await chrome.commands.getAll()).filter((c) => c.shortcut).map((c) => [c.name, c.shortcut]),
);
function setHint(el, text, command) {
  el.title = shortcuts[command] ? `${text} (${shortcuts[command]})` : text;
}

// ---------- Preview ----------

async function renderPreview() {
  const tabs = await chrome.tabs.query({ windowId: win.id });
  tabs.sort((a, b) => a.index - b.index);
  const { plans, singles, pinned, internal } = planGroups(tabs, settings);

  $('tabCount').textContent = tPlural('tabs', tabs.length);

  // One chip per future group, drawn in the color Chrome will give it.
  const chips = plans.slice(0, MAX_CHIPS).map((plan, i) => {
    const li = document.createElement('li');
    li.className = `gchip g-${getGroupColor(plan.seed)}`;
    li.style.setProperty('--i', i);
    li.title = plan.rule ? plan.title : plan.domain;
    li.append(
      Object.assign(document.createElement('span'), { className: 'gname', textContent: plan.title }),
      Object.assign(document.createElement('span'), { className: 'gcount', textContent: plan.tabs.length }),
    );
    return li;
  });
  if (plans.length > MAX_CHIPS) {
    chips.push(Object.assign(document.createElement('li'), {
      className: 'gchip more',
      textContent: t('moreGroups', plans.length - MAX_CHIPS),
    }));
  }
  $('chips').replaceChildren(...chips);
  $('previewEmpty').hidden = plans.length > 0;

  const ungrouped = singles.reduce((n, s) => n + s.tabs.length, 0);
  $('previewRest').textContent = [
    ungrouped && t('restUngrouped', ungrouped),
    pinned && t('restPinned', pinned),
    internal && t('restInternal', internal),
  ].filter(Boolean).join(' · ');

  $('groupLabel').textContent = plans.length ? tPlural('groupSites', plans.length) : t('actionGroup');

  const dupes = findDuplicateTabs(tabs).length;
  $('dupeCount').hidden = dupes === 0;
  $('dupeCount').textContent = dupes;
  $('dedupe').disabled = dupes === 0;
  setHint($('dedupe'), t(dupes ? 'actionDedupeHint' : 'statusNoDuplicates'), 'close-duplicates');

  renderSite(tabs.find((x) => x.active));
}

// The active tab's site: on = it gets grouped, off = it's in the exclusions.
function renderSite(tab) {
  const c = tab && !tab.pinned && createClassifier(settings)(tab.url || tab.pendingUrl);
  $('siteRow').hidden = !c;
  if (!c) return;
  const included = !settings.excludedDomains.includes(c.domain);
  $('siteName').textContent = c.rule ? `${c.domain} → ${c.title}` : c.domain;
  $('siteDot').className = `dot g-${getGroupColor(c.seed)}`;
  $('siteRow').classList.toggle('off', !included);
  $('siteToggle').checked = included;
  $('siteToggle').dataset.domain = c.domain;
}

// ---------- Settings ----------

function renderSettings() {
  $('minTabs').value = settings.minTabs;
  $('minDown').disabled = settings.minTabs <= MIN_TABS_RANGE[0];
  $('minUp').disabled = settings.minTabs >= MIN_TABS_RANGE[1];
  document.querySelector(`input[name="titleStyle"][value="${settings.titleStyle}"]`).checked = true;
  for (const key of SWITCHES) $(key).checked = settings[key];
}

async function patch(changes, message = t('statusSaved')) {
  settings = normalizeSettings({ ...settings, ...changes });
  renderSettings();
  await renderPreview();
  try {
    await chrome.storage.sync.set(settings);
    flash(message);
  } catch (err) {
    flash(t('statusSaveFailed'), true);
    console.warn(err);
  }
}

$('minDown').addEventListener('click', () => patch({ minTabs: settings.minTabs - 1 }));
$('minUp').addEventListener('click', () => patch({ minTabs: settings.minTabs + 1 }));
for (const radio of document.querySelectorAll('input[name="titleStyle"]')) {
  radio.addEventListener('change', () => patch({ titleStyle: radio.value }));
}
for (const key of SWITCHES) {
  $(key).addEventListener('change', () => patch({ [key]: $(key).checked }));
}

$('siteToggle').addEventListener('change', (e) => {
  const { domain } = e.target.dataset;
  const include = e.target.checked;
  const list = include
    ? settings.excludedDomains.filter((d) => d !== domain)
    : [...settings.excludedDomains, domain];
  patch({ excludedDomains: list }, t(include ? 'statusSiteIncluded' : 'statusSiteExcluded'));
});

$('openOptions').addEventListener('click', () => chrome.runtime.openOptionsPage());

// Remember whether the quick settings are expanded.
$('quick').open = localStorage.getItem('quickOpen') === '1';
$('quick').addEventListener('toggle', () => localStorage.setItem('quickOpen', $('quick').open ? '1' : '0'));

// ---------- Status ----------

let statusTimer;
function flash(text, isError = false) {
  const el = $('status');
  el.textContent = text;
  el.classList.toggle('err', isError);
  el.classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => el.classList.remove('show'), isError ? 4000 : 1800);
}

// ---------- Actions ----------

// Shows the Undo button if the last bulk action in this window can still be undone.
async function renderUndo() {
  const key = `undo:${win.id}`;
  const { [key]: record } = await chrome.storage.session.get(key);
  const fresh = record && Date.now() - record.at < UNDO_TTL_MS;
  $('undo').hidden = !fresh;
  if (fresh) $('undoLabel').textContent = t(`undo_${record.action}`);
}

// doneText may be a function of the job's result (e.g. number of closed tabs).
async function runJob(type, busyText, doneText) {
  const buttons = [$('group'), $('sort'), $('dedupe'), $('ungroup'), $('undo')];
  buttons.forEach((b) => (b.disabled = true));
  flash(busyText);
  try {
    const res = await chrome.runtime.sendMessage({ type, windowId: win.id });
    if (res?.ok) flash(typeof doneText === 'function' ? doneText(res.result) : doneText);
    else flash(t('statusFailed'), true);
  } catch (err) {
    flash(t('statusNoResponse'), true);
    console.warn(err);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
    await Promise.all([renderUndo(), renderPreview()]);
  }
}

$('group').addEventListener('click', () => runJob('group', t('statusGrouping'), t('statusDone')));
$('sort').addEventListener('click', () => runJob('sort', t('statusSorting'), t('statusDone')));
$('dedupe').addEventListener('click', () =>
  runJob('dedupe', t('statusClosing'), (n) => (n ? tPlural('closedDuplicates', n) : t('statusNoDuplicates'))));
$('ungroup').addEventListener('click', () => runJob('ungroup', t('statusUngrouping'), t('statusDone')));
$('undo').addEventListener('click', () =>
  runJob('undo', t('statusUndoing'), (action) => t(action ? 'statusUndone' : 'statusNothingToUndo')));

// Shortcuts on the main and undo buttons, in tooltips for the tiles.
for (const [command, kbd] of [['group-tabs', $('groupKey')], ['undo-last', $('undoKey')]]) {
  if (!shortcuts[command]) continue;
  kbd.textContent = shortcuts[command];
  kbd.hidden = false;
}
setHint($('sort'), t('actionSortHint'), 'sort-tabs');
setHint($('ungroup'), t('cmdUngroup'), 'ungroup-tabs');

renderSettings();
await Promise.all([renderPreview(), renderUndo()]);
