// Extension settings: defaults, normalization and list parsing.
// Pure module with no Chrome APIs; reading and writing happens in the callers.
import { getRegistrableDomain } from './domain.js';
import { normalizeRules } from './rules.js';

export const TITLE_STYLES = ['name', 'domain', 'none'];

export const DEFAULT_SETTINGS = Object.freeze({
  minTabs: 2,                 // how many tabs a site needs to get a group
  titleStyle: 'name',         // 'name' -> google, 'domain' -> google.com, 'none' -> no title (color only)
  sortGroups: true,           // groups in alphabetical order at the start of the window
  keepExistingColors: false,  // don't recolor groups that already exist
  collapseInactive: false,    // collapse every group except the active one
  autoGroup: false,           // put tabs into their site's group as they open or navigate
  excludedDomains: [],        // sites that are never grouped
  extraSuffixes: [],          // custom two-part suffixes like com.ng
  groupRules: [],             // custom groups: [{ name: 'code', domains: ['github.com', ...] }]
});

export const MIN_TABS_RANGE = [2, 20];

/** Coerces stored data into valid settings, filling in defaults. */
export function normalizeSettings(raw = {}) {
  const d = DEFAULT_SETTINGS;
  const bool = (v, def) => (typeof v === 'boolean' ? v : def);
  const list = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && x))] : []);

  let minTabs = Number.parseInt(raw.minTabs, 10);
  if (!Number.isFinite(minTabs)) minTabs = d.minTabs;
  minTabs = Math.min(Math.max(minTabs, MIN_TABS_RANGE[0]), MIN_TABS_RANGE[1]);

  return {
    minTabs,
    titleStyle: TITLE_STYLES.includes(raw.titleStyle) ? raw.titleStyle : 'name',
    sortGroups: bool(raw.sortGroups, d.sortGroups),
    keepExistingColors: bool(raw.keepExistingColors, d.keepExistingColors),
    collapseInactive: bool(raw.collapseInactive, d.collapseInactive),
    autoGroup: bool(raw.autoGroup, d.autoGroup),
    excludedDomains: list(raw.excludedDomains),
    extraSuffixes: list(raw.extraSuffixes),
    groupRules: normalizeRules(raw.groupRules),
  };
}

// Lines of a text field, without blanks and # comments.
function lines(text) {
  return String(text ?? '')
    .split(/[\n,]/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s && !s.startsWith('#'));
}

/**
 * Suffix list: one per line, exactly two parts ('com.ng').
 * Returns { values, invalid }.
 */
export function parseSuffixList(text) {
  const values = [];
  const invalid = [];
  for (const line of lines(text)) {
    const s = line.replace(/^\.+/, '');
    if (/^[a-z0-9-]+\.[a-z0-9-]+$/.test(s)) values.push(s);
    else invalid.push(line);
  }
  return { values: [...new Set(values)], invalid };
}

/**
 * Excluded sites list. Accepts a domain, a subdomain, "*.domain" or a URL
 * and reduces each to its registrable domain: 'https://mail.google.com/x' -> 'google.com'.
 * Returns { values, invalid }.
 */
export function parseDomainList(text, extraSuffixes = []) {
  const values = [];
  const invalid = [];
  for (const line of lines(text)) {
    const s = line.replace(/^\*\./, '');
    const url = s.includes('://') ? s : `https://${s}`;
    // Reject spaces and %-encoding ourselves: the browser's URL parser accepts such hosts.
    const domain = /\s/.test(s) ? null : getRegistrableDomain(url, extraSuffixes);
    if (domain && !domain.includes('%')) values.push(domain);
    else invalid.push(line);
  }
  return { values: [...new Set(values)], invalid };
}
