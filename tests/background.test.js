// Integration tests: background.js running against an in-memory Chrome model.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { createFakeChrome } from './fake-chrome.js';

const fake = createFakeChrome();

before(async () => {
  globalThis.chrome = fake.chrome;
  await import('../background.js');
});

const AUTO_WAIT_MS = 800; // a bit longer than AUTO_DELAY_MS in background.js

test('group: alphabetical groups after pinned tabs, singles at the end', async () => {
  fake.reset([
    { url: 'https://pinned.com/', pinned: true },
    'https://youtube.com/a',
    'https://mail.google.com/',
    'https://single.org/',
    'https://www.youtube.com/b',
    'chrome://settings',
    'https://docs.google.com/',
  ]);
  const res = await fake.send('group');
  assert.equal(res.ok, true);
  assert.deepEqual(fake.layout(), [
    '*pinned.com',
    '[google] mail.google.com',
    '[google] docs.google.com',
    '[youtube] youtube.com/a',
    '[youtube] www.youtube.com/b',
    'single.org',
    'chrome://settings',
  ]);
});

test('group: running twice is idempotent', async () => {
  fake.reset(['https://a.com/1', 'https://b.com/1', 'https://a.com/2', 'https://b.com/2']);
  await fake.send('group');
  const first = fake.layout();
  const groupCount = fake.groups().length;
  await fake.send('group');
  assert.deepEqual(fake.layout(), first);
  assert.equal(fake.groups().length, groupCount);
});

test('group: respects excluded sites and minimum tabs', async () => {
  fake.reset(
    ['https://a.com/1', 'https://a.com/2', 'https://b.com/1', 'https://b.com/2', 'https://b.com/3'],
    { excludedDomains: ['a.com'], minTabs: 3 },
  );
  await fake.send('group');
  assert.deepEqual(fake.layout(), ['[b] b.com/1', '[b] b.com/2', '[b] b.com/3', 'a.com/1', 'a.com/2']);
});

test('ungroup: removes every group', async () => {
  fake.reset(['https://a.com/1', 'https://a.com/2']);
  await fake.send('group');
  await fake.send('ungroup');
  assert.equal(fake.groups().length, 0);
});

test('sort: lines up ungrouped tabs by site without creating groups', async () => {
  fake.reset([
    { url: 'https://pinned.com/', pinned: true },
    'https://youtube.com/a',
    'about:blank',
    'https://github.com/x',
    'https://mail.google.com/',
    'https://youtube.com/b',
  ]);
  await fake.send('sort');
  assert.equal(fake.groups().length, 0);
  assert.deepEqual(fake.layout(), [
    '*pinned.com', 'github.com/x', 'mail.google.com', 'youtube.com/a', 'youtube.com/b', 'about:blank',
  ]);
});

test('dedupe: closes duplicates and reports the count', async () => {
  fake.reset(['https://a.com/', 'https://b.com/', { url: 'https://a.com/', active: true }, 'https://a.com/']);
  const res = await fake.send('dedupe');
  assert.deepEqual(res, { ok: true, result: 2 });
  assert.deepEqual(fake.layout(), ['b.com', 'a.com']);
});

test('auto-group: off by default', async () => {
  fake.reset(['https://a.com/1']);
  fake.navigate(fake.open('chrome://newtab/'), 'https://a.com/2');
  await sleep(AUTO_WAIT_MS);
  assert.equal(fake.groups().length, 0);
});

test('auto-group: creates the group at the minimum, then adds new tabs', async () => {
  fake.reset(['https://a.com/1', 'https://other.com/'], { autoGroup: true });

  fake.navigate(fake.open('chrome://newtab/'), 'https://a.com/2');
  await sleep(AUTO_WAIT_MS);
  assert.deepEqual(fake.layout(), ['[a] a.com/1', '[a] a.com/2', 'other.com']);

  fake.navigate(fake.open('chrome://newtab/'), 'https://sub.a.com/3');
  await sleep(AUTO_WAIT_MS);
  assert.deepEqual(fake.layout(), ['[a] a.com/1', '[a] a.com/2', '[a] sub.a.com/3', 'other.com']);
});

