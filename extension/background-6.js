// Rename this file (and its entry in browser-manifest.json) whenever it changes:
// after an update, browsers keep running the old code under the same name, even
// after a restart and with a new version number.

// Serves the palette (colors.toml, kept fresh by the plugin's Service.qml)
// and the per-site on/off list to content scripts, and draws the toolbar icon.
// The settings themselves are changed in popup.js.

self.importScripts?.('palette-2.js'); // Firefox gets it from its manifest instead

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  // A visible page asks whether its palette is still current. If not, the new one
  // is saved, which every open page hears of, so that they all change together.
  // The tab that asked is also told, in case it missed that.
  if (msg?.type === 'owt-check') {
    readPalette().then((toml) => {
      if (toml === msg.toml || !themeColors(toml)) return;
      chrome.storage.local.set({ toml });
      return chrome.tabs.sendMessage(sender.tab.id, { type: 'owt-refresh' });
    }).catch(() => {}); // closed by now
    return;
  }
  if (msg?.type !== 'owt-init') return;
  (async () => {
    const [toml, stored] = await Promise.all([readPalette(), chrome.storage.local.get(['disabled', 'toml'])]);
    const enabled = !msg.host || !(stored.disabled || []).includes(msg.host);
    reply({ toml, enabled });
    if (toml && toml !== stored.toml) chrome.storage.local.set({ toml });
    showIcon(toml);
    // A tab's own icon is reset on navigation, so the top frame asks again.
    // Turned on again from another tab: only a tab that was grey gets its own
    // icon, and keeps getting it, because it no longer follows the global one.
    // The space after its title marks it.
    if (sender.tab && sender.frameId === 0) try {
      const tabId = sender.tab.id, colors = enabled ? themeColors(toml) : GREY;
      if (!colors || (enabled && await chrome.action.getTitle({ tabId }) === ON)) return;
      await chrome.action.setIcon({ tabId, imageData: icon(colors) });
      await chrome.action.setTitle({ tabId, title: enabled ? ON + ' ' : OFF });
    } catch {} // closed by now
  })();
  return true; // async reply
});

// The keyboard shortcut does what the popup's switch for the site does. It has no
// key until one is chosen in the browser's shortcut settings.
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'toggle-site' || !/^https?:/.test(tab?.url)) return;
  const { host } = new URL(tab.url), { disabled = [] } = await chrome.storage.local.get('disabled');
  await chrome.storage.local.set({ disabled: disabled.includes(host) ? disabled.filter((h) => h !== host) : [...disabled, host] });
  chrome.tabs.reload(tab.id);
});

// Listening is enough to have Firefox wait with an update until it's restarted. A
// new copy in an open page can't tell our colors on an editor from the site's.
chrome.runtime.onUpdateAvailable.addListener(() => {});

// A page the browser starts with (a link from another program, a web app) can be
// there before we are, and then has no script of ours. So once per start, add it
// to the open pages; where it already is, it does nothing. (onStartup isn't sent
// to extensions loaded from a flags file.)
if (chrome.scripting) chrome.storage.session.get('started').then(async ({ started }) => {
  if (started) return;
  await chrome.storage.session.set({ started: true });
  const { js } = chrome.runtime.getManifest().content_scripts[0];
  for (const { id } of await chrome.tabs.query({})) {
    chrome.scripting.executeScript({ target: { tabId: id, allFrames: true }, files: js, injectImmediately: true }).catch(() => {}); // not a website
  }
});

const ON = 'Web Theme for Omarchy', OFF = `${ON} (off for this site)`;

// --- the icon: a browser window with lines of text, in the theme's colors ---
const GREY = { accent: '#8c8c8c', background: '#3c3c3c', green: '#b4b4b4', red: '#b4b4b4', yellow: '#b4b4b4' };

// The same shapes as in art/: [color, x, y, width, height, radius]
const SHAPES = {
  16: [['accent', 1, 1, 14, 14, 3], ['background', 2, 5, 12, 9, 2], ['green', 4, 7, 8, 2, 1], ['red', 4, 10, 5, 2, 1]],
  32: [['accent', 2, 3, 28, 26, 5], ['background', 4, 10, 24, 17, 3], ['green', 7, 12, 18, 3, 1.5], ['red', 7, 17, 11, 3, 1.5], ['yellow', 7, 22, 15, 3, 1.5]],
};

function icon(colors) {
  return Object.fromEntries([16, 32].map((size) => {
    const x = new OffscreenCanvas(size, size).getContext('2d');
    for (const [color, ...box] of SHAPES[size]) {
      x.fillStyle = colors[color] || colors.accent || colors.foreground;
      x.beginPath();
      x.roundRect(...box);
      x.fill();
    }
    return [size, x.getImageData(0, 0, size, size)];
  }));
}

let shown = '';
function showIcon(toml) {
  if (!toml || toml === shown) return;
  const colors = themeColors(toml);
  if (!colors) return; // half-written
  shown = toml;
  chrome.action.setIcon({ imageData: icon(colors) });
}
readPalette().then(showIcon);
