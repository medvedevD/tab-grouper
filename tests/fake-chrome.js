// Minimal in-memory model of the chrome.tabs / chrome.tabGroups APIs used by
// background.js. It follows Chrome's rules closely enough for integration tests:
// group members are contiguous, empty groups disappear, -1 means "at the end".

const NONE = -1;

function event() {
  const listeners = [];
  return {
    listeners,
    addListener: (fn) => listeners.push(fn),
    emit: (...args) => listeners.map((fn) => fn(...args)),
  };
}

export function createFakeChrome() {
  let tabs = [];
  const groups = new Map();
  let nextTabId = 1;
  let nextGroupId = 100;
  let settings = {};
  let session = {};

  const reindex = () => tabs.forEach((t, i) => (t.index = i));
  const copy = (t) => ({ ...t });
  const byId = (id) => {
    const t = tabs.find((x) => x.id === id);
    if (!t) throw new Error(`No tab with id: ${id}.`);
    return t;
  };
  const dropEmptyGroups = () => {
    for (const id of groups.keys()) if (!tabs.some((t) => t.groupId === id)) groups.delete(id);
  };
  const lastIndexOfGroup = (gid) => tabs.findLastIndex((t) => t.groupId === gid);

  // Removes tabs from the strip and inserts them at `index` in the given order.
  const place = (moving, index) => {
    tabs = tabs.filter((t) => !moving.includes(t));
    const at = index < 0 || index > tabs.length ? tabs.length : index;
    tabs.splice(at, 0, ...moving);
    reindex();
  };

  const onUpdated = event();

  const chrome = {
    runtime: { id: 'test', onMessage: event() },
    commands: { onCommand: event() },
    storage: {
      sync: {
        get: async () => ({ ...settings }),
        set: async (changes) => { settings = { ...settings, ...changes }; },
      },
      session: {
        get: async (key) => (key in session ? { [key]: structuredClone(session[key]) } : {}),
        set: async (items) => Object.assign(session, structuredClone(items)),
        remove: async (key) => { delete session[key]; },
      },
    },
    windows: {
      get: async (id) => ({ id, type: 'normal' }),
      getLastFocused: async () => ({ id: 1, type: 'normal' }),
    },
    tabs: {
      onUpdated,
      query: async ({ active } = {}) =>
        tabs.filter((t) => active === undefined || t.active === active).map(copy),
      get: async (id) => copy(byId(id)),
      create: async ({ url, active = false }) => {
        const id = helpers.open({ url, active });
        return copy(byId(id));
      },
      remove: async (ids) => {
        for (const id of [ids].flat()) byId(id);
        tabs = tabs.filter((t) => ![ids].flat().includes(t.id));
        reindex();
        dropEmptyGroups();
      },
      move: async (ids, { index }) => {
        place([ids].flat().map(byId), index);
      },
      group: async ({ tabIds, groupId }) => {
        const moving = [tabIds].flat().map(byId);
        let gid = groupId;
        let index;
        if (gid != null) {
          if (!groups.has(gid)) throw new Error(`No group with id: ${gid}.`);
          moving.forEach((t) => (t.groupId = NONE));
          index = lastIndexOfGroup(gid) + 1;
          // place() removes the moving tabs first, so adjust for those before the group.
          index -= moving.filter((t) => t.index < index).length;
        } else {
          gid = nextGroupId++;
          groups.set(gid, { id: gid, windowId: 1, title: '', color: 'grey', collapsed: false });
          index = Math.min(...moving.map((t) => t.index));
          index -= moving.filter((t) => t.index < index).length;
        }
        moving.forEach((t) => (t.groupId = gid));
        place(moving, index);
        dropEmptyGroups();
        return gid;
      },
      ungroup: async (ids) => {
        for (const t of [ids].flat().map(byId)) {
          const gid = t.groupId;
          if (gid === NONE) continue;
          t.groupId = NONE;
          // Chrome moves the tab out to the right edge of its former group.
          const last = lastIndexOfGroup(gid);
          if (last >= 0) place([t], last + (t.index < last ? 0 : 1));
        }
        dropEmptyGroups();
      },
    },
    tabGroups: {
      TAB_GROUP_ID_NONE: NONE,
      query: async ({ title } = {}) =>
        [...groups.values()].filter((g) => title === undefined || g.title === title).map((g) => ({ ...g })),
      get: async (id) => {
        if (!groups.has(id)) throw new Error(`No group with id: ${id}.`);
        return { ...groups.get(id) };
      },
      update: async (id, props) => {
        if (!groups.has(id)) throw new Error(`No group with id: ${id}.`);
        Object.assign(groups.get(id), props);
      },
      move: async (id, { index }) => {
        place(tabs.filter((t) => t.groupId === id), index);
      },
    },
  };

  // ---------- Test helpers ----------

  const helpers = {
    chrome,
    reset(urls, newSettings = {}) {
      tabs = [];
      groups.clear();
      session = {};
      settings = newSettings;
      for (const u of urls) helpers.open(u);
    },
    setSettings(s) {
      settings = s;
    },
    // Opens a tab at the end. `u` is a URL or { url, pinned, active }.
    open(u) {
      const spec = typeof u === 'string' ? { url: u } : u;
      const tab = { id: nextTabId++, windowId: 1, index: tabs.length, url: '', pinned: false, active: false, groupId: NONE, ...spec };
      tabs.push(tab);
      return tab.id;
    },
    // Changes a tab's URL and fires tabs.onUpdated like Chrome does.
    navigate(id, url) {
      const tab = byId(id);
      tab.url = url;
      onUpdated.emit(id, { url }, copy(tab));
    },
    // Runs a popup action through runtime.onMessage and waits for the reply.
    send(type) {
      return new Promise((resolve) => {
        for (const fn of chrome.runtime.onMessage.listeners) {
          fn({ type, windowId: 1 }, { id: 'test' }, resolve);
        }
      });
    },
    // Compact view of the strip: "url" or "[group title] url", pinned marked with *.
    layout() {
      return tabs.map((t) => {
        const host = t.url.replace(/^https?:\/\//, '').replace(/\/$/, '');
        const g = t.groupId === NONE ? '' : `[${groups.get(t.groupId).title}] `;
        return `${t.pinned ? '*' : ''}${g}${host}`;
      });
    },
    groups: () => [...groups.values()].map((g) => ({ ...g })),
  };
  return helpers;
}
