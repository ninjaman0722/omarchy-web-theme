// Rename this file (and its entry in browser-manifest.json) whenever it changes:
// after an update, browsers keep running the old code under the same name, even
// after a restart and with a new version number.

// Serves the palette (colors.toml, kept fresh by the plugin's Service.qml)
// and the per-site on/off list to content scripts.

async function readPalette() {
  try {
    const res = await fetch(chrome.runtime.getURL('colors.toml'), { cache: 'no-store' });
    return res.ok ? await res.text() : '';
  } catch {
    return ''; // content.js treats an empty palette as "do nothing"
  }
}

async function disabledHosts() {
  const { disabled = [] } = await chrome.storage.local.get('disabled');
  return disabled;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== 'owt-init') return;
  (async () => {
    const enabled = !msg.host || !(await disabledHosts()).includes(msg.host);
    // Badges reset on navigation, so the top frame re-marks disabled sites.
    if (sender.tab && sender.frameId === 0) {
      chrome.action.setBadgeText({ tabId: sender.tab.id, text: enabled ? '' : 'off' });
    }
    const toml = await readPalette();
    reply({ toml, enabled });
    if (toml && toml !== (await chrome.storage.local.get('toml')).toml) chrome.storage.local.set({ toml });
  })();
  return true; // async reply
});

// Toolbar click toggles the current site and reloads the tab.
// (activeTab is what makes tab.url available here.)
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.url) return;
  const host = new URL(tab.url).host;
  if (!host) return; // file://, about:, etc.
  let disabled = await disabledHosts();
  disabled = disabled.includes(host) ? disabled.filter((h) => h !== host) : [...disabled, host];
  await chrome.storage.local.set({ disabled });
  chrome.tabs.reload(tab.id);
});

// Checkbox in the toolbar button's menu, off by default: reading an icon from
// another server takes a request that names the site being visited. Open tabs
// follow the setting through chrome.storage.onChanged.
const MENU = 'cross-icons';
const menuReady = (async () => {
  const { crossIcons = false } = await chrome.storage.local.get('crossIcons');
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: MENU, type: 'checkbox', checked: crossIcons, contexts: ['action'],
    title: "Repaint icons from other servers (they see which site you're on)",
  });
})();
chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== MENU) return;
  await chrome.storage.local.set({ crossIcons: info.checked });
  await menuReady; // built from the old setting if this click started the worker
  chrome.contextMenus.update(MENU, { checked: info.checked });
});
