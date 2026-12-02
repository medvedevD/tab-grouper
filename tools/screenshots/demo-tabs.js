// The window shown in the README screenshots: a typical mix of sites, out of order.
// Favicons are drawn as plain letter badges (fav = [letter, color]).
export const DEMO_TABS = [
  { url: 'https://github.com/medvedevD/tab-grouper/pulls', title: 'Pull requests', fav: ['G', '#24292f'], active: true },
  { url: 'https://www.youtube.com/watch?v=1', title: 'Conference talk', fav: ['Y', '#e62117'] },
  { url: 'https://mail.google.com/mail/u/0/', title: 'Inbox (3)', fav: ['M', '#ea4335'] },
  { url: 'https://www.figma.com/file/abc', title: 'Popup redesign', fav: ['F', '#a259ff'] },
  { url: 'https://stackoverflow.com/questions/1', title: 'How to sort tabs', fav: ['S', '#f48024'] },
  { url: 'https://docs.google.com/document/d/1', title: 'Release notes', fav: ['D', '#4285f4'] },
  { url: 'https://github.com/medvedevD/tab-grouper/issues', title: 'Issues', fav: ['G', '#24292f'] },
  { url: 'https://www.youtube.com/watch?v=2', title: 'Lo-fi beats', fav: ['Y', '#e62117'] },
  { url: 'https://en.wikipedia.org/wiki/Tab', title: 'Tab (interface)', fav: ['W', '#636466'] },
  { url: 'https://www.figma.com/file/def', title: 'Icons', fav: ['F', '#a259ff'] },
  { url: 'https://calendar.google.com/', title: 'Calendar', fav: ['C', '#1a73e8'] },
  { url: 'https://gist.github.com/x', title: 'gist: notes', fav: ['G', '#24292f'] },
  { url: 'https://www.youtube.com/watch?v=1', title: 'Conference talk', fav: ['Y', '#e62117'] },
].map((tab, index) => ({ id: index + 1, index, windowId: 1, pinned: false, active: false, ...tab }));
