// Regression tests from the Gemini Neon audit. Each case is a bug that once
// shipped; all should print PASS. Usage: node test/regressions.mjs
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

import { testExtension } from './ext.mjs';
const ext = testExtension();
const port = 9345;
const browser = spawn('chromium', ['--headless=new', `--remote-debugging-port=${port}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'owt-reg-'))}`, `--load-extension=${ext}`,
  `--disable-extensions-except=${ext}`, '--disable-features=DisableLoadExtensionCommandLineSwitch',
  '--no-first-run', '--window-size=1200,900', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(url) {
  const ws = new WebSocket(url); let id = 0; const pend = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  const ready = new Promise((r) => ws.addEventListener('open', r));
  const send = async (method, params = {}) => { await ready; return new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }); };
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.result?.value;
  return { send, ev, ws };
}
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const page = connect(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);

const L = 'background:#fff;color:#111';
const blackPng = `(()=>{const c=document.createElement('canvas');c.width=120;c.height=30;const x=c.getContext('2d');x.fillStyle='#111';x.fillRect(10,5,60,20);return c.toDataURL()})()`;

const pages = {
  big: `<body style="background:#fff;color:#111">${'<div>x</div>'.repeat(500)}</body>`,
  text: `<body style="background:#fff"><p id=strong style="color:#111">strong</p><p id=sec style="color:#666">sec</p><p id=dim style="color:#888">dim</p></body>`,
  svg: `<body style="background:#fff"><svg width=100 height=100><defs><linearGradient id=g><stop offset=0 stop-color=red /><stop offset=1 stop-color=blue /></linearGradient></defs><rect id=r width=100 height=100 fill="url(#g)"/></svg></body>`,
  sw: `<html><style>#app{position:fixed;inset:0;background:#fff;color:#111} html.dark #app{background:#0d1117;color:#e6edf3}</style><body><div id=app>hello</div></body></html>`,
  chip: `<body style="background:#fff"><div id=card style="background:#f6f8fa;padding:20px"><span id=chip style="background:rgba(0,0,0,0.06);padding:4px">chip</span></div></body>`,
  attr: `<html><style>
    #panel { padding: 20px } #page[theater] #panel { background: #000 }
    .card { padding: 10px } .card[hovered] { background: rgb(58, 47, 37) }
  </style><body style="background:#0f0f0f;color:#f1f1f1"><div id=page><div id=panel>panel</div><div class=card id=card>card</div></div></body></html>`,
  theaterbox: `<body style="background:#0f0f0f;color:#f1f1f1;margin:0"><div id=app style="min-height:200vh"><div id=box style="background:#000;height:85vh">video area</div><p>below</p></div></body>`,
  glow: `<body style="background:#0f0f0f;color:#f1f1f1"><canvas id=glow width=110 height=75 style="width:1100px;height:750px;pointer-events:none"></canvas><canvas id=game width=300 height=150 style="width:300px;height:150px"></canvas></body>`,
  custom: `<body style="background:#fff;color:#111"><my-card id=mc style="--x: 1; display:block; padding:10px">custom element text</my-card></body>`,
  inherit: `<body style="background:#fff;color:#111"><div id=ia style="padding:20px">hover me</div><div id=ib>plain text</div></body>`,
  pseudo: `<style>#b1::before{content:"NEW";background:#1a7f37;color:#fff}</style><body style="background:#fff;color:#111"><span id=b1>x</span></body>`,
  scrim: `<body style="background:#fff;color:#111"><div id=sc style="background:#fff;padding:10px">card</div></body>`,
  shadow: `<body style="background:#fff;color:#111"><div id=host></div><script>document.getElementById('host').attachShadow({mode:'open'}).innerHTML='<style>button{padding:20px;background:#eee;border:0;margin:0} button:hover{background:#cf222e}</style><button id=sb1>one</button><button id=sb2>two</button>';</script></body>`,
  oklch: `<body style="background:#fff;color:#111"><div id=og style="height:50px;background:linear-gradient(in oklab, oklch(0.95 0.05 240), oklch(0.8 0.15 240))">g</div></body>`,
  spec: `<style>my-box.dark{display:block;background:#fff !important;color:#000 !important}</style><body style="background:#f0f0f0;color:#111"><my-box class=dark id=mb>box</my-box></body>`,
  vars: `<style>:root{--accent:#0969da} .btn{background:var(--accent);color:#fff;padding:8px;display:inline-block}</style><body style="background:#fff;color:#111"><span class=btn id=vb>btn</span></body>`,
  editor: `<body style="background:#fff;color:#111"><div id=ed contenteditable style="padding:20px"><p>Hello <b>bold</b></p></div></body>`,
  nested: `<body style="background:#fff;color:#111"><div id=nd style="padding:20px"><p id=np>Hello <b id=nb>bold</b></p></div><p id=naway style="margin-top:300px">x</p></body>`,
  grad: `<body style="background:#fff;color:#111"><div id=gb style="background-image:linear-gradient(90deg,#1a73e8,#6a3de8);color:#fff;padding:10px">Gradient button</div></body>`,
  hero: `<body style="background:#fff;color:#111"><div id=hh style="background-image:url('data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2210%22 height=%2210%22%3E%3Crect width=%2210%22 height=%2210%22 fill=%22%23123%22/%3E%3C/svg%3E');padding:60px"><h1 id=ht style="color:#fff">Hero</h1></div><div id=tex style="background-image:url('data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2210%22 height=%2210%22/%3E');padding:10px"><p id=texp>dark text on a light texture</p></div></body>`,
  trans: `<style>body{background:#fff;color:#111}p,a,.card{transition:all .3s}.card{background:#f6f8fa;padding:10px}</style><body><p id=tp style="color:#111">strong text</p><div class=card id=tc style="color:#111">card</div></body>`,
  toggle: `<style>input:checked + .s{background:#1a73e8}.s{display:inline-block;width:60px;height:30px;background:#ccc}</style><body style="background:#fff;color:#111"><label><input type=checkbox id=ti><span class=s id=ts></span></label></body>`,
  latecss: `<body style="background:#fff;color:#111"><div class=card id=lc>card text</div></body>`,
  stylemut: `<body style="background:#fff">${'<div>x</div>'.repeat(3000)}</body>`,
  yt: `<body style="background:#0f0f0f;color:#f1f1f1">
    <div id=ambient style="background:rgb(10,25,54);padding:10px">ambient-tinted description</div>
    <div id=layer style="background:rgba(213,100,40,0.4);padding:10px">thumbnail-tinted hover layer</div>
    <button id=go style="background:#2da44e;color:#fff">real green button</button>
    <svg width=40 height=30><path id=logo d="M0 0h40v30H0z" fill="#ff0033"/></svg></body>`,
  active: `<style>#b{padding:20px;background:#eee;border:0}#b:active{background:#cf222e}</style><body style="${L}"><button id=b>x</button>`,
  closed: `<body style="${L}"><div id=h></div><script>window.sr=document.getElementById('h').attachShadow({mode:'closed'});sr.innerHTML='<p id=p style="background:#fff;color:#111;padding:9px">closed</p>'</script>`,
  shpseudo: `<body style="${L}"><div id=h></div><script>document.getElementById('h').attachShadow({mode:'open'}).innerHTML='<style>#p::before{content:"NEW";background:#ffffcc;color:#111}</style><p id=p>x</p>'</script>`,
  edcolor: `<body style="${L}"><div id=e contenteditable><p><span id=s style="color:#000000">explicit black</span></p></div>`,
  edmerge: `<style>#e p{color:#333} #e h2{color:#777;font-size:30px}</style><body style="${L}"><div id=e contenteditable><p id=p1>one</p><h2 id=p2>two</h2></div>`,
  edplain: `<body style="${L}"><div id=e contenteditable><p>one</p><h2 id=p2>two</h2></div>`,
  dmode: `<body style="${L}"><p id=x>text <b>b</b></p><script>document.designMode='on'</script>`,
  edlate: `<body style="${L}"><div id=e><p style="margin:3px">hello <b>b</b></p></div>`,
  copy: `<body style="${L}"><p id=c>copy <b>this</b> text</p><div id=t contenteditable>target</div>`,
  aria: `<style>[role=tab]{padding:9px}[aria-selected=true]{background:#1a73e8;color:#fff}</style><body style="${L}"><div role=tab id=t aria-selected=false>tab</div>`,
  sibling: `<style>.on ~ #p{background:#fffbe6}</style><body style="${L}"><div id=t>t</div><div id=p>panel</div>`,
  has: `<style>#w:has(.on){background:#fffbe6}</style><body style="${L}"><div id=w><div id=t>t</div>panel</div>`,
  zneg: `<body style="${L}"><div id=z style="position:absolute;z-index:-1;left:0;top:0;width:300px;height:300px;background:#1a73e8"></div><div style="height:700px">hi</div>`,
  icon: `<body style="background:#fff;color:#111"><div id=o style="padding:20px"><button id=b style="background:none;border:0;padding:20px;color:inherit"><svg width=20 height=20><path id=p fill=currentColor d="M0 0h20v20H0z"/></svg></button><p id=q style="border:1px solid">bordered</p></div>${'<i>x </i>'.repeat(600)}`,
  placeholder: `<style>input{background:#fff;border:1px solid #ccc}</style><body style="${L}"><input id=i placeholder="Search here">`,
  shadowb: `<body style="${L}"><div id=d style="box-shadow:0 0 0 1px #d0d7de, 0 8px 24px #ffffff">ring</div>`,
  scheme: `<style>@media (prefers-color-scheme:dark){#d{background:#222;color:#eee}}</style><body style="${L}"><div id=d>x</div>`,
  srcdoc: `<body style="${L}"><iframe id=f srcdoc="<body style='background:#fff;color:#111'><p>in frame</p>"></iframe>`,
  tframe: `<body style="background:#cf222e;color:#fff"><iframe id=f src="/tinner"></iframe>`,
  tinner: `<body><p>widget</p>`,
  logo: `<body style="${L}"><img id=l><img id=ph><script>document.getElementById('l').src=${blackPng};</script>`,
  unsib: `<style>.on ~ #p{background:#fffbe6}</style><body style="${L}"><div id=t class=on>t</div><div id=p>panel</div>`,
  filt: `<body style="${L}"><img id=l style="filter:invert(1) sepia(1)"><script>document.getElementById('l').src=${blackPng};</script>`,
  copytr: `<body style="${L}"><p id=c style="transition:color 1s">copy text</p>`,
  theme: `<body style="${L}"><a id=a style="color:#cf222e">r</a><a id=y style="color:#b58900">y</a><a id=b style="color:#0969da">b</a><a id=g style="color:#1a7f37">g</a><a id=c style="color:#0e8a8a">c</a><a id=m style="color:#a626a4">m</a><div id=card style="background:#f6f8fa">card</div>`,
};
const server = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(pages[q.url.slice(1)] || ''); });
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/`;
const go = async (p) => { await page.send('Page.navigate', { url: base + p }); await sleep(1000); };
const cs = (sel, prop, ps) => page.ev(`getComputedStyle(document.querySelector('${sel}')${ps ? `, '${ps}'` : ''}).${prop}`);
const lum = (s) => { const [r, g, b] = s.match(/[\d.]+/g).map(Number); return r * 0.2126 + g * 0.7152 + b * 0.0722; };
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (${detail})`); if (!ok) failed++; };

