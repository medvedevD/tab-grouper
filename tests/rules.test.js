import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRules, normalizeRules, formatRules, createClassifier, planGroups } from '../rules.js';
import { normalizeSettings } from '../settings.js';
import { sortTabsBySite } from '../domain.js';

test('parseRules: names, sites, URLs, merging and comments', () => {
  const { values, invalid } = parseRules([
    'Code: github.com, https://gitlab.com/x, gist.github.com',
    '# a comment',
    '',
    'video: youtube.com,twitch.tv',
    'code: bitbucket.org',
  ].join('\n'));
  assert.deepEqual(values, [
    { name: 'Code', domains: ['github.com', 'gitlab.com', 'bitbucket.org'] },
    { name: 'video', domains: ['youtube.com', 'twitch.tv'] },
  ]);
  assert.deepEqual(invalid, []);
});

test('parseRules: rejects lines without a name, sites or with a bad site', () => {
  const { values, invalid } = parseRules('github.com\n: a.com\nnews:\nx: bad host\nhttps://a.com/b');
  assert.deepEqual(values, []);
  assert.deepEqual(invalid, ['github.com', ': a.com', 'news:', 'x: bad host', 'https://a.com/b']);
});

test('parseRules respects extra suffixes', () => {
  assert.deepEqual(parseRules('shop: jumia.com.ng', ['com.ng']).values, [{ name: 'shop', domains: ['jumia.com.ng'] }]);
});

test('formatRules round-trips', () => {
  const rules = [{ name: 'code', domains: ['github.com', 'gitlab.com'] }];
  assert.deepEqual(parseRules(formatRules(rules)).values, rules);
});

test('normalizeRules drops malformed and duplicate rules', () => {
  assert.deepEqual(
    normalizeRules([
      { name: ' code ', domains: ['github.com', 'github.com', 5] },
      { name: 'CODE', domains: ['gitlab.com'] },
      { name: '', domains: ['a.com'] },
      { name: 'empty', domains: [] },
      'junk',
    ]),
    [{ name: 'code', domains: ['github.com'] }],
  );
  assert.deepEqual(normalizeRules('nope'), []);
});

test('classifier: rules win over domains, the first rule wins', () => {
  const classify = createClassifier({
    groupRules: [
      { name: 'Code', domains: ['github.com'] },
      { name: 'Other', domains: ['github.com', 'gitlab.com'] },
    ],
  });
  assert.deepEqual(classify('https://gist.github.com/'), {
    domain: 'github.com', key: 'rule:code', title: 'Code', seed: 'rule:code', rule: true,
  });
  assert.equal(classify('https://gitlab.com/').title, 'Other');
  assert.deepEqual(classify('https://mail.google.com/'), {
    domain: 'google.com', key: 'google.com', title: 'google', seed: 'google.com', rule: false,
  });
  assert.equal(classify('chrome://settings'), null);
});

test('sort by site puts sites of one rule together', () => {
  const tabs = [
    { id: 1, url: 'https://github.com/' },
    { id: 2, url: 'https://bbc.co.uk/' },
    { id: 3, url: 'https://gitlab.com/' },
  ];
  const classify = createClassifier({ groupRules: [{ name: 'zz-code', domains: ['github.com', 'gitlab.com'] }] });
  assert.deepEqual(sortTabsBySite(tabs, classify).map((t) => t.id), [2, 1, 3]);
});

test('planGroups: groups, singles, pinned and browser pages', () => {
  const tabs = [
    { url: 'https://pinned.com/', pinned: true },
    { url: 'https://youtube.com/a' },
    { url: 'chrome://settings' },
    { url: 'https://github.com/' },
    { url: 'https://youtube.com/b' },
    { url: 'https://gitlab.com/' },
    { url: 'https://solo.org/' },
    { url: 'https://skip.com/1' },
    { url: 'https://skip.com/2' },
  ];
  const settings = normalizeSettings({
    excludedDomains: ['skip.com'],
    groupRules: [{ name: 'code', domains: ['github.com', 'gitlab.com'] }],
  });
  const { plans, singles, pinned, internal } = planGroups(tabs, settings);
  assert.deepEqual(plans.map((p) => [p.title, p.tabs.length]), [['code', 2], ['youtube', 2]]);
  assert.deepEqual(singles.map((s) => s.domain).sort(), ['skip.com', 'skip.com', 'solo.org']);
  assert.equal(pinned, 1);
  assert.equal(internal, 1);
});
