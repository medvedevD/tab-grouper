// Pure module with no Chrome APIs: domain, group title and group color.
// Used by background.js, the popup, the options page and the Node unit tests.

// Popular two-part public suffixes (a subset of the Public Suffix List).
// To add one, append it to this list in lowercase.
export const COMPOUND_SUFFIXES = new Set([
  // United Kingdom
  'co.uk', 'org.uk', 'me.uk', 'ltd.uk', 'plc.uk', 'net.uk', 'ac.uk', 'gov.uk', 'sch.uk',
  // Australia, New Zealand
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
  'co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz',
  // Asia
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'co.kr', 'or.kr', 'ac.kr',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn',
  'com.hk', 'com.tw', 'com.sg', 'com.my', 'co.id', 'com.vn', 'com.ph', 'co.th',
  'co.in', 'net.in', 'org.in', 'gov.in', 'ac.in', 'com.pk',
  // Middle East and Africa
  'co.il', 'org.il', 'ac.il', 'com.tr', 'gov.tr', 'com.sa', 'com.eg', 'co.za', 'org.za',
  // Latin America
  'com.br', 'net.br', 'org.br', 'gov.br', 'edu.br',
  'com.ar', 'gob.ar', 'com.mx', 'gob.mx', 'com.co', 'com.pe', 'com.ve', 'com.uy',
  // Europe
  'com.ua', 'org.ua', 'com.pl', 'net.pl', 'org.pl', 'com.es', 'com.pt', 'co.at', 'or.at',
  'com.gr', 'com.cy', 'com.ru', 'org.ru',
]);

// chrome.tabGroups.Color values in a fixed order.
// The order matters: changing it would change every site's color.
export const GROUP_COLORS = [
  'grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange',
];

const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

function isIp(host) {
  return IPV4_RE.test(host) || host.startsWith('['); // URL wraps IPv6 in []
}

/**
 * Registrable domain (eTLD+1) of a tab URL.
 * Returns null for browser-internal and other non-web URLs.
 *   'https://mail.google.com/'  -> 'google.com'
 *   'https://news.bbc.co.uk/'   -> 'bbc.co.uk'
 *   'http://localhost:3000/'    -> 'localhost'
 *   'chrome://settings'         -> null
 * extraSuffixes: additional two-part suffixes from the settings (array of strings).
 */
export function getRegistrableDomain(url, extraSuffixes = []) {
  if (typeof url !== 'string' || url === '') return null;

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

  let host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return null;
  if (isIp(host)) return host;

  host = host.replace(/^www\./, '');
  const labels = host.split('.');
  if (labels.length <= 2) return host; // localhost, example.com

  const lastTwo = labels.slice(-2).join('.');
  const compound = COMPOUND_SUFFIXES.has(lastTwo) || extraSuffixes.includes(lastTwo);
  const take = compound ? 3 : 2;
  return labels.slice(-take).join('.');
}

/**
 * Group title.
 * style 'name' (default): the domain without its public suffix.
 *   'google.com' -> 'google', 'bbc.co.uk' -> 'bbc', 'localhost' -> 'localhost'
 * style 'domain': the full domain ('google.com').
 */
export function getGroupTitle(domain, style = 'name') {
  if (style === 'domain') return domain;
  if (!domain || isIp(domain) || !domain.includes('.')) return domain;
  return domain.split('.')[0];
}

// Default classifier for sortTabsBySite: one entry per registrable domain.
const byDomain = (url) => {
  const domain = getRegistrableDomain(url);
  return domain && { domain, title: getGroupTitle(domain) };
};

/**
 * Tab order "by site", without grouping.
 * Sites are sorted alphabetically by title (same as groups), tabs of the same
 * site keep their original order, browser-internal pages go last.
 * tabs: tabs in their current order; returns a new array.
 * classify: url -> { domain, title } or null (see rules.js createClassifier).
 */
export function sortTabsBySite(tabs, classify = byDomain) {
  const keyed = tabs.map((tab, i) => {
    const c = classify(tab.url || tab.pendingUrl);
    return { tab, i, domain: c?.domain ?? '', title: c?.title ?? '' };
  });
  keyed.sort((a, b) =>
    (a.domain === '') - (b.domain === '')     // internal pages last
    || a.title.localeCompare(b.title)
    || a.domain.localeCompare(b.domain)       // google.co.uk vs google.com etc.
    || a.i - b.i);                            // original order within a site
  return keyed.map((k) => k.tab);
}

/** Deterministic group color from a hash of the domain (32-bit FNV-1a). */
export function getGroupColor(domain) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < domain.length; i++) {
    hash ^= domain.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return GROUP_COLORS[hash % GROUP_COLORS.length];
}