// Disabled site: badge says "off" and the page is left alone.
await go('text');
let sw = null;
for (const t of (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === 'service_worker')) {
  const c = connect(t.webSocketDebuggerUrl);
  if (await c.ev(`chrome.runtime.getManifest().name`) === 'Omarchy Web Theme') sw = c; else c.ws.close();
}
await sw.ev(`chrome.storage.local.set({disabled: ['${new URL(base).host}']})`);
await go('text');
const badge = await sw.ev(`chrome.tabs.query({}).then(ts => chrome.action.getBadgeText({tabId: ts[0].id}))`);
const untouched = await cs('#strong', 'color');
check('disabled site: badge + untouched', badge === 'off' && untouched === 'rgb(17, 17, 17)', `badge=${badge} text=${untouched}`);
await sw.ev(`chrome.storage.local.set({disabled: []})`);
sw.ws.close();

// First mouse move on a big page must not change <body>'s color.
await go('big');
const b0 = await cs('body', 'color');
await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 20 });
await sleep(300);
const b1 = await cs('body', 'color');
check('body color stable on first hover', b0 === b1, `${b0} -> ${b1}`);

// Text hierarchy: strong >= secondary >= dim in brightness (dark palette).
await go('text');
const [st, se, di] = [await cs('#strong', 'color'), await cs('#sec', 'color'), await cs('#dim', 'color')];
check('dim never outshines secondary', lum(st) >= lum(se) && lum(se) >= lum(di), `${st} / ${se} / ${di}`);

