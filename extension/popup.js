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

const light = (c) => [0.2126, 0.7152, 0.0722].reduce((sum, k, i) => {
  const v = parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
  return sum + k * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
}, 0.05);
const contrast = (a, b) => Math.max(light(a), light(b)) / Math.min(light(a), light(b));

async function theme() {
  const v = themeColors(await (await fetch('colors.toml', { cache: 'no-store' })).text().catch(() => ''));
  return v && {
    ...v, accent: v.accent || v.foreground,
    // A few themes' second text color can't be read on their background.
    dim: [v.background, v.lighter_background || v.background].some((c) => contrast(v.light_foreground, c) < 3) ? v.foreground : v.light_foreground,
    // As a card on the page, unless the theme has none that shows.
    raised: v.lighter_background && v.lighter_background !== v.background ? v.lighter_background
      : `color-mix(in srgb, ${v.background}, ${v.foreground} 8%)`,
  };
}

async function start() {
  $('version').textContent = `v${chrome.runtime.getManifest().version}`;
  // The address is only there for the tab the button was clicked on (activeTab).
  const [[tab], { disabled = [], crossIcons }, themed] = await Promise.all([
    chrome.tabs.query({ active: true, currentWindow: true }), store.get(['disabled', 'crossIcons']), theme().catch(() => null)]);
  const url = tab?.url && new URL(tab.url), host = /^https?:$/.test(url?.protocol) && url.host;
  let dark = matchMedia('(prefers-color-scheme: dark)').matches;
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

  // Browser pages have no script of ours to ask, and a busy page answers late.
  const asked = chrome.tabs.sendMessage(tab?.id, { type: 'owt-dark' }, { frameId: 0 })
    .then((d) => { dark = d ?? dark; show(); }).catch(show);
  await Promise.race([asked, new Promise((ok) => setTimeout(ok, 50))]);
  show();
}

start();
