// Pure module with no Chrome APIs: custom group rules and tab classification.
//
// A rule puts several sites into one group with a custom name, e.g.
//   code: github.com, gitlab.com
// Every other site gets its own group named after the domain.
import { getRegistrableDomain, getGroupTitle } from './domain.js';

export const MAX_RULE_NAME = 40;

/** Keeps only well-formed rules: { name, domains[] } with a non-empty name and domains. */
export function normalizeRules(raw) {
  if (!Array.isArray(raw)) return [];
  const rules = [];
  const seen = new Set();
  for (const r of raw) {
    const name = typeof r?.name === 'string' ? r.name.trim().slice(0, MAX_RULE_NAME) : '';
    const domains = Array.isArray(r?.domains) ? [...new Set(r.domains.filter((d) => typeof d === 'string' && d))] : [];
    if (!name || !domains.length || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    rules.push({ name, domains });
  }
  return rules;
}

/**
 * Parses the rules text field: one rule per line, "name: site, site, ...".
 * Sites may be domains, subdomains or URLs; each is reduced to its registrable domain.
 * Lines with the same name are merged. Returns { values, invalid }.
 */
export function parseRules(text, extraSuffixes = []) {
  const byName = new Map(); // lowercased name -> { name, domains }
  const invalid = [];
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    const colon = line.indexOf(':');
    // A bare URL ("https://...") has a colon too, but no name before it.
    const isBareUrl = line.slice(colon + 1).startsWith('//');
    const name = colon > 0 && !isBareUrl ? line.slice(0, colon).trim() : '';
    const sites = name ? line.slice(colon + 1).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) : [];
    const domains = sites.map((s) => {
      const host = s.replace(/^\*\./, '');
      if (/\s/.test(host)) return null;
      const d = getRegistrableDomain(host.includes('://') ? host : `https://${host}`, extraSuffixes);
      return d && !d.includes('%') ? d : null;
    });
    if (!name || name.length > MAX_RULE_NAME || !domains.length || domains.includes(null)) {
      invalid.push(line);
      continue;
    }
    const key = name.toLowerCase();
    if (!byName.has(key)) byName.set(key, { name, domains: [] });
    const rule = byName.get(key);
    rule.domains = [...new Set([...rule.domains, ...domains])];
  }
  return { values: [...byName.values()], invalid };
}

/** Turns rules back into the text field format. */
export function formatRules(rules) {
  return rules.map((r) => `${r.name}: ${r.domains.join(', ')}`).join('\n');
}

/**
 * Returns a function that classifies a tab URL for grouping:
 *   { domain, key, title, seed, rule } or null for browser-internal pages.
 * key identifies the group, title is its name, seed picks its color.
 * With titleStyle 'none' title is still the site name (for previews);
 * groupTitle() decides what goes on the group itself.
 * If a site appears in several rules, the first rule wins.
 */
export function createClassifier({ extraSuffixes = [], titleStyle = 'name', groupRules = [] } = {}) {
  const ruleFor = new Map();
  for (const r of groupRules) for (const d of r.domains) if (!ruleFor.has(d)) ruleFor.set(d, r.name);

  return (url) => {
    const domain = getRegistrableDomain(url, extraSuffixes);
    if (!domain) return null;
    const name = ruleFor.get(domain);
    if (name) return { domain, key: `rule:${name.toLowerCase()}`, title: name, seed: `rule:${name.toLowerCase()}`, rule: true };
    return { domain, key: domain, title: getGroupTitle(domain, titleStyle === 'none' ? 'name' : titleStyle), seed: domain, rule: false };
  };
}

/**
 * Plans grouping for the tabs of one window (in tab order). Shared by
 * background.js (to group) and the popup (to preview), so they always agree.
 * Returns:
 *   plans:    buckets that get a group: { key, title, seed, rule, domain, tabs }
 *   singles:  buckets that stay ungrouped (too few tabs or excluded sites)
 *   pinned:   number of pinned tabs (never touched)
 *   internal: number of browser pages (chrome://, about: ...) that are skipped
 */
export function planGroups(tabs, settings) {
  const classify = createClassifier(settings);
  const excluded = new Set(settings.excludedDomains ?? []);
  const buckets = new Map();
  const singles = [];
  let pinned = 0;
  let internal = 0;

  for (const tab of tabs) {
    if (tab.pinned) {
      pinned++;
      continue;
    }
    const c = classify(tab.url || tab.pendingUrl);
    if (!c) {
      internal++;
      continue;
    }
    if (excluded.has(c.domain)) {
      singles.push({ ...c, tabs: [tab] });
      continue;
    }
    if (!buckets.has(c.key)) buckets.set(c.key, { ...c, tabs: [] });
    buckets.get(c.key).tabs.push(tab);
  }

  const plans = [];
  for (const bucket of buckets.values()) {
    (bucket.tabs.length >= (settings.minTabs ?? 2) ? plans : singles).push(bucket);
  }

  // If two sites produce the same title (google.com and google.co.uk), or a site
  // clashes with a custom group, sites use their full domain so groups don't merge.
  const titleCounts = new Map();
  for (const p of plans) titleCounts.set(p.title, (titleCounts.get(p.title) ?? 0) + 1);
  for (const p of plans) if (titleCounts.get(p.title) > 1 && !p.rule) p.title = p.domain;

  if (settings.sortGroups ?? true) plans.sort((a, b) => a.title.localeCompare(b.title));
  return { plans, singles, pinned, internal };
}

/** The title to put on a group: custom groups keep their name, sites get none with titleStyle 'none'. */
export function groupTitle(bucket, titleStyle) {
  return bucket.rule || titleStyle !== 'none' ? bucket.title : '';
}

/**
 * Works out which site or custom group each existing tab group belongs to.
 * A titled group belongs to the bucket with that title (titleToKey: title -> key).
 * An untitled group belongs to a site when all its tabs are of that site; tabs in
 * `ignore` (ones that just navigated elsewhere) don't count unless they are all it has.
 * keyOf(tab) returns the tab's bucket key or null.
 * Returns Map groupId -> key; groups not in it are the user's own and are left alone.
 */
export function findGroupOwners(groups, tabs, keyOf, titleToKey, ignore = new Set()) {
  const owners = new Map();
  for (const g of groups) {
    if (g.title) {
      if (titleToKey.has(g.title)) owners.set(g.id, titleToKey.get(g.title));
      continue;
    }
    const members = tabs.filter((t) => t.groupId === g.id);
    const counted = members.some((t) => !ignore.has(t.id)) ? members.filter((t) => !ignore.has(t.id)) : members;
    const keys = new Set(counted.map(keyOf));
    const [key] = keys;
    if (keys.size === 1 && key != null) owners.set(g.id, key);
  }
  return owners;
}
