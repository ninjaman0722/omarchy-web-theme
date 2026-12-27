// The page a browser starts with is themed too, on every start, as a tab and as a
// web app. Usage: node test/start.mjs   (BROWSER=... for another one)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { testExtension, load, connect, sleep } from './ext.mjs';
const port = 9347, flags = load(testExtension()), dir = mkdtempSync(join(tmpdir(), 'owt-start-'));
const server = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end('<body style="background:#fff;color:#111">hi'); });
await new Promise((r) => server.listen(0, r));
const url = `http://127.0.0.1:${server.address().port}/`;
let failed = 0;
for (const how of ['tab', 'web app']) for (const n of [1, 2, 3]) {
  const browser = spawn(process.env.BROWSER || 'chromium', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${join(dir, how)}`, '--no-first-run',
    ...flags.filter((f) => !f.includes('except')), (how === 'tab' ? '' : '--app=') + url], { stdio: 'ignore', detached: true });
  let page, color = 'no page';
  for (let i = 0; i < 50 && !page; i++) { await sleep(200); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.url === url); } catch {} }
  if (page) { const c = connect(page.webSocketDebuggerUrl); await sleep(2500); color = await c.ev('getComputedStyle(document.body).backgroundColor'); c.ws.close(); }
  const ok = color === 'rgb(46, 52, 64)'; if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  first page, ${how}, start ${n}  (${color})`);
  for (const signal of ['SIGTERM', 'SIGKILL']) { try { process.kill(-browser.pid, signal); } catch {} await sleep(1500); }
}
server.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
