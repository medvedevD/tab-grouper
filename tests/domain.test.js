import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getRegistrableDomain, getGroupTitle, getGroupColor, GROUP_COLORS, sortTabsBySite,
} from '../domain.js';

test('sort by site: alphabetical, original order within a site, internal pages last', () => {
  const tabs = [
    { id: 1, url: 'https://www.youtube.com/watch?v=a' },
    { id: 2, url: 'chrome://settings' },
    { id: 3, url: 'https://mail.google.com/' },
    { id: 4, url: 'https://github.com/a' },
    { id: 5, url: 'https://youtube.com/b' },
    { id: 6, url: 'about:blank' },
    { id: 7, url: 'https://docs.google.com/' },
    { id: 8, url: '', pendingUrl: 'https://news.bbc.co.uk/' },
  ];
  assert.deepEqual(sortTabsBySite(tabs).map((t) => t.id), [8, 4, 3, 7, 1, 5, 2, 6]);
});

test('www. is ignored', () => {
  assert.equal(getRegistrableDomain('https://www.google.com/search?q=1'), 'google.com');
});

test('subdomains collapse to eTLD+1', () => {
  assert.equal(getRegistrableDomain('https://mail.google.com/mail/u/0/'), 'google.com');
  assert.equal(getRegistrableDomain('https://docs.google.com/'), 'google.com');
});

test('two-part suffixes', () => {
  assert.equal(getRegistrableDomain('https://bbc.co.uk/'), 'bbc.co.uk');
  assert.equal(getRegistrableDomain('https://news.bbc.co.uk/sport'), 'bbc.co.uk');
  assert.equal(getRegistrableDomain('https://www.mercadolivre.com.br/'), 'mercadolivre.com.br');
  assert.equal(getRegistrableDomain('https://lista.mercadolivre.com.br/x'), 'mercadolivre.com.br');
  assert.equal(getRegistrableDomain('https://www.mercadolibre.com.ar/'), 'mercadolibre.com.ar');
});

test('localhost', () => {
  assert.equal(getRegistrableDomain('http://localhost:3000/app'), 'localhost');
});

test('IP addresses are returned as is', () => {
  assert.equal(getRegistrableDomain('http://192.168.1.10:8080/'), '192.168.1.10');
  assert.equal(getRegistrableDomain('http://[::1]:5173/'), '[::1]');
});

test('internal and non-web URLs are skipped', () => {
  for (const url of [
    'chrome://settings', 'chrome-extension://abcdef/popup.html', 'about:blank',
    'file:///Users/me/a.html', 'edge://flags', 'view-source:https://a.com',
    '', undefined, 'not a url',
  ]) {
    assert.equal(getRegistrableDomain(url), null, String(url));
  }
});

test('case and trailing dot are normalized', () => {
  assert.equal(getRegistrableDomain('https://WWW.GitHub.COM./x'), 'github.com');
});

test('group title is the domain without its suffix', () => {
  assert.equal(getGroupTitle('google.com'), 'google');
  assert.equal(getGroupTitle('bbc.co.uk'), 'bbc');
  assert.equal(getGroupTitle('mercadolivre.com.br'), 'mercadolivre');
  assert.equal(getGroupTitle('localhost'), 'localhost');
  assert.equal(getGroupTitle('192.168.1.10'), '192.168.1.10');
});

test('extra suffixes from the settings', () => {
  assert.equal(getRegistrableDomain('https://shop.jumia.com.ng/'), 'com.ng');
  assert.equal(getRegistrableDomain('https://shop.jumia.com.ng/', ['com.ng']), 'jumia.com.ng');
});

test('"full domain" title style', () => {
  assert.equal(getGroupTitle('bbc.co.uk', 'domain'), 'bbc.co.uk');
  assert.equal(getGroupTitle('google.com', 'name'), 'google');
});

test('color is deterministic and valid', () => {
  const c = getGroupColor('github.com');
  assert.equal(getGroupColor('github.com'), c);
  assert.ok(GROUP_COLORS.includes(c));
});
