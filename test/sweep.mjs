// Sweep: load framework-heavy sites with the extension off and on, and report
// page errors that only happen with it on, plus how much was themed.
// Usage: node test/sweep.mjs
import { testExtension, launch, load, sleep } from './ext.mjs';
const ext = testExtension();
const SITES = [
  'https://www.reddit.com/r/linux/', 'https://www.twitch.tv/directory', 'https://github.com/basecamp/omarchy',
  'https://stackoverflow.com/questions', 'https://react.dev/', 'https://vuejs.org/', 'https://svelte.dev/',
  'https://angular.dev/', 'https://nextjs.org/', 'https://tailwindcss.com/', 'https://stripe.com/',
  'https://linear.app/', 'https://www.bbc.com/news', 'https://www.amazon.com/', 'https://www.google.com/search?q=omarchy',
  'https://developer.mozilla.org/en-US/', 'https://www.npmjs.com/package/react', 'https://discord.com/',
  'https://www.youtube.com/results?search_query=omarchy', 'https://news.ycombinator.com/',
];

async function run(withExt, port) {
  const { send, ev, ws, browser } = await launch(port, ...(withExt ? load(ext) : ['--disable-extensions']), // the flags file may load the installed one
    '--window-size=1500,1000', '--mute-audio');
  let errors = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').split('\n')[0].slice(0, 160));
  });
  await send('Runtime.enable'); await send('Performance.enable');
  const out = {};
  for (const url of SITES) {
    errors = [];
    await send('Page.navigate', { url });
    await sleep(6000);
    const m0 = Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map((x) => [x.name, x.value]));
    await ev(`(async () => { for (let i = 0; i < 10; i++) { scrollBy(0, 400); await new Promise(r => setTimeout(r, 120)); } })()`);
    await sleep(1500);
    const m1 = Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map((x) => [x.name, x.value]));
    const info = await ev(`JSON.stringify({ els: document.querySelectorAll('*').length, owt: new Set([...document.querySelectorAll('[data-owt]')].map(e => e.getAttribute('data-owt'))).size,
      custom: [...document.querySelectorAll('*')].filter(e => e.localName.includes('-')).length, bg: [document.body, document.documentElement].map(e => e && getComputedStyle(e).backgroundColor).find(b => b === 'rgb(46, 52, 64)') || getComputedStyle(document.documentElement).backgroundColor, sheets: document.styleSheets.length, locked: [...document.styleSheets].filter(s => { try { s.cssRules; return false } catch { return true } }).length,
      textLen: document.body ? document.body.innerText.length : 0 })`);
    out[url] = { loadMs: Math.round((m0.ScriptDuration + m0.RecalcStyleDuration + m0.LayoutDuration) * 1000), errors: [...new Set(errors)], scrollScriptMs: Math.round((m1.ScriptDuration - m0.ScriptDuration) * 1000), scrollStyleMs: Math.round((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000), ...JSON.parse(info || '{}') };
  }
  ws.close();
  browser.kill();
  return out;
}

const [off, on] = [await run(false, 9371), await run(true, 9372)];
for (const url of SITES) {
  const a = off[url], b = on[url];
  const newErrors = b.errors.filter((e) => !a.errors.includes(e));
  const textDrop = a.textLen ? Math.round((1 - b.textLen / a.textLen) * 100) : 0;
  console.log(`${url.replace(/^https:\/\/(www\.)?/, '').slice(0, 38).padEnd(38)} els ${String(b.els).padStart(5)} custom ${String(b.custom).padStart(4)} rules ${String(b.owt).padStart(4)} | load ${String(a.loadMs).padStart(5)}→${String(b.loadMs).padStart(5)}ms | scroll style ${String(a.scrollStyleMs).padStart(4)}→${String(b.scrollStyleMs).padStart(4)}ms script ${String(a.scrollScriptMs).padStart(4)}→${String(b.scrollScriptMs).padStart(4)}ms | text ${textDrop > 20 ? 'DROP ' + textDrop + '%' : 'ok'} | sheets ${b.sheets} unreadable ${b.locked} | themed ${b.bg === 'rgb(46, 52, 64)' ? 'yes' : 'NO ' + b.bg}`);
  for (const e of newErrors) console.log('     NEW ERROR with extension:', e);
}
process.exit(0);
