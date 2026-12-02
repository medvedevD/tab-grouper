import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS, normalizeSettings, parseDomainList, parseSuffixList,
} from '../settings.js';

test('empty storage yields the defaults', () => {
  assert.deepEqual(normalizeSettings({}), { ...DEFAULT_SETTINGS });
  assert.deepEqual(normalizeSettings(), { ...DEFAULT_SETTINGS });
});

test('garbage in storage is replaced with defaults', () => {
  const s = normalizeSettings({
    minTabs: 'abc', titleStyle: 'weird', sortGroups: 'yes',
    excludedDomains: 'google.com', extraSuffixes: [1, 'com.ng', 'com.ng'],
  });
  assert.equal(s.minTabs, 2);
  assert.equal(s.titleStyle, 'name');
  assert.equal(s.sortGroups, true);
  assert.deepEqual(s.excludedDomains, []);
  assert.deepEqual(s.extraSuffixes, ['com.ng']);
});

test('minTabs is clamped to 2..20', () => {
  assert.equal(normalizeSettings({ minTabs: 0 }).minTabs, 2);
  assert.equal(normalizeSettings({ minTabs: '5' }).minTabs, 5);
  assert.equal(normalizeSettings({ minTabs: 99 }).minTabs, 20);
});

test('exclusions are reduced to the registrable domain', () => {
  const { values, invalid } = parseDomainList(
    'https://mail.google.com/inbox\nYouTube.com\n*.bbc.co.uk\n# comment\n\nlocalhost\nnot a domain',
  );
  assert.deepEqual(values, ['google.com', 'youtube.com', 'bbc.co.uk', 'localhost']);
  assert.deepEqual(invalid, ['not a domain']);
});

test('lines with spaces or %-encoding are rejected, IDNs are accepted', () => {
  const { values, invalid } = parseDomainList('bad host\nfoo%20bar.com\nяндекс.рф');
  assert.deepEqual(values, ['xn--d1acpjx3f.xn--p1ai']);
  assert.deepEqual(invalid, ['bad host', 'foo%20bar.com']);
});

test('exclusions respect extra suffixes', () => {
  assert.deepEqual(parseDomainList('shop.jumia.com.ng').values, ['com.ng']);
  assert.deepEqual(parseDomainList('shop.jumia.com.ng', ['com.ng']).values, ['jumia.com.ng']);
});

test('suffix list parsing', () => {
  const { values, invalid } = parseSuffixList('com.ng\n.CO.KE\ncom.ng\nng\na.b.c');
  assert.deepEqual(values, ['com.ng', 'co.ke']);
  assert.deepEqual(invalid, ['ng', 'a.b.c']);
});

test('titleStyle accepts name, domain and none', () => {
  for (const style of ['name', 'domain', 'none']) assert.equal(normalizeSettings({ titleStyle: style }).titleStyle, style);
});
