// Pure module with no Chrome APIs: finds duplicate tabs.

/**
 * Returns the ids of tabs to close so that each URL stays open once.
 * Tabs match when their URLs are identical (including query and hash).
 * Which copy is kept: the active tab, else a pinned one, else the leftmost.
 * Pinned tabs are never closed.
 * tabs: tabs of one window in their current order.
 */
export function findDuplicateTabs(tabs) {
  const byUrl = new Map();
  for (const tab of tabs) {
    const url = tab.url || tab.pendingUrl;
    if (!url) continue;
    if (!byUrl.has(url)) byUrl.set(url, []);
    byUrl.get(url).push(tab);
  }

  const toClose = [];
  for (const copies of byUrl.values()) {
    if (copies.length < 2) continue;
    const keep = copies.find((t) => t.active) ?? copies.find((t) => t.pinned) ?? copies[0];
    for (const t of copies) if (t !== keep && !t.pinned) toClose.push(t.id);
  }
  return toClose;
}
