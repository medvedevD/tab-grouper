// Toolbar popup: run actions and change quick settings.
import { MIN_TABS_RANGE, normalizeSettings } from './settings.js';
import { getRegistrableDomain } from './domain.js';
import { localizePage, t, tPlural } from './i18n.js';

localizePage();

const $ = (id) => document.getElementById(id);
const SWITCHES = ['autoGroup', 'sortGroups', 'collapseInactive', 'keepExistingColors'];

let settings = normalizeSettings(await chrome.storage.sync.get(null));
const win = await chrome.windows.getCurrent();
const [activeTab] = await chrome.tabs.query({ active: true, windowId: win.id });

// ---------- Rendering ----------

function render() {
  $('minTabs').value = settings.minTabs;
  $('minDown').disabled = settings.minTabs <= MIN_TABS_RANGE[0];
  $('minUp').disabled = settings.minTabs >= MIN_TABS_RANGE[1];
  document.querySelector(`input[name="titleStyle"][value="${settings.titleStyle}"]`).checked = true;
  for (const key of SWITCHES) $(key).checked = settings[key];
  renderExclude();
}

// Button for the active tab's site: exclude it or bring it back.
function renderExclude() {
  const domain = getRegistrableDomain(activeTab?.url || activeTab?.pendingUrl, settings.extraSuffixes);
  const btn = $('exclude');
  btn.hidden = !domain || activeTab.pinned;
  if (btn.hidden) return;
  const excluded = settings.excludedDomains.includes(domain);
  const name = Object.assign(document.createElement('b'), { textContent: domain });
  btn.replaceChildren(`${t(excluded ? 'includeSite' : 'excludeSite')} `, name);
  btn.title = t(excluded ? 'includeSiteHint' : 'excludeSiteHint');
  btn.dataset.domain = domain;
  btn.dataset.excluded = String(excluded);
}

let statusTimer;
function flash(text, isError = false) {
  const el = $('status');
  el.textContent = text;
  el.classList.toggle('err', isError);
  el.classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => el.classList.remove('show'), isError ? 4000 : 1500);
}

// ---------- Settings ----------

async function patch(changes, message = t('statusSaved')) {
  settings = normalizeSettings({ ...settings, ...changes });
  render();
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

$('exclude').addEventListener('click', (e) => {
  const { domain, excluded } = e.currentTarget.dataset;
  const list = excluded === 'true'
    ? settings.excludedDomains.filter((d) => d !== domain)
    : [...settings.excludedDomains, domain];
  patch({ excludedDomains: list }, t(excluded === 'true' ? 'statusSiteIncluded' : 'statusSiteExcluded'));
});

$('openOptions').addEventListener('click', () => chrome.runtime.openOptionsPage());

// ---------- Actions ----------

// doneText may be a function of the job's result (e.g. number of closed tabs).
async function runJob(type, busyText, doneText) {
  const buttons = [$('group'), $('sort'), $('dedupe'), $('ungroup')];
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
  }
}

$('group').addEventListener('click', () => runJob('group', t('statusGrouping'), t('statusDone')));
$('sort').addEventListener('click', () => runJob('sort', t('statusSorting'), t('statusDone')));
$('dedupe').addEventListener('click', () =>
  runJob('dedupe', t('statusClosing'), (n) => (n ? tPlural('closedDuplicates', n) : t('statusNoDuplicates'))));
$('ungroup').addEventListener('click', () => runJob('ungroup', t('statusUngrouping'), t('statusDone')));

// Show keyboard shortcuts on the buttons.
for (const cmd of await chrome.commands.getAll()) {
  const kbd = {
    'group-tabs': $('groupKey'),
    'sort-tabs': $('sortKey'),
    'close-duplicates': $('dedupeKey'),
    'ungroup-tabs': $('ungroupKey'),
  }[cmd.name];
  if (kbd && cmd.shortcut) {
    kbd.textContent = cmd.shortcut;
    kbd.hidden = false;
  }
}

render();
