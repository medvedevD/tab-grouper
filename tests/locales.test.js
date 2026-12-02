// Checks that every locale has the same keys and that every key used by the
// pages, scripts and manifest exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const locales = Object.fromEntries(
  readdirSync(new URL('_locales/', root)).map((lang) => [lang, JSON.parse(read(`_locales/${lang}/messages.json`))]),
);
const english = locales.en;

test('all locales have exactly the English keys', () => {
  const keys = Object.keys(english).sort();
  for (const [lang, messages] of Object.entries(locales)) {
    assert.deepEqual(Object.keys(messages).sort(), keys, lang);
  }
});

test('placeholders match across locales', () => {
  for (const [lang, messages] of Object.entries(locales)) {
    for (const [key, { placeholders }] of Object.entries(messages)) {
      assert.deepEqual(placeholders, english[key].placeholders, `${lang}.${key}`);
    }
  }
});

test('every key used in HTML, JS and the manifest exists', () => {
  const used = new Set();
  for (const file of ['popup.html', 'options.html']) {
    for (const m of read(file).matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) used.add(m[1]);
  }
  for (const file of ['popup.js', 'options.js']) {
    for (const m of read(file).matchAll(/\bt\('([A-Za-z0-9_]+)'/g)) used.add(m[1]);
    // t(cond ? 'a' : 'b') and showList(..., 'key')
    for (const m of read(file).matchAll(/'([a-z][A-Za-z]+)'/g)) if (m[1] in english) used.add(m[1]);
  }
  for (const m of read('manifest.json').matchAll(/__MSG_([A-Za-z0-9_]+)__/g)) used.add(m[1]);
  // tPlural fallbacks
  for (const key of ['closedDuplicates', 'tabs', 'groupSites']) used.add(`${key}_other`);
  // popup.js builds `undo_${action}` from the undoable actions in background.js.
  for (const m of read('background.js').matchAll(/undoable\('([a-z]+)'/g)) used.add(`undo_${m[1]}`);

  const missing = [...used].filter((k) => !(k in english));
  assert.deepEqual(missing, []);
});