test('auto-group: a tab that leaves its site leaves the group', async () => {
  fake.reset(['https://a.com/1', 'https://a.com/2', 'https://a.com/3'], { autoGroup: true });
  await fake.send('group');
  const [, second] = await fake.chrome.tabs.query({});
  fake.navigate(second.id, 'https://elsewhere.com/');
  await sleep(AUTO_WAIT_MS);
  const layout = fake.layout();
  assert.equal(layout.filter((l) => l.startsWith('[a]')).length, 2);
  assert.ok(layout.includes('elsewhere.com'));
});

test('auto-group: tabs in user groups are left alone', async () => {
  fake.reset(['https://a.com/1', 'https://b.com/1'], { autoGroup: true });
  // The user puts b.com into their own group "Work".
  const [, b] = await fake.chrome.tabs.query({});
  const work = await fake.chrome.tabs.group({ tabIds: [b.id] });
  await fake.chrome.tabGroups.update(work, { title: 'Work' });

  fake.navigate(b.id, 'https://a.com/2');
  await sleep(AUTO_WAIT_MS);
  assert.deepEqual(fake.layout(), ['a.com/1', '[Work] a.com/2']);
});

test('group: custom rules combine sites into one named group', async () => {
  fake.reset(
    ['https://github.com/a', 'https://news.com/1', 'https://gitlab.com/b', 'https://news.com/2', 'https://solo.com/'],
    { groupRules: [{ name: 'Code', domains: ['github.com', 'gitlab.com'] }] },
  );
  await fake.send('group');
  assert.deepEqual(fake.layout(), [
    '[Code] github.com/a', '[Code] gitlab.com/b', '[news] news.com/1', '[news] news.com/2', 'solo.com',
  ]);
});

test('group: a site named like a custom group keeps its full domain', async () => {
  fake.reset(
    ['https://code.org/1', 'https://code.org/2', 'https://github.com/', 'https://gitlab.com/'],
    { groupRules: [{ name: 'code', domains: ['github.com', 'gitlab.com'] }] },
  );
  await fake.send('group');
  const titles = fake.groups().map((g) => g.title).sort();
  assert.deepEqual(titles, ['code', 'code.org']);
});

test('auto-group: a new tab joins its custom group', async () => {
  fake.reset(['https://github.com/', 'https://gitlab.com/'], {
    autoGroup: true,
    groupRules: [{ name: 'Code', domains: ['github.com', 'gitlab.com', 'bitbucket.org'] }],
  });
  await fake.send('group');
  fake.navigate(fake.open('chrome://newtab/'), 'https://bitbucket.org/');
  await sleep(AUTO_WAIT_MS);
  assert.deepEqual(fake.layout(), ['[Code] github.com', '[Code] gitlab.com', '[Code] bitbucket.org']);
});

test('undo: restores the layout before grouping', async () => {
  fake.reset(['https://b.com/1', 'https://a.com/1', 'https://b.com/2', 'https://a.com/2']);
  const before = fake.layout();
  await fake.send('group');
  assert.notDeepEqual(fake.layout(), before);
  assert.deepEqual(await fake.send('undo'), { ok: true, result: 'group' });
  assert.deepEqual(fake.layout(), before);
  assert.equal(fake.groups().length, 0);
});

test('undo: restores groups after ungrouping, with title, color and collapsed state', async () => {
  fake.reset(['https://a.com/1', 'https://a.com/2', 'https://b.com/1', 'https://b.com/2']);
  await fake.send('group');
  const [, , b] = await fake.chrome.tabs.query({});
  await fake.chrome.tabGroups.update(b.groupId, { color: 'pink', collapsed: true });
  const before = fake.layout();

  await fake.send('ungroup');
  await fake.send('undo');
  assert.deepEqual(fake.layout(), before);
  const bGroup = fake.groups().find((g) => g.title === 'b');
  assert.equal(bGroup.color, 'pink');
  assert.equal(bGroup.collapsed, true);
});

