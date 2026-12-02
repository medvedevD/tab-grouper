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
    return { domain, key: domain, title: getGroupTitle(domain, titleStyle), seed: domain, rule: false };
  };
}