// SVG gradient fills are left alone.
await go('svg');
const fill = await cs('#r', 'fill');
check('svg url() fill untouched', fill.startsWith('url('), fill);

// Site's own dark mode switch: full-screen surface maps to the page background.
await go('sw');
const light = await cs('#app', 'backgroundColor');
await page.ev(`document.documentElement.classList.add('dark')`);
await sleep(300);
const dark = await cs('#app', 'backgroundColor');
check('site dark switch keeps base bg', light === dark, `${light} -> ${dark}`);

// Translucent chip inside a card stays visible.
await go('chip');
const chip = await cs('#chip', 'backgroundColor');
const alpha = Number((chip.match(/rgba\([^)]*,\s*([\d.]+)\)/) || [, 1])[1]);
check('chip in card visible', alpha > 0.03, `card=${await cs('#card', 'backgroundColor')} chip=${chip}`);

// Scroll-linked CSS variable writes on <html> must not trigger full repaints.
await go('stylemut');
await page.send('Performance.enable');
const metric = async () => Object.fromEntries((await page.send('Performance.getMetrics')).result.metrics.map((m) => [m.name, m.value])).ScriptDuration;
const s0 = await metric();
await page.ev(`(async () => { for (let i = 0; i < 20; i++) { document.documentElement.style.setProperty('--y', i + 'px'); await new Promise(r => setTimeout(r, 50)); } })()`);
await sleep(200);
const scriptMs = Math.round((await metric() - s0) * 1000);
check('html style writes stay cheap', scriptMs < 100, `${scriptMs} ms script for 20 writes`);

