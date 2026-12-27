// Gives each test its own copy of extension/ with a fixed Nord palette, so
// tests never depend on (or overwrite) the palette the theme service keeps live.
// Also starts the browser they run in.
import { spawn } from 'node:child_process';
import { cpSync, copyFileSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Everything a run makes goes here. When it ends, also after a crash (the next
// run would talk to this browser), the browsers are stopped and this is removed.
const tmp = mkdtempSync(join(tmpdir(), 'owt-'));
const browsers = [];
process.on('exit', () => {
  browsers.forEach((b) => b.kill());
  try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch {}
});

export function testExtension() {
  const dir = join(mkdtempSync(join(tmp, 'ext-')), 'extension');
  cpSync(join(here, '..', 'extension'), dir, { recursive: true });
  // Installed as manifest.json, the way sync-extension.sh does.
  renameSync(join(dir, 'browser-manifest.json'), join(dir, 'manifest.json'));
  copyFileSync(join(here, 'nord.toml'), join(dir, 'colors.toml'));
  return dir;
}

export const load = (ext) => [`--load-extension=${ext}`, `--disable-extensions-except=${ext}`, '--disable-features=DisableLoadExtensionCommandLineSwitch'];

export function connect(url) {
  const ws = new WebSocket(url); let id = 0; const pend = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  // Some of a browser's own workers refuse the connection: no answer, then.
  const ready = new Promise((r) => { ws.addEventListener('open', r); ws.addEventListener('error', r); });
  const send = async (method, params = {}) => { await ready; if (ws.readyState !== 1) return { result: {} }; return new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }); };
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.result?.value;
  return { send, ev, ws };
}

// Headless Chromium (or $BROWSER), and the connection to its one blank tab.
export async function launch(port, ...flags) {
  const browser = spawn(process.env.BROWSER || 'chromium', ['--headless=new', `--remote-debugging-port=${port}`,
    `--user-data-dir=${mkdtempSync(join(tmp, 'profile-'))}`, '--no-first-run', ...flags, 'about:blank'], { stdio: 'ignore' });
  browsers.push(browser);
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {}
    if (!page) await sleep(200);
  }
  // Brave Origin starts with a window that isn't a real tab.
  if (page.url.includes('startup')) page = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  return { ...connect(page.webSocketDebuggerUrl), browser };
}
