// Minimal stand-in for the chrome.* APIs the popup uses, so it can be rendered
// in a plain page for screenshots. Loaded before popup.js; ?lang=en|ru picks the locale.
import { DEMO_TABS } from './demo-tabs.js';

const lang = new URLSearchParams(location.search).get('lang') || 'en';
const req = new XMLHttpRequest();
req.open('GET', `/_locales/${lang}/messages.json`, false);
req.send();
const messages = JSON.parse(req.responseText);

const noop = () => {};
globalThis.chrome = {
  i18n: {
    getUILanguage: () => lang,
    getMessage(key, subs = []) {
      const m = messages[key];
      if (!m) return '';
      let text = m.message;
      for (const [name, ph] of Object.entries(m.placeholders || {})) {
        const i = Number(ph.content.slice(1)) - 1;
        text = text.replaceAll(`$${name}$`, subs[i] ?? '');
      }
      return text;
    },
  },
  storage: {
    sync: { get: async () => ({}), set: async () => {} },
    session: { get: async () => ({}) },
    onChanged: { addListener: noop },
  },
  windows: { getCurrent: async () => ({ id: 1 }) },
  tabs: { query: async () => DEMO_TABS.map((t) => ({ ...t })) },
  commands: {
    getAll: async () => [
      { name: 'group-tabs', shortcut: '⌥⇧G' },
      { name: 'sort-tabs', shortcut: '⌥⇧S' },
      { name: 'close-duplicates', shortcut: '⌥⇧D' },
      { name: 'ungroup-tabs', shortcut: '⌥⇧U' },
    ],
  },
  runtime: { sendMessage: async () => ({ ok: true }), openOptionsPage: noop },
};
