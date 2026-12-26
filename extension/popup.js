// The toolbar button's popup: the theme on or off for this site, and the
// setting for icons from other servers.
const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;

// Where the theme is off, the popup is plain grey, dark or light like the page.
const DARK = { background: '#1f1f1f', raised: '#2c2c2c', foreground: '#e8e8e8', dim: '#ababab', accent: '#a0a0a0' };
const LIGHT = { background: '#ffffff', raised: '#f0f0f0', foreground: '#1f1f1f', dim: '#5c5c5c', accent: '#6e6e6e' };

function paint(colors) {
  for (const name of ['background', 'raised', 'foreground', 'dim', 'accent', 'green', 'red', 'yellow']) {
    document.documentElement.style.setProperty(`--${name}`, colors[name] || colors.accent);
  }
}

async function theme() {
  const v = themeColors(await (await fetch('colors.toml', { cache: 'no-store' })).text().catch(() => ''));
  return v && {
    ...v, accent: v.accent || v.foreground, dim: v.light_foreground,
    // As a card on the page, unless the theme has none that shows.
    raised: v.lighter_background && v.lighter_background !== v.background ? v.lighter_background
      : `color-mix(in srgb, ${v.background}, ${v.foreground} 8%)`,
  };
}

async function start() {
  // The address is only there for the tab the button was clicked on (activeTab).
  const [[tab], { disabled = [], crossIcons }, themed] = await Promise.all([
    chrome.tabs.query({ active: true, currentWindow: true }), store.get(['disabled', 'crossIcons']), theme().catch(() => null)]);
  const url = tab?.url && new URL(tab.url), host = /^https?:$/.test(url?.protocol) && url.host;
  // Browser pages have no script of ours to ask.
  const dark = await chrome.tabs.sendMessage(tab?.id, { type: 'owt-dark' }, { frameId: 0 })
    .catch(() => null) ?? matchMedia('(prefers-color-scheme: dark)').matches;
  const box = $('site');
  const show = () => {
    paint(box.checked && themed || (dark ? DARK : LIGHT));
    $('state').textContent = !host ? "Can't be turned on or off here" : box.checked ? 'Themed' : "Shown in the site's own colors";
  };

  if (host) {
    $('host').textContent = $('host').title = host;
    box.checked = !disabled.includes(host);
    box.disabled = false;
  }
  show();
  box.addEventListener('change', async () => {
    show();
    const { disabled: now = [] } = await store.get('disabled');
    const others = now.filter((h) => h !== host);
    await store.set({ disabled: box.checked ? others : [...others, host] });
    chrome.tabs.reload(tab.id);
  });

  // Open tabs follow this through chrome.storage.onChanged.
  $('icons').checked = !!crossIcons;
  $('icons').addEventListener('change', (e) => store.set({ crossIcons: e.target.checked }));
}

start();
