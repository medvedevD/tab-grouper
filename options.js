// Options page: reads chrome.storage.sync and saves every change immediately.
import {
  DEFAULT_SETTINGS, MIN_TABS_RANGE, normalizeSettings, parseDomainList, parseSuffixList,
} from './settings.js';
import { formatRules, parseRules } from './rules.js';
import { localizePage, t } from './i18n.js';

localizePage();
document.title = t('optionsTitle');

const $ = (id) => document.getElementById(id);
const form = $('form');
const SWITCHES = ['autoGroup', 'sortGroups', 'keepExistingColors', 'collapseInactive'];

// ---------- Filling the form ----------

function render(s) {
  $('minTabs').value = s.minTabs;
  form.elements.titleStyle.value = s.titleStyle;
  for (const key of SWITCHES) $(key).checked = s[key];
  $('excludedDomains').value = s.excludedDomains.join('\n');
  $('extraSuffixes').value = s.extraSuffixes.join('\n');
  $('groupRules').value = formatRules(s.groupRules);
  readForm(); // refresh the list previews
}

// Reads settings from the form and shows the parsed lists and errors.
function readForm() {
  const suffixes = parseSuffixList($('extraSuffixes').value);
  const domains = parseDomainList($('excludedDomains').value, suffixes.values);
  const rules = parseRules($('groupRules').value, suffixes.values);

  showList('extraSuffixes', suffixes, 'invalidSuffix');
  showList('excludedDomains', domains, 'invalidDomain');
  showList('groupRules', rules, 'invalidRule', (r) => `${r.name} ← ${r.domains.join(', ')}`);

  return normalizeSettings({
    minTabs: $('minTabs').value,
    titleStyle: form.elements.titleStyle.value,
    ...Object.fromEntries(SWITCHES.map((k) => [k, $(k).checked])),
    excludedDomains: domains.values,
    extraSuffixes: suffixes.values,
    groupRules: rules.values,
  });
}

function showList(id, { values, invalid }, errorKey, format = String) {
  const preview = $(`${id}Preview`);
  preview.replaceChildren(
    ...values.map((v) => Object.assign(document.createElement('span'), { className: 'chip', textContent: format(v) })),
  );
  const error = $(`${id}Error`);
  error.hidden = invalid.length === 0;
  error.textContent = invalid.length ? t(errorKey, invalid.join(', ')) : '';
}

// ---------- Saving ----------

let statusTimer;
function flash(text, isError = false) {
  const el = $('status');
  el.textContent = text;
  el.classList.toggle('err', isError);
  el.classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => el.classList.remove('show'), isError ? 5000 : 1500);
}

async function save() {
  const settings = readForm();
  try {
    await chrome.storage.sync.set(settings);
    flash(t('statusSaved'));
  } catch (err) {
    flash(t('statusSaveFailedDetail', err?.message ?? err), true);
  }
}

let saveTimer;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 500);
}

// Switches, radios and the number save immediately; text areas after a short pause.
form.addEventListener('change', (e) => {
  if (e.target.id === 'minTabs') {
    const [min, max] = MIN_TABS_RANGE;
    const n = Math.min(Math.max(Number.parseInt(e.target.value, 10) || DEFAULT_SETTINGS.minTabs, min), max);
    e.target.value = n;
  }
  clearTimeout(saveTimer);
  save();
});
form.addEventListener('input', (e) => {
  if (e.target.tagName === 'TEXTAREA') {
    readForm();
    saveSoon();
  }
});
form.addEventListener('submit', (e) => e.preventDefault());

$('reset').addEventListener('click', async () => {
  if (!confirm(t('resetConfirm'))) return;
  try {
    await chrome.storage.sync.clear();
    render(normalizeSettings());
    flash(t('statusReset'));
  } catch (err) {
    flash(t('statusResetFailed', err?.message ?? err), true);
  }
});

// ---------- Keyboard shortcuts ----------

async function renderShortcuts() {
  const commands = await chrome.commands.getAll();
  const items = commands
    .filter((c) => c.description)
    .map((c) => {
      const li = document.createElement('li');
      const name = Object.assign(document.createElement('span'), { textContent: c.description });
      const key = c.shortcut
        ? Object.assign(document.createElement('kbd'), { textContent: c.shortcut })
        : Object.assign(document.createElement('span'), { className: 'muted', textContent: t('shortcutNotSet') });
      li.append(name, key);
      return li;
    });
  $('shortcuts').replaceChildren(...items);
}

$('openShortcuts').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));

// Settings changed in another tab (the popup) or on another device.
chrome.storage.onChanged.addListener((_, area) => {
  if (area !== 'sync' || document.activeElement?.tagName === 'TEXTAREA') return;
  chrome.storage.sync.get(null).then((raw) => render(normalizeSettings(raw)));
});

// ---------- Start ----------

render(normalizeSettings(await chrome.storage.sync.get(null)));
renderShortcuts();
