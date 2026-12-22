// Loads the unpacked extension in headless Chromium and checks that pages get
// repainted, and that swapping colors.toml is picked up live.
// Usage: node test/smoke.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { testExtension } from './ext.mjs';
const ext = testExtension();
const profile = mkdtempSync(join(tmpdir(), 'owt-'));
const port = 9333;
const browser = spawn('chromium', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  `--load-extension=${ext}`, `--disable-extensions-except=${ext}`,
  '--disable-features=DisableLoadExtensionCommandLineSwitch', '--no-first-run', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); }
}
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.result.value;

const html = `<html><head><style>
  .row { padding: 8px; transition: background-color .3s }
  .row:hover { background: #f6f8fa }
  .btn:hover { background: #1a7f37 !important }
  a:hover { color: #cf222e !important }
</style></head><body style="background:#fff;color:#111">
  <div class="row" id="row">hover row</div>
  <a id="far" href="#" style="display:block;margin-top:40px;color:#0645ad">far link</a>
  <h1>Hello</h1><p style="color:#666">secondary</p><a href="#" style="color:#0645ad">link</a>
  <button class="btn" style="background:#2da44e;color:#fff;border:1px solid #1a7f37">Go</button></body></html>`;
const server = (await import('node:http')).createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(html); });
await new Promise((r) => server.listen(0, r));
const url = `http://127.0.0.1:${server.address().port}/`;

const probe = `JSON.stringify([...document.querySelectorAll('body,h1,p,a,button')].map(e => {
  const c = getComputedStyle(e); return e.tagName + ' bg=' + c.backgroundColor + ' fg=' + c.color; }))`;

await send('Page.navigate', { url });
await sleep(1500);
console.log('palette in repo:', JSON.parse(await evaluate(probe)));

// Hover: the site's :hover colors should show up, mapped to the palette.
const center = (sel) => evaluate(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`);
const hover = async (sel) => {
  const [x, y] = await center(sel);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await sleep(150);
};
const bgOf = (sel) => evaluate(`getComputedStyle(document.querySelector('${sel}')).backgroundColor`);
const fgOf = (sel) => evaluate(`getComputedStyle(document.querySelector('${sel}')).color`);
console.log('row at rest:', await bgOf('#row'));
await hover('#row');
console.log('row hovered (site: #f6f8fa):', await bgOf('#row'));
await hover('button');
console.log('row after leaving:', await bgOf('#row'), '| button hovered (site: darker green):', await bgOf('button'));
await hover('#far');
console.log('button after leaving:', await bgOf('button'), '| link hovered (site: red):', await fgOf('#far'));
await hover('h1');
console.log('link after leaving:', await fgOf('#far'));

// The site recolors an element itself: it should be re-mapped (red -> palette red).
await evaluate(`document.querySelector('button').style.backgroundColor = '#cf222e'`);
await sleep(300);
console.log('site turned button red:', await evaluate(`getComputedStyle(document.querySelector('button')).backgroundColor`));

// Swap the palette the way the theme service does, then simulate a refocus.
const original = readFileSync(join(ext, 'colors.toml'));
copyFileSync('/usr/share/omarchy/themes/catppuccin-latte/colors.toml', join(ext, 'colors.toml'));
await evaluate(`window.dispatchEvent(new Event('focus'))`);
await sleep(1000);
console.log('after switching to catppuccin-latte:', JSON.parse(await evaluate(probe)));
writeFileSync(join(ext, 'colors.toml'), original);

ws.close(); server.close(); browser.kill();