// YouTube-style content-tinted surfaces stay neutral; real accents and logos keep their hue.
await go('yt');
const grey = (s) => { const [r, g, b] = s.match(/[\d.]+/g).map(Number); return Math.max(r, g, b) - Math.min(r, g, b) < 40; };
const amb = await cs('#ambient', 'backgroundColor');
check('dark tinted panel stays a neutral surface', grey(amb), amb);
const lay = await cs('#layer', 'backgroundColor');
check('half-transparent tinted layer stays neutral', grey(lay), lay);
const btn = await cs('#go', 'backgroundColor');
check('real green button stays green', !grey(btn), btn);
const logo = await cs('#logo', 'fill');
check('red logo stays red', !grey(logo) && Number(logo.match(/\d+/)[0]) > 150, logo);

// State switched with plain attributes (YouTube theater / hovered) gets themed too.
await go('attr');
await page.ev(`document.getElementById('page').setAttribute('theater', ''); document.getElementById('card').setAttribute('hovered', '')`);
await sleep(300);
const panelBg = await cs('#panel', 'backgroundColor'), cardBg = await cs('#card', 'backgroundColor');
const notRaw = (s) => !['rgb(0, 0, 0)', 'rgb(58, 47, 37)'].includes(s);
check('attribute-driven colors are themed', notRaw(panelBg) && notRaw(cardBg), `panel=${panelBg} card=${cardBg}`);

// A big black box (YouTube theater) covering most of the screen isn't the page background.
await go('theaterbox');
const appBg = await cs('body', 'backgroundColor'), boxBg = await cs('#box', 'backgroundColor');
await page.ev(`document.body.setAttribute('data-nav', '1')`); // triggers a full pass, like YouTube's navigation
await sleep(300);
const pText = await cs('p', 'color');
check('theater box not taken as page base', boxBg !== appBg && pText === 'rgb(216, 222, 233)', `body=${appBg} box=${boxBg} text=${pText}`);

// Stretched decorative canvas (ambient glow) hidden; a real canvas untouched.
await go('glow');
const glowVis = await cs('#glow', 'visibility'), gameVis = await cs('#game', 'visibility');
check('ambient glow hidden, real canvas kept', glowVis === 'hidden' && gameVis === 'visible', `glow=${glowVis} game=${gameVis}`);

