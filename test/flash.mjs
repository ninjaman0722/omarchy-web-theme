// How long raw site colors are on screen while a page streams in.
// Usage: node flash.mjs [project dir] [port]
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import http from 'node:http';
import { launch, load, sleep } from './ext.mjs';
const proj = resolve(process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..')), port = Number(process.argv[3] || 9421);
const { testExtension } = await import(pathToFileURL(join(proj, 'test/ext.mjs')));
const { send, ev, ws } = await launch(port, ...load(testExtension()), '--window-size=1200,900');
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
ws.close(); server.close();
process.exit(0);
