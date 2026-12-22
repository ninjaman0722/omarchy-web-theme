// How long raw site colors are on screen while a page streams in.
// Usage: node flash.mjs [project dir] [port]
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import http from 'node:http';
const proj = resolve(process.argv[2] || '.'), port = Number(process.argv[3] || 9421);
const { testExtension } = await import(pathToFileURL(join(proj, 'test/ext.mjs')));
const ext = testExtension();
const browser = spawn('chromium', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'owt-f-'))}`,
  `--load-extension=${ext}`, `--disable-extensions-except=${ext}`, '--disable-features=DisableLoadExtensionCommandLineSwitch', '--no-first-run', '--window-size=1200,900', 'about:blank'], { stdio: 'ignore', detached: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 60; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.some((t) => t.type === 'page')) break; } catch {} await sleep(200); }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result.result?.value;
// Samples right after each frame is painted: is any .card still white, or html unpainted?
const sampler = `<script>window.S=[];(function f(){requestAnimationFrame(()=>{const c=new MessageChannel();c.port1.onmessage=()=>{const e=[...document.querySelectorAll('.card')];const raw=e.filter(x=>getComputedStyle(x).backgroundColor==='rgb(250, 250, 250)').length;const h=![document.documentElement,document.body].some(e=>e&&getComputedStyle(e).backgroundColor==='rgb(46, 52, 64)');S.push([performance.now(),raw,h,e.length]);};c.port2.postMessage(0);f()})})()</script>`;
const head = `<!doctype html><html><head><style>body{background:#fff;color:#111}.card{background:#fafafa;padding:8px}</style>${sampler}</head><body>`;
const card = (n) => `<div class=card>card <b>x</b></div>`.repeat(n);
const server = http.createServer(async (q, s) => {
  s.setHeader('content-type', 'text/html');
  s.write(head);
  if (q.url.startsWith('/stream')) { for (let i = 0; i < 10; i++) { s.write(card(60)); await sleep(150); } s.end(); }
  else s.end(card(20) + `<script>setInterval(()=>{if(document.querySelectorAll('.card').length<200)document.body.insertAdjacentHTML('beforeend','${card(5)}')},100)</script>`);
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/`;
for (const p of ['stream', 'stream?2', 'spa', 'spa?2']) {
  await send('Page.navigate', { url: base + p }); await sleep(4500);
  const S = await ev('S');
  let rawMs = 0, htmlMs = 0;
  for (let i = 0; i < S.length - 1; i++) { const d = S[i + 1][0] - S[i][0]; if (S[i][1]) rawMs += d; if (S[i][2]) htmlMs += d; }
  console.log(`${p.padEnd(9)} frames ${S.length} | raw cards on screen ${Math.round(rawMs)} ms | page background unthemed ${Math.round(htmlMs)} ms`);
}
ws.close(); server.close(); try { process.kill(-browser.pid, 'SIGKILL'); } catch {}
process.exit(0);
