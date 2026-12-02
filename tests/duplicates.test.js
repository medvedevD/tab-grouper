import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDuplicateTabs } from '../duplicates.js';

const tab = (id, url, extra = {}) => ({ id, url, active: false, pinned: false, ...extra });

test('keeps the leftmost copy by default', () => {
  const tabs = [tab(1, 'https://a.com/'), tab(2, 'https://b.com/'), tab(3, 'https://a.com/'), tab(4, 'https://a.com/')];
  assert.deepEqual(findDuplicateTabs(tabs), [3, 4]);
});

test('keeps the active copy', () => {
  const tabs = [tab(1, 'https://a.com/'), tab(2, 'https://a.com/', { active: true })];
  assert.deepEqual(findDuplicateTabs(tabs), [1]);
});

test('keeps a pinned copy and never closes pinned tabs', () => {
  const tabs = [
    tab(1, 'https://a.com/'),
    tab(2, 'https://a.com/', { pinned: true }),
    tab(3, 'https://b.com/', { pinned: true }),
    tab(4, 'https://b.com/', { active: true }),
  ];
  assert.deepEqual(findDuplicateTabs(tabs), [1]);
});

test('different query or hash is not a duplicate', () => {
  const tabs = [tab(1, 'https://a.com/?q=1'), tab(2, 'https://a.com/?q=2'), tab(3, 'https://a.com/#x')];
  assert.deepEqual(findDuplicateTabs(tabs), []);
});

test('uses pendingUrl for loading tabs and skips empty URLs', () => {
  const tabs = [tab(1, 'https://a.com/'), tab(2, '', { pendingUrl: 'https://a.com/' }), tab(3, ''), tab(4, '')];
  assert.deepEqual(findDuplicateTabs(tabs), [2]);
});
