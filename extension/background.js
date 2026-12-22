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