// Custom elements (YouTube's ytd-*) are themed via the stylesheet; their
// own inline style is never touched (an inline color broke YouTube's renderer).
await go('custom');
const mcStyle = await page.ev(`document.getElementById('mc').getAttribute('style')`);
const mcColor = await cs('#mc', 'color');
check('custom element themed without touching its inline style', mcStyle === '--x: 1; display:block; padding:10px' && mcColor === 'rgb(216, 222, 233)', `style="${mcStyle}" color=${mcColor}`);

// --- round-2 audit ---
const ctr = (a, b) => { const L = (s) => { const [r, g, bb] = s.match(/[\d.]+/g).map(Number).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * bb; }; const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const centerOf = (expr) => page.ev(`(() => { const r = (${expr}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
const moveTo = async (x, y) => { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(250); };

// Inherited text keeps its color after hover, appended content and attribute flips.
await go('inherit');
let [ix, iy] = await centerOf(`document.getElementById('ia')`);
await moveTo(ix, iy); await moveTo(600, 800);
await page.ev(`document.body.appendChild(Object.assign(document.createElement('div'), { id: 'ic', textContent: 'added' })); document.getElementById('ib').setAttribute('data-x', '1')`);
await sleep(300);
const inh = [await cs('#ia', 'color'), await cs('#ic', 'color'), await cs('#ib', 'color')];
check('inherited text stays strong after partial redos', inh.every((c) => c === 'rgb(216, 222, 233)'), inh.join(' / '));

// ::before badge text readable on its own background.
await go('pseudo');
const pb = await cs('#b1', 'backgroundColor', '::before'), pt = await cs('#b1', 'color', '::before');
check('pseudo badge text readable on its own background', ctr(pb, pt) >= 3, `${pt} on ${pb} = ${ctr(pb, pt).toFixed(2)}:1`);

// A modal scrim doesn't become the page base.
await go('scrim');
const sc0 = await cs('#sc', 'backgroundColor');
await page.ev(`document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:fixed;inset:0;background:rgba(0,0,0,0.6)' })); document.body.classList.add('modal-open')`);
await sleep(500);
check('modal scrim not taken as page base', (await cs('#sc', 'backgroundColor')) === sc0, `${sc0} -> ${await cs('#sc', 'backgroundColor')}`);

// Hover moves between siblings inside a shadow root.
await go('shadow');
const sh = (id) => page.ev(`getComputedStyle(document.getElementById('host').shadowRoot.getElementById('${id}')).backgroundColor`);
const [s1x, s1y] = await centerOf(`document.getElementById('host').shadowRoot.getElementById('sb1')`);
const [s2x, s2y] = await centerOf(`document.getElementById('host').shadowRoot.getElementById('sb2')`);
await moveTo(s1x, s1y); await moveTo(s2x, s2y);
const sh1 = await sh('sb1'), sh2 = await sh('sb2');
check('shadow DOM sibling hover moves', sh1 !== sh2 && sh2 === 'rgb(191, 97, 106)', `sb1=${sh1} sb2=${sh2}`);

// oklch gradients get themed.
await go('oklch');
const og = await cs('#og', 'backgroundImage');
check('oklch gradient stops themed', !og.includes('oklch'), og.slice(0, 80));

// Site !important rules on custom elements don't beat the theme.
await go('spec');
const mbBg = await cs('#mb', 'backgroundColor');
check('custom element rule beats site !important', mbBg !== 'rgb(255, 255, 255)', mbBg);

// A color variable changed on <html> recolors the page.
await go('vars');
await page.ev(`document.documentElement.style.setProperty('--accent', '#cf222e')`);
await sleep(500);
const vb = await cs('#vb', 'backgroundColor');
check('color variable on <html> recolors', vb === 'rgb(191, 97, 106)', vb);

// --- round-3 audit (Opus 5.6) ---
// Nothing is written into what the user types, and the editor box is themed.
await go('editor');
const edHtml = await page.ev(`document.getElementById('ed').innerHTML`);
const edColor = await cs('#ed b', 'color');
check('editor content left untouched', edHtml === '<p>Hello <b>bold</b></p>' && edColor === 'rgb(216, 222, 233)', `${edHtml} / ${edColor}`);

// Nested inherited text keeps its color after a hover passes over it.
await go('nested');
const [nx, ny] = await centerOf(`document.getElementById('np')`);
const [ax, ay] = await centerOf(`document.getElementById('naway')`);
await moveTo(nx, ny); await moveTo(ax, ay);
await page.ev(`document.body.insertAdjacentHTML('beforeend', '<div><p id=n2>late <b id=n3>x</b></p></div>')`);
await sleep(300);
const nested = [await cs('#np', 'color'), await cs('#nb', 'color'), await cs('#n2', 'color'), await cs('#n3', 'color')];
check('nested text stays strong after hover and inserts', nested.every((c) => c === 'rgb(216, 222, 233)'), nested.join(' / '));

// Text on a gradient is judged against the gradient.
await go('grad');
const gi = await cs('#gb', 'backgroundImage'), gt = await cs('#gb', 'color');
const gStop = gi.match(/rgb\([^)]*\)/)[0];
check('text on a gradient stays readable', ctr(gStop, gt) >= 3, `${gt} on ${gStop} = ${ctr(gStop, gt).toFixed(2)}:1`);

// Text on a picture keeps the site's readable color; text on a light texture is still themed.
await go('hero');
const ht = await cs('#ht', 'color'), tx = await cs('#texp', 'color');
check('text on a photo keeps its color, texture text themed', ht === 'rgb(255, 255, 255)' && tx === 'rgb(216, 222, 233)', `hero=${ht} texture=${tx}`);

// Transitions don't leak into what a later pass reads.
await go('trans', 2500);
await page.ev(`document.body.setAttribute('data-x', '1')`);
await sleep(1500);
const tr = [await cs('#tp', 'color'), await cs('#tc', 'backgroundColor')];
check('transitions do not corrupt a repeat pass', tr[0] === 'rgb(216, 222, 233)' && tr[1] === 'rgb(59, 66, 82)', tr.join(' / '));

// Toggle switches follow :checked.
await go('toggle');
const t0 = await cs('#ts', 'backgroundColor');
const [tx0, ty0] = await centerOf(`document.getElementById('ts')`);
await moveTo(tx0, ty0);
for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: tx0, y: ty0, button: 'left', clickCount: 1 });
await sleep(400);
const t1 = await cs('#ts', 'backgroundColor');
check('toggle switch changes when clicked', t0 !== t1 && t1 === 'rgb(129, 161, 193)', `${t0} -> ${t1}`);