test('undo: reopens tabs closed as duplicates in their old places', async () => {
  fake.reset(['https://a.com/', 'https://b.com/', 'https://a.com/', 'https://c.com/']);
  await fake.send('dedupe');
  assert.deepEqual(fake.layout(), ['a.com', 'b.com', 'c.com']);
  await fake.send('undo');
  assert.deepEqual(fake.layout(), ['a.com', 'b.com', 'a.com', 'c.com']);
});

test('undo: a no-op action keeps the previous undo step, undo works once', async () => {
  fake.reset(['https://b.com/', 'https://a.com/']);
  await fake.send('sort');
  assert.deepEqual(fake.layout(), ['a.com', 'b.com']);
  await fake.send('dedupe'); // nothing to close
  assert.deepEqual(await fake.send('undo'), { ok: true, result: 'sort' });
  assert.deepEqual(fake.layout(), ['b.com', 'a.com']);
  assert.deepEqual(await fake.send('undo'), { ok: true, result: null });
});

test('undo: keeps tabs opened after the action', async () => {
  fake.reset(['https://b.com/', 'https://a.com/']);
  await fake.send('sort');
  fake.open('https://new.com/');
  await fake.send('undo');
  assert.deepEqual(fake.layout(), ['b.com', 'a.com', 'new.com']);
});

test('group: titleStyle none leaves site groups untitled, reruns reuse them', async () => {
  fake.reset(
    ['https://a.com/1', 'https://github.com/', 'https://b.com/1', 'https://a.com/2', 'https://gitlab.com/', 'https://b.com/2'],
    { titleStyle: 'none', groupRules: [{ name: 'Code', domains: ['github.com', 'gitlab.com'] }] },
  );
  await fake.send('group');
  const first = fake.layout();
  assert.deepEqual(first, [
    '[] a.com/1', '[] a.com/2', '[] b.com/1', '[] b.com/2', '[Code] github.com', '[Code] gitlab.com',
  ]);
  const ids = fake.groups().map((g) => g.id).sort();
  assert.equal(ids.length, 3);

  await fake.send('group');
  assert.deepEqual(fake.layout(), first);
  assert.deepEqual(fake.groups().map((g) => g.id).sort(), ids);
});

test('group: switching from no names back to names titles the same groups', async () => {
  fake.reset(['https://a.com/1', 'https://a.com/2'], { titleStyle: 'none' });
  await fake.send('group');
  const [group] = fake.groups();
  await fake.chrome.storage.sync.set({ titleStyle: 'name' });
  await fake.send('group');
  assert.deepEqual(fake.groups().map((g) => [g.id, g.title]), [[group.id, 'a']]);
});

test('group: an untitled group of different sites is the user\'s and is left alone', async () => {
  fake.reset(['https://a.com/1', 'https://b.com/1', 'https://c.com/1'], { titleStyle: 'none' });
  const [a, b] = await fake.chrome.tabs.query({});
  const mine = await fake.chrome.tabs.group({ tabIds: [a.id, b.id] });
  await fake.send('group');
  assert.deepEqual(fake.groups().map((g) => g.id), [mine]);
});

test('auto-group: with no names, a new tab joins its site\'s untitled group', async () => {
  fake.reset(['https://a.com/1', 'https://a.com/2', 'https://other.com/'], { titleStyle: 'none', autoGroup: true });
  await fake.send('group');
  const [group] = fake.groups();
  fake.navigate(fake.open('chrome://newtab/'), 'https://a.com/3');
  await sleep(AUTO_WAIT_MS);
  assert.equal(fake.groups().length, 1);
  const inGroup = (await fake.chrome.tabs.query({})).filter((t) => t.groupId === group.id).map((t) => t.url);
  assert.deepEqual(inGroup, ['https://a.com/1', 'https://a.com/2', 'https://a.com/3']);
});