// A stylesheet added later is themed.
await go('latecss');
await page.ev(`document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '.card{background:#fffbe6;padding:20px}' }))`);
await sleep(800);
const lb = await cs('#lc', 'backgroundColor'), lt = await cs('#lc', 'color');
check('late stylesheet is themed', ctr(lb, lt) >= 4.5, `${lt} on ${lb} = ${ctr(lb, lt).toFixed(2)}:1`);

// --- round-4 audit ---
const { send, ev } = page;
const mid = async (s) => page.ev(`(()=>{const r=document.querySelector('${s}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
const move = async (x, y) => { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(250); };
const cmd = async (c) => { await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'F13', commands: [c] }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F13' }); await sleep(200); };
const RED = 'rgb(191, 97, 106)', FG = 'rgb(216, 222, 233)', BLUE = 'rgb(129, 161, 193)';
async function t(name, p, fn) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1100, y: 850 });
  await go(p);
  let res; try { res = await fn(); } catch (e) { res = [false, 'threw ' + e.message]; }
  check(name, res[0], String(res[1]).slice(0, 160));
}
await send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
await t('pressed color shows and ends on release', 'active', async () => { const [x, y] = await mid('#b'); await move(x, y); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await sleep(250); const v = await cs('#b', 'backgroundColor'); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); await sleep(250); const w = await cs('#b', 'backgroundColor'); return [v === RED && w !== RED, `pressed=${v} released=${w}`]; });
await t('closed shadow root themed', 'closed', async () => { const v = await ev(`getComputedStyle(sr.getElementById('p')).backgroundColor`); return [v !== 'rgb(255, 255, 255)', v]; });
await t('::before in shadow root themed', 'shpseudo', async () => { const v = await ev(`getComputedStyle(document.getElementById('h').shadowRoot.getElementById('p'),'::before').backgroundColor`); return [v !== 'rgb(255, 255, 204)', v]; });
await t('colored editor text repainted, HTML untouched', 'edcolor', async () => { const h = await ev(`document.getElementById('e').innerHTML`); const hl = await ev(`[...CSS.highlights.keys()].length`); await send('Page.captureScreenshot'); const v = await cs('#s', 'color'); return [(v !== 'rgb(0, 0, 0)' || hl > 0) && !/216|owt/.test(h), `color=${v} highlights=${hl} html=${h}`]; });
await t('joining editor lines writes no theme color', 'edmerge', async () => { await ev(`(()=>{const e=document.getElementById('e');e.focus();getSelection().collapse(document.getElementById('p2').firstChild,0)})()`); await sleep(200); await cmd('deleteBackward'); const h = await ev(`document.getElementById('e').innerHTML`); return [!/216|173|rgb\((?!51|119)/.test(h), h]; });
await t('joining editor lines, inherited color', 'edplain', async () => { await ev(`(()=>{document.getElementById('e').focus();getSelection().collapse(document.getElementById('p2').firstChild,0)})()`); await sleep(200); await cmd('deleteBackward'); const h = await ev(`document.getElementById('e').innerHTML`); return [!/color/.test(h), h]; });
await t('designMode document content untouched', 'dmode', async () => { await ev(`document.body.append(document.createElement('hr'))`); await sleep(400); const h = await ev(`document.body.innerHTML`); return [!/style=/.test(h), h.slice(0,200)]; });
await t('content made editable later is cleaned', 'edlate', async () => { await ev(`document.getElementById('e').contentEditable='true'`); await sleep(400); const h = await ev(`document.getElementById('e').innerHTML`); return [!/color/.test(h), h]; });
await t('copied text carries no theme colors', 'copy', async () => { await ev(`(()=>{window.addEventListener('paste',e=>{window.got=e.clipboardData.getData('text/html')});getSelection().selectAllChildren(document.getElementById('c'))})()`); await cmd('copy'); await ev(`(()=>{const t=document.getElementById('t');t.focus();getSelection().selectAllChildren(t)})()`); await cmd('paste'); const g = await ev(`window.got`); return [!!g && !/216, 222, 233|46, 52, 64/.test(g), String(g).slice(0, 420)]; });
await t('aria-selected tab themed', 'aria', async () => { await ev(`document.getElementById('t').setAttribute('aria-selected','true')`); await sleep(300); const v = await cs('#t', 'backgroundColor'); return [v === BLUE, v + ' text ' + await cs('#t', 'color')]; });
await t('class that recolors a sibling', 'sibling', async () => { await ev(`document.getElementById('t').className='on'`); await sleep(300); const v = await cs('#p', 'backgroundColor'); return [v !== 'rgb(255, 251, 230)', v + ' text ' + await cs('#p', 'color')]; });
await t(':has() parent', 'has', async () => { await ev(`document.getElementById('t').className='on'`); await sleep(300); const v = await cs('#w', 'backgroundColor'); return [v !== 'rgb(255, 251, 230)', v]; });
await t('z-index:-1 layer still painted', 'zneg', async () => { const s = (await send('Page.captureScreenshot', { format: 'png', clip: { x: 200, y: 200, width: 1, height: 1, scale: 1 } })).result.data; const px = await ev(`(async()=>{const i=new Image();i.src='data:image/png;base64,${s}';await i.decode();const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.drawImage(i,0,0);return [...x.getImageData(0,0,1,1).data].slice(0,3).join()})()`); return [px !== '46,52,64', `pixel ${px}, layer ${await cs('#z', 'backgroundColor')}`]; });
await t('currentColor icon/border after hover', 'icon', async () => { const a = [await cs('#p', 'fill'), await cs('#q', 'borderTopColor')]; for (const s of ['#b', '#q']) { const [x, y] = await mid(s); await move(x, y); } await move(1100, 850); const b = [await cs('#p', 'fill'), await cs('#q', 'borderTopColor')]; return [a.join() === b.join(), `before ${a.join(' ')} | after ${b.join(' ')}`]; });
await t('placeholder contrast', 'placeholder', async () => { const f = await cs('#i', 'color', '::placeholder'), b = await cs('#i', 'backgroundColor'); const lum = (s) => { const [r, g, bb] = s.match(/[\d.]+/g).map(Number).map((v) => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * bb; }; const c = (Math.max(lum(f), lum(b)) + .05) / (Math.min(lum(f), lum(b)) + .05); return [c >= 3, `${f} on ${b} ${c.toFixed(2)}:1`]; });
await t('box-shadow outline', 'shadowb', async () => { const v = await cs('#d', 'boxShadow'); return [!v.includes('255, 255, 255'), v]; });
await t('system dark/light flips after load', 'scheme', async () => { await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await sleep(900); const v = await cs('#d', 'backgroundColor'); await send('Emulation.setEmulatedMedia', { features: [] }); return [v !== 'rgb(34, 34, 34)', v]; });
await t('srcdoc iframe themed', 'srcdoc', async () => { const v = await ev(`getComputedStyle(document.getElementById('f').contentDocument.body).backgroundColor`); return [v !== 'rgb(255, 255, 255)', v]; });
await t('see-through iframe stays see-through', 'tframe', async () => { const v = await ev(`(()=>{const d=document.getElementById('f').contentDocument;return getComputedStyle(d.documentElement).backgroundColor+' '+getComputedStyle(d.body).backgroundColor+' text '+getComputedStyle(d.querySelector('p')).color})()`); return [v.startsWith('rgba(0, 0, 0, 0)'), v]; });
await t('dark logo inverted on a dark theme', 'logo', async () => { const v = await cs('#l', 'filter'); return [v !== 'none', `filter=${v}`]; });
await t('pressed color ends when released elsewhere', 'active', async () => { const [x, y] = await mid('#b'); const rest = await cs('#b', 'backgroundColor'); await move(x, y); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await sleep(200); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 700, button: 'left', buttons: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 900, y: 700, button: 'left', clickCount: 1 }); await sleep(300); const v = await cs('#b', 'backgroundColor'); return [v !== RED, `rest=${rest} after=${v}`]; });
await t('sibling that stops matching is reset', 'unsib', async () => { const a = await cs('#p', 'backgroundColor'); await ev(`document.getElementById('t').className=''`); await sleep(300); const v = await cs('#p', 'backgroundColor'); return [a !== v && v === 'rgba(0, 0, 0, 0)', `${a} -> ${v}`]; });
await t("image the site filters itself is left alone", 'filt', async () => { const v = await cs('#l', 'filter'); return [v === 'invert(1) sepia(1)', v]; });
await t('copying keeps an inline transition', 'copytr', async () => { await ev(`getSelection().selectAllChildren(document.getElementById('c'))`); await cmd('copy'); const v = await ev(`document.getElementById('c').style.transition`), k = await cs('#c', 'color'); return [/color 1s/.test(v) && k === FG, `${v} / ${k}`]; });
for (const [name, file] of [['faint accents (Rose Pine)', 'rose-pine'], ['raised = background (Last Horizon)', 'last-horizon'], ['raised = background (Solitude)', 'solitude'], ['faint accents (Catppuccin Latte)', 'catppuccin-latte'], ['faint accents (Flexoki Light)', 'flexoki-light']]) {
  copyFileSync(`/usr/share/omarchy/themes/${file}/colors.toml`, join(ext, 'colors.toml'));
  await t(`theme: ${name}`, 'theme', async () => { await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(700); const bg = await cs('body', 'backgroundColor'), card = await cs('#card', 'backgroundColor'), fg = await cs('body', 'color'); const cols = []; for (const s of ['#a', '#y', '#b', '#g', '#c', '#m']) cols.push(await cs(s, 'color')); return [card !== bg && cols.every((c) => ctr(c, bg) >= 3 && c !== fg), `bg ${bg} card ${card} worst link ${Math.min(...cols.map((c) => ctr(c, bg))).toFixed(2)}:1, plain-text links ${cols.filter((c) => c === fg).length}`]; });
}

page.ws.close(); server.close(); browser.kill();
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
