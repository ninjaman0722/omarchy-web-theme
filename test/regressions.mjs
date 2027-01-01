// Regression tests from the Gemini Neon audit. Each case is a bug that once
// shipped; all should print PASS. Usage: node test/regressions.mjs
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

import { testExtension, launch, load, connect, sleep } from './ext.mjs';
const ext = testExtension();
const port = 9345;
const page = await launch(port, ...load(ext), '--window-size=1200,900');

const worker = async (expr) => {
  for (const w of (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((w) => w.type === 'service_worker')) {
    const k = connect(w.webSocketDebuggerUrl);
    const ours = await k.ev(`chrome.runtime.getManifest().name`) === 'Web Theme for Omarchy', v = ours && await k.ev(expr);
    k.ws.close();
    if (ours) return v;
  }
};
const nord = () => copyFileSync(join(dirname(fileURLToPath(import.meta.url)), 'nord.toml'), join(ext, 'colors.toml'));
const L = 'background:#fff;color:#111';
const blackPng = `(()=>{const c=document.createElement('canvas');c.width=120;c.height=30;const x=c.getContext('2d');x.fillStyle='#111';x.fillRect(10,5,60,20);return c.toDataURL()})()`;

const pages = {
  carousel: `<style>body{background:#fff;color:#111}.car{width:300px;color:#121212}.car img{display:block;width:300px;height:200px;object-fit:cover}.pic{position:relative}.pic b{position:absolute;left:9px;top:9px;color:#fff}</style>
    <div class=car id=car><div class=pic><img id=ph><b id=over>over it</b></div></div>
    <script>const c=document.createElement('canvas');c.width=300;c.height=200;const x=c.getContext('2d');x.fillStyle='#345';x.fillRect(0,0,300,200);ph.src=c.toDataURL('image/jpeg')</script>`,
  // Over 10,000 elements. #1 also changes colors after the page is themed, in ways that nothing announces.
  huge: `<style>body{background:#fff;color:#111}.in{background:#eef}.a{background:#fff}.b{color:#111}li:last-child{background:#ffd}.up>i{color:inherit}</style><style id=late></style>
    <ul id=ul><li>1<li id=li>2</ul><img src=/slowimg><div id=big></div><p class=a id=a>rule<p class=b id=b>rule<p class=c id=c>sheet<div class=up id=up style="color:#111"><i id=i>inherits</i></div>
    <script>big.innerHTML='<div class=in><p><a href=#>link</a> <b>text</b></p></div>'.repeat(3000);
    window.redone=0;addEventListener('load',()=>{new MutationObserver((r)=>{redone+=r.length}).observe(big,{subtree:true,attributes:true,attributeFilter:['data-owt']});
      if(location.hash)setTimeout(()=>{const r=document.styleSheets[0].cssRules;r[2].style.background='#036';r[3].style.color='#c00';document.styleSheets[1].insertRule('.c{background:#036;color:#fff}');ul.append(document.createElement('li'))},100)})</script>`,
  shop: `<style>body{background:#fff;color:#111}.card{position:relative;width:300px;height:200px;margin:4px;float:left}.card>img{position:absolute;inset:0;width:300px;height:200px;object-fit:cover}.over{position:absolute;top:0;left:0;width:260px}.none>img{object-fit:contain}
    .tile{background:#fff;width:120px;height:90px;padding:6px;clear:both}.tile img{width:100px;height:80px;mix-blend-mode:multiply}</style>
    <div class=card id=card><img id=ph><div class=over><h3 id=head style="margin:0">Up to 50% off</h3><a id=scrim style="background:rgba(255,255,255,.3)">sale</a> <b id=btn style="display:inline-block;background:#fff;color:#111;padding:4px">Buy</b> <svg width=16 height=16><path id=ic fill="#111" d="M0 0h16v16z"/></svg></div></div>
    <div class="card none"><img id=see><div class=over><h3 id=plain>on a see-through picture</h3></div></div>
    <div class=tile id=tile><img id=prod></div><div class=tile><div id=wrap style="mix-blend-mode:multiply">10% off</div></div>
    <div class=tile style="position:relative"><i id=lay style="position:absolute;inset:0;background:#f7f7f7;mix-blend-mode:multiply"></i></div><div><img id=late style="width:300px;height:0;object-fit:cover"><p id=cap>caption below</p></div>
    <script>const c=document.createElement('canvas');c.width=300;c.height=200;const x=c.getContext('2d');x.fillStyle='#bff';x.fillRect(0,0,300,200);const u=c.toDataURL('image/jpeg');for(const i of ['ph','see','late'])document.getElementById(i).src=u;x.fillStyle='#fff';x.fillRect(0,0,300,200);x.fillStyle='#c33';x.fillRect(120,70,60,60);prod.src=c.toDataURL('image/jpeg')</script>`,
  labels: `<style>body{background:#0d1117;color:#e6edf3}span,i,div{display:inline-block;padding:4px}.l{background:rgba(var(--l-r),var(--l-g),var(--l-b),.18);color:var(--t);border:1px solid rgba(var(--l-r),var(--l-g),var(--l-b),.3)}
    .two{background-image:linear-gradient(90deg,var(--g1),var(--g2));-webkit-background-clip:text;color:transparent}.btn{background:#1f6feb}</style>
    <span class=l id=g1 style="--l-r:21;--l-g:156;--l-b:132;--t:#3dd6b9">verified</span> <span class=l id=g2 style="--l-r:162;--l-g:238;--l-b:239;--t:#a2eeef">enhancement</span>
    <span id=s1 style="background:#69d100;color:#111">a</span> <span id=s2 style="background:#009966;color:#fff">b</span> <span id=s3 style="background:#3cb371;color:#fff">c</span>
    <table><tr><td id=p1 style="background:#ffe6dd;color:#222">pale<td id=p2 style="background:#d9eff5;color:#222">pale</table> <b class=two id=two style="--g1:#2ecc71;--g2:#e67e22">role</b>
    <svg id=big width=300 height=150><path id=c1 fill="#2ecc71" d="M0 0h90v90z"/><path id=c2 fill="#1abc9c" d="M99 0h90v90z"/></svg><svg width=16 height=16><path id=ico fill="#2ecc71" d="M0 0h16v16z"/></svg>
    <div class=btn id=btn style="margin:3px">site's own</div> <button id=go style="background:#2da44e;color:#fff">Go</button> <button id=sw style="background:#2ecc71"></button> <div id=va style="--brand:var(--x);--x:blue;background:var(--brand)">var</div><div id=grey style="background:#161b22">panel</div>`,
  roles: `<style>body{background:#1a1a1e;color:#ddd}.row{padding:6px}.row:hover{background:rgba(151,151,159,.12)}.ok{color:#2ecc71}</style>
    <div class=row><span id=dev style="color:rgb(46,204,113)"><b id=in>Dev</b></span></div><span id=old style="color:rgb(31,139,76)">Former</span>
    <span id=mod style="color:rgb(52,152,219)">Mod</span> <span id=con style="color:rgb(231,76,60)">Con</span> <span id=don style="color:rgb(230,126,34)">Don</span>
    <span id=css class=ok>site's own</span> <span id=va style="--k:#e74c3c;color:var(--k)">var</span> <pre><span id=code style="color:#d73a49">let</span></pre>`,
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
  clobber: `<style>#end{background:#eef}</style><body style="${L}"><div id=top>${'<p>x <b>y</b></p>'.repeat(1000)}</div><form><input name=getBoundingClientRect></form><div id=end>end</div>`,
  chat: `<style>body{background:#121214;color:#ddd;margin:0}#pane{background:#1a1a1e;padding:20px}.row{padding:20px;color:#dcdcde}.row:hover{background:rgba(151,151,159,.12)}.re{display:inline-block;padding:6px;background:rgba(151,151,159,.12)}#track{background:rgba(151,151,159,.08)}#fill{background:rgba(151,151,159,.16);width:40%}#pill{width:8px;height:8px;background:#fbfbfb}.dk{background:#fbfbfb}#ic{color:#aeaeb2}</style><body><div id=pill></div><div id=pane><div class=row id=row>hello <span class=re id=re>3</span><i id=hr class=dk style="display:block;height:1px"></i><i id=pad class=dk style="display:block;height:0;padding-top:90px"></i><i id=trk class=dk style="display:block;width:300px;height:6px"></i><svg id=ic width=20 height=20><path id=p fill=currentColor d="M0 0h20v20H0z"/></svg></div><p id=away style="margin-top:200px">x</p><div id=track><div id=fill>20%</div></div></div>`,
  picked: `<style>body{background:#121214;color:#ddd}#row{padding:20px}#row.on{background:#f5c542}#dot{display:block;width:8px;height:8px;background:#fbfbfb}</style><body><div id=row><i id=dot></i>row</div><p id=away style="margin-top:200px">x</p>`,
  mention: `<style>body{background:#1a1a1e;color:#ddd}#row{padding:20px;background:rgba(240,177,50,.08)}#row:hover{background:rgba(240,177,50,.04)}#chip{display:inline-block;padding:8px;background:rgba(151,151,159,.12)}</style><body><div id=row><span id=chip>3</span></div><p id=away style="margin-top:200px">x</p>`,
  heart: `<style>i{display:block;width:20px;height:20px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='36'%3E%3Ccircle cx='18' cy='18' r='14' fill='%23c02238'/%3E%3C/svg%3E") no-repeat center/contain}</style><body style="background:#000;color:#ddd"><i id=icon></i><i id=emoji data-name="&#x2764;&#xFE0F;"></i>`,
  chiprow: `<style>body{background:#121214;color:#ddd}#row{padding:20px}#row.on{background:#f5c542}#chip{display:inline-block;padding:8px;background:rgba(151,151,159,.12)}</style><body><div id=row><span id=chip>3</span></div><p id=away style="margin-top:200px">x</p>`,
  nobar: `<style>html::-webkit-scrollbar{display:none}</style><body style="${L};height:3000px">x`,
  barpage: `<style media=print>::-webkit-scrollbar{display:none}</style><style>body::-webkit-scrollbar{width:8px}body::-webkit-scrollbar-thumb{background:#555}#b{height:80px;width:200px;overflow-y:scroll}#b div{height:400px}</style><body style="${L};height:3000px"><div id=b><div>plain</div></div>`,
  plaque: `<style>body{background:#121214;color:#ddd}#g{fill:#cc0000}#row:hover #g{fill:#886600}#row{padding:20px}</style><body><div id=row><svg id=v width=40 height=40><rect id=g width=40 height=40 /><path id=w fill="#fff" d="M10 10h20v20H10z"/></svg></div><p id=away style="margin-top:200px">x</p>`,
  bars: `<style>#d::-webkit-scrollbar{width:8px}#d::-webkit-scrollbar-thumb{background-color:rgba(0,0,0,0)}#d{scrollbar-width:auto}.s{height:80px;width:200px;overflow-y:scroll}.s div{height:400px}#a::-webkit-scrollbar{width:8px}#a::-webkit-scrollbar-thumb{background-color:var(--t);border-radius:4px}#a{--t:#555}#c::-webkit-scrollbar{width:4px}#c{scrollbar-color:#f00 #0f0}</style><body style="${L}"><div class=s id=a><div>own</div></div><div class=s id=b><div>plain</div></div><div class=s id=c><div>both</div></div><div class=s id=d><div>hidden thumb</div></div>`,
  flag: `<body style="${L}"><img id=logo src="logo2x.svg" width=100><img id=flag src="logo2x.svg" width=100 alt="&#x1F1E7;&#x1F1EA;"><img id=tm src="logo2x.svg" width=100 alt="Acme&trade;">`,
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
  logo: `<body style="${L}"><img id=l><img id=ph><img id=col><script>document.getElementById('l').src=${blackPng};for(const [id,opaque] of [['ph',1],['col',0]]){const c=document.createElement('canvas');c.width=120;c.height=30;const x=c.getContext('2d');if(opaque){x.fillStyle='#222';x.fillRect(0,0,120,30)}x.fillStyle='#a01020';x.fillRect(10,5,60,20);document.getElementById(id).src=c.toDataURL()}</script>`,
  unsib: `<style>.on ~ #p{background:#fffbe6}</style><body style="${L}"><div id=t class=on>t</div><div id=p>panel</div>`,
  filt: `<body style="${L}"><img id=l style="filter:invert(1) sepia(1)"><script>document.getElementById('l').src=${blackPng};</script>`,
  copytr: `<body style="${L}"><p id=c style="transition:color 1s">copy text</p>`,
  theme: `<body style="${L}"><a id=a style="color:#cf222e">r</a><a id=y style="color:#b58900">y</a><a id=b style="color:#0969da">b</a><a id=g style="color:#1a7f37">g</a><a id=c style="color:#0e8a8a">c</a><a id=m style="color:#a626a4">m</a><div id=card style="background:#f6f8fa">card</div>`,
  // 0.3.0
  paste: `<body style="${L}"><p id=out>plain page <a href=#>text</a></p><div id=e contenteditable><p id=a>alpha <b>bold</b> text</p><p id=z>zed</p></div>`,
  pastecss: `<style>.box{background:#fafafa;color:#222;padding:9px}</style><body style="${L}"><div class=box><div id=e contenteditable><p id=a>alpha <b>bold</b> text</p><p id=z>zed</p></div></div>`,
  fade: `<style>#m{position:fixed;inset:0;background:rgba(0,0,0,.5);transition:opacity .3s}#m.closing{opacity:0}</style><body style="${L}"><button id=b>under</button><div id=m>modal</div><script>window.log=[];m.addEventListener('transitionend',()=>{log.push('end');m.remove()});m.addEventListener('transitioncancel',()=>log.push('cancel'));b.onclick=()=>log.push('clicked')</script>`,
  fadeall: `<style>#m{position:fixed;inset:0;background:rgba(0,0,0,.5);transition:all .3s}#m{clip-path:inset(0);display:block}#m.closing{clip-path:inset(50%);opacity:0}</style><body style="${L}"><button id=b>under</button><x-m id=m>modal</x-m><script>window.log=[];m.addEventListener('transitionend',(e)=>{log.push('end '+e.propertyName)});m.addEventListener('transitioncancel',(e)=>log.push('cancel '+e.propertyName))</script>`,
  timing: `<style>#d{transition:color .1s,opacity 5s}</style><body style="${L}"><div id=d>x</div>`,
  longhand: `<body style="${L}"><div id=d style="transition-duration:.4s">x</div>`,
  varbg: `<style>:root{--card:#1a73e8;--line:#c00}</style><body style="${L}"><div id=c style="background:var(--card);border:3px solid var(--line);color:#fff;padding:9px">card</div><div id=h></div><script>h.attachShadow({mode:'open'}).innerHTML='<div id=s style="background:var(--card);padding:9px">in shadow</div>'</script>`,
  island: `<body style="${L}"><div id=e contenteditable><p>Hi <span contenteditable=false class=m style="background:#eef">@bob</span> ok</p><figure contenteditable=false><i>pic</i><figcaption contenteditable=true>cap</figcaption></figure></div>`,
  readdom: `<body style="${L}"><div id=post><p>Hello <a href=#>link</a></p></div><div id=ed contenteditable></div><svg id=s width=50 height=50><rect width=50 height=50 fill="#ff8800"/></svg><button id=k style="background-color:#ff0000">k</button><div id=l><p style="background:#f0f0f0">one</p></div><div id=h></div><script>h.attachShadow({mode:'open'}).innerHTML='<p>shadow</p>'</script>`,
  guard: `<body style="${L}"><p id=g style="color:#123456">x</p><script>n=0;o='color:#123456';new MutationObserver(()=>{if(g.getAttribute('style')!==o){n++;g.setAttribute('style',o)}}).observe(g,{attributes:true})</script>`,
  lastsheet: `<style>p::before{content:"x";color:red}</style><body style="${L}"><p>x</p><div id=d>d</div>`,
  replaced: `<style>#d{background:#eee}</style><body style="${L}"><div id=d>x</div>`,
  layered: `<style>@layer site{#d{background:#fffbe6 !important;color:#111 !important}}</style><body style="${L}"><div id=d>x</div>`,
  manycolors: `<body style="${L}">${Array.from({ length: 900 }, (_, i) => `<i style="box-shadow:0 ${i % 30}px ${1 + (i / 30 | 0)}px rgba(0,0,0,.2)">x</i>`).join('')}<b id=last style="background:#eee">last</b>`,
  shcopy: `<body style="${L}"><div id=h></div><div id=t contenteditable>t</div><script>h.attachShadow({mode:'open'}).innerHTML='<p id=p style="color:#222">shadow <b>text</b> here</p>';addEventListener('paste',e=>{window.got=e.clipboardData.getData('text/html')})</script>`,
  cardfade: `<style>my-card{display:block;padding:20px;background:#fff;transition:background-color .5s,color .5s}my-card.hi{background:#1a73e8;color:#fff}</style><body style="${L}"><my-card id=mc>Card</my-card>`,
  sprite: `<body style="${L}"><svg style="display:none"><symbol id=cur viewBox="0 0 16 16"><path fill=currentColor d="M0 0h16v16H0z"/></symbol><symbol id=non viewBox="0 0 16 16"><path d="M0 0h16v16H0z"/></symbol><symbol id=hard viewBox="0 0 16 16"><path fill="#333" d="M0 0h16v16H0z"/></symbol></svg><div style="background:#ebcb8b;color:#000;padding:10px"><svg id=i1 width=20 height=20><use href="#cur"/></svg></div><div style="padding:10px"><svg id=i2 width=20 height=20 style="fill:#1a7f37"><use href="#non"/></svg> <svg id=i3 width=20 height=20><use href="#hard"/></svg> <svg id=i4 width=20 height=20 style="color:#cf222e"><use href="#cur"/></svg></div>`,
  badge: `<body style="${L}"><svg id=v width=40 height=28><rect id=bg width=40 height=28 fill="#ff0033"/><path id=play d="M16 8v12l12-6z" fill="#fff"/></svg><svg width=40 height=28><rect id=hole width=40 height=28 fill="#fff"/><path id=glyph d="M9 9h9v9z" fill="#000"/></svg>`,
  mask: `<body style="${L}"><svg id=v width=40 height=40><mask id=k><rect width=40 height=40 fill="#fff"/></mask><rect id=shape width=40 height=40 fill="#1a73e8" mask="url(#k)"/></svg>`,
  ring: `<style>#b:focus{outline:3px solid #000}#q{outline:1px solid #e4e4e4}</style><body style="${L}"><button id=b>x</button><p id=q>quiet</p>`,
  form: `<style>#w{padding:12px;background:#f6f8fa;border:2px solid #ccc}#w:focus-within{border-color:#0969da}.o input:checked+span{background:#1a73e8;color:#fff}.o span{background:#eee}</style><body style="${L}"><div id=w><input id=n></div><p><label class=o><input type=radio name=g id=r1 checked><span id=s1>A</span></label> <label class=o><input type=radio name=g><span id=s2>B</span></label> <label class=o><input type=radio name=g><span id=s3>C</span></label></p><p id=away>away</p>${'<i>. </i>'.repeat(500)}`,
  nested3: `<body style="${L}"><div id=c1 style="background:#f6f8fa;border:1px solid #d0d7de;padding:16px"><div id=c2 style="background:#eaeef2;border:1px solid #d0d7de;padding:12px">x</div></div><button id=red style="background:#cf222e;color:#fff">Delete</button><button id=grn style="background:#1a7f37;color:#fff">Save</button>`,
  reuse: `<style>#a::before{content:"A";background:#ffffcc;color:#111}</style><body style="${L}"><p id=a>light</p>`,
  print: `<body style="${L}"><div contenteditable style="font:900 90px sans-serif"><span style="color:#000000">MMMMM</span></div>`,
  other: `<style>#h:hover{background:#fffbe6}</style><body style="${L}"><h1 id=h>Hello</h1><div contenteditable><b style="color:#00f">y</b></div>`,
  untouched: `<style>#d{width:100px}</style><body style="${L}"><div id=d>x</div>`,
  twlayer: `<style>@layer theme,base,utilities;@layer utilities{.a{background:#fffbe6 !important}.h:hover{background:#fdd !important}}</style><body style="${L}"><div id=d class="a h">x</div><p id=q>plain</p>`,
  morph: `<body style="${L}"><div id=c style="background-color:#f6f8fa">card</div><p id=q style="color:#222">x</p>`,
  across: `<body style="${L}"><p id=p1>before</p><x-n id=n></x-n><p id=p2>after</p><div id=t contenteditable>t</div><script>n.attachShadow({mode:'open'}).innerHTML='<p style="color:#222">note</p>';addEventListener('copy',()=>setTimeout(()=>0));window.themed=()=>getComputedStyle(n.shadowRoot.querySelector('p')).color;document.addEventListener('copy',()=>{window.at=themed()})</script>`,
  move: `<body style="${L}"><div id=e contenteditable><p id=a><b id=w style="color:#d00000;background-color:#ffff00">IMPORTANT</b></p><p id=z>target line here</p></div>`,
  join: `<style>.ed{background:#fffef0}</style><body style="${L}"><div class=ed style="padding:var(--p,9px)" id=e contenteditable><p id=a>one</p><p id=z>two</p></div>`,
  capped: `<body style="${L}"><p id=one>x</p>${Array.from({ length: 700 }, (_, i) => `<i style="box-shadow:0 ${i % 30}px ${1 + (i / 30 | 0)}px rgba(0,0,0,.2)">x</i>`).join('')}`,
  darkbadge: `<body style="margin:0;background:#0f0f0f;color:#f1f1f1"><svg id=v width=100 height=28><path id=bg d="M0 0h40v28H0z" fill="#ff0033"/><path id=play d="M16 8v12l12-6z" fill="#fff"/><path id=word d="M50 8h30v12H50z" fill="#fff"/></svg>`,
  backing: `<body style="${L}"><svg width=40 height=40><rect id=bk width=40 height=40 fill="#fff"/><path id=st d="M8 8L30 30" stroke="#111" stroke-width=3 fill=none /></svg>`,
  icons: `<style>.i{width:20px;height:20px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Cpath fill='%23444746' d='M2 2h16v6H2z'/%3E%3C/svg%3E") no-repeat 50%}#p::before{content:"";display:inline-block;width:20px;height:20px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Cpath fill='%23444746' d='M2 2h16v6H2z'/%3E%3C/svg%3E") no-repeat}#pat{width:200px;height:60px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Cpath fill='%23444746' d='M2 2h16v6H2z'/%3E%3C/svg%3E")}#msk{width:20px;height:20px;background:#444746;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Cpath fill='%23444746' d='M2 2h16v6H2z'/%3E%3C/svg%3E")}#cross{width:20px;height:20px;background:url("http://localhost:\${PORT}/icon.svg") no-repeat}#no{width:20px;height:20px;background:url("http://localhost:\${PORT}/refuse.svg") no-repeat}</style><body style="${L}"><div class=i id=a></div><p id=p>x</p><div id=pat></div><div id=msk></div><div id=cross></div><div id=no></div><img id=mix><img id=phot><script>for(const [id,see] of [['mix',1],['phot',0]]){const c=document.createElement('canvas');c.width=120;c.height=30;const x=c.getContext('2d');if(!see){x.fillStyle='#fff';x.fillRect(0,0,120,30)}x.fillStyle='#ea4335';x.fillRect(4,4,30,22);x.fillStyle='#1f1f1f';x.fillRect(50,8,50,14);document.getElementById(id).src=c.toDataURL()}</script>`,
  many: `<body style="${L}">${Array.from({ length: 400 }, (_, i) => `<i style='display:inline-block;width:20px;height:20px;background:url("http://localhost:\${PORT}/n${i}.svg") no-repeat'></i>`).join('')}`,
  heavy: `<body style="${L}"><script>for(let i=0;i<120;i++){const c=document.createElement('canvas');c.width=c.height=250;const x=c.getContext('2d');x.fillStyle='#333';x.fillRect(i,0,120,250);const d=document.createElement('i');d.style.cssText='display:inline-block;width:20px;height:20px;background:url('+c.toDataURL()+') no-repeat 0/20px';document.body.append(d)}</script>`,
  noisy: `<body style="${L}"><script>const c=document.createElement('canvas');c.width=c.height=250;const x=c.getContext('2d'),d=x.createImageData(250,250);for(let i=0;i<d.data.length;i+=4){d.data[i]=d.data[i+1]=d.data[i+2]=40;d.data[i+3]=i%1000<400?0:200+(i*7919>>3)%56}x.putImageData(d,0,0);for(const [id,s] of [['big',3],['small',1]]){const e=document.createElement('i');e.id=id;const u=s===1?c.toDataURL():'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="250" height="250"><filter id="f"><feTurbulence baseFrequency=".9"/><feColorMatrix values="0 0 0 0 .1 0 0 0 0 .1 0 0 0 0 .1 1 1 0 0 .45"/></filter><rect width="150" height="250" filter="url(#f)"/></svg>');e.style.cssText='display:inline-block;width:20px;height:20px;background:url("'+u+'") no-repeat 0/20px';document.body.append(e)}</script>`,
  hop: `<style>#a{width:20px;height:20px;background:url("/hop.svg") no-repeat}</style><body style="${L}"><div id=a></div>`,
  popover: `<style>#pop{background:transparent;color:inherit}#pop:popover-open{background:#fffbe6;color:#111}#pop::backdrop,dialog::backdrop{background:rgba(255,255,255,.9)}#dark::backdrop{background:rgba(0,0,0,.5)}</style><body style="${L}"><div id=pop popover>Popover text</div><dialog id=dlg>Dialog</dialog><dialog id=dark>Dialog</dialog><x-pop id=h></x-pop>${'<i>.</i>'.repeat(500)}<script>document.getElementById('h').attachShadow({mode:'open'}).innerHTML='<style>#p{background:transparent;color:inherit}#p:popover-open{background:#fffbe6;color:#111}</style><div id=p popover>text</div>'</script>`,
  biglogo: `<body style="${L}"><img id=word width=140><img id=mx width=126><img id=thin width=140><img id=edge width=136><img id=auto><img id=photo width=126><script>const mk=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);return c.toDataURL()},ink=(x,w,h)=>{x.fillStyle='#222';x.fillRect(w*.3,h*.2,w*.5,h*.6)},mix=(x,w,h)=>{ink(x,w,h);x.fillStyle='#3776ab';x.fillRect(0,h*.2,w*.2,h*.6)};word.src=mk(300,47,ink);mx.src=mk(1000,290,mix);document.getElementById('auto').src=mk(380,100,mix);photo.src=mk(1000,290,(x,w,h)=>{x.fillStyle='#222';x.fillRect(0,0,w,h)});thin.src=mk(300,47,(x,w,h)=>{x.fillStyle='#111';for(let i=0;i<25;i++)x.fillRect(i*8,8,3,30);x.fillStyle='#3366cc';x.fillRect(230,2,60,42)});edge.src=mk(385,104,(x,w,h)=>{mix(x,w,h);x.fillStyle='#fff';x.fillRect(w*.3,h*.2,3,h*.4)})</script>`,
  vary: `<body style="${L}"><img id=a src="/vary.svg" width=20 height=20>`,
  hidicon: `<style>#a{display:none;width:20px;height:20px;background:url("/menu.svg") no-repeat}@media(max-width:900px){#a{display:block}}</style><body style="${L}"><div id=a></div>`,
  widen: `<style>div{width:15vw}img{max-width:100%;height:auto}</style><body style="${L}"><div><img id=a src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 100'%3E%3Cpath fill='%23222' d='M120 20h220v60H120z'/%3E%3Cpath fill='%233776ab' d='M0 20h80v60H0z'/%3E%3C/svg%3E"></div>`,
  fadeback: `<style>dialog::backdrop{background:rgba(255,255,255,0);transition:background-color .25s}dialog[open]::backdrop{background:rgba(255,255,255,.85)}@starting-style{dialog[open]::backdrop{background:rgba(255,255,255,0)}}</style><body style="${L}"><dialog id=d>hi</dialog>`,
  typing: `<style>input{border:3px solid #cc0000}input:valid{border-color:#008800}button{background:#cc0000;color:#fff}form:valid button{background:#008800}</style><body style="${L}"><form><p><input id=i required></p><button id=b type=button>Send</button></form>`,
  reskin: `<body style="${L}"><div id=h></div><script>R=h.attachShadow({mode:'open'});R.innerHTML='<p id=p>text</p>';skin=(bg)=>{const s=new CSSStyleSheet();s.replaceSync('p{background:'+bg+';color:#111;padding:9px}');R.adoptedStyleSheets=[s]};skin('#1a73e8')</script>`,
  captcha: `<body style="${L}"><div id=w><img id=a src="/captcha.svg"></div>`,
  sharp: `<body style="${L}"><script>const c=document.createElement('canvas');c.width=300;c.height=80;const x=c.getContext('2d');x.fillStyle='#dc1e1e';x.fillRect(4,10,60,60);x.fillStyle='#111';x.font='bold 48px sans-serif';x.fillText('Acme Co',76,58);const i=new Image();i.id='a';i.srcset=c.toDataURL()+' 2x';document.body.append(i)</script>`,
  moved: `<body style="${L}"><div id=h></div><div id=k></div><iframe id=f srcdoc="<p>in</p>"></iframe><script>skin=(e,bg)=>{const s=new CSSStyleSheet();s.replaceSync('p{background:'+bg+';color:#111}');e.shadowRoot.adoptedStyleSheets=[s]};for(const e of [h,k]){e.attachShadow({mode:'open'}).innerHTML='<p>text</p>';skin(e,'#1a73e8')}</script>`,
  selfback: `<style>#a{background-image:url("/icon.svg");width:20px;height:20px}#b{background:#eee}</style><body style="${L}"><div id=b><img id=a src="/icon.svg"><p>text</p></div>`,
  farsharp: `<body style="${L}"><img id=a srcset="http://localhost:\${PORT}/logo2x.svg 2x">`,
  joinshadow: `<x-ed id=h></x-ed><script>R=h.attachShadow({mode:'closed'});R.innerHTML='<style>.card{background:#f4f4f4;color:#333}</style><div class=card><div id=e contenteditable><p>one</p><p>two words</p></div></div>'</script>`,
  joins: `<style>body{background:#fff;color:#222}h2{color:#a00}.box{background:#fffef0}</style><div id=e1 contenteditable style="padding:10px"><p>one</p><p>two words</p></div><div id=e2 contenteditable style="padding:10px"><h2>one</h2><p>two words</p></div><div id=e3 class=box contenteditable style="--b:#ccc;border:1px solid var(--b)"><p>one</p><p>two words</p></div>`,
  bigpop: `<style>#m{background:transparent;color:inherit}#m:popover-open{background:#fffbe6;color:#111}#m:popover-open .i{background:#eef;color:#111}#d::backdrop{background:rgba(255,255,255,.9)}</style><body style="${L}"><div id=m popover><div id=f class=i>First</div>${'<span class=i>.</span>'.repeat(450)}</div><dialog id=d>Dialog</dialog>`,
  once: `<style>i{display:inline-block;width:20px;height:20px}</style><body style="${L}"><i style='background:url("/once.svg") no-repeat'></i>`,
  badurl: `<style>#bad{width:20px;height:20px;background:url("https://")}</style><body style="${L}"><div id=bad></div><p id=t>text</p>`,
  slow: `<style>#a{width:20px;height:20px;background:url("/slow.svg") no-repeat}</style><body style="${L}"><div id=a></div>`,
  cdn: `<style>i{display:inline-block;width:20px;height:20px}</style><body style="${L}"><i style='background:url("http://localhost:\${PORT}/huge.svg") no-repeat'></i><script>setTimeout(()=>{const n=document.createElement('i');n.id='late';n.style.background='url("http://localhost:\${PORT}/icon.svg") no-repeat';document.body.append(n)},700)</script>`,
  judged: `<body style="${L}"><img id=duo width=120><img id=face width=80><div style="width:160px"><img id=vb></div><x-i id=h></x-i><script>const mk=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'));return c.toDataURL()};
duo.src=mk(120,40,x=>{x.fillStyle='#013d5b';x.fillRect(5,10,60,20);x.fillStyle='#a5122a';x.fillRect(70,10,40,20)});
const face_=(shirt)=>mk(80,80,x=>{x.arc(40,40,39,0,7);x.clip();x.fillStyle='#e0a070';x.fillRect(0,0,80,80);x.fillStyle=shirt;x.fillRect(0,48,80,32)});face.src=face_('#1f1f1f');
vb.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40"><path fill="#222" d="M50 5h80v30H50z"/><path fill="#3776ab" d="M5 5h30v30H5z"/></svg>');
const two=(c)=>mk(120,40,x=>{x.fillStyle='#222';x.fillRect(50,10,60,20);x.fillStyle=c;x.fillRect(5,10,30,20)});const r=h.attachShadow({mode:'open'});r.innerHTML='<img id=i width=120>';window.sw=r.getElementById('i');sw.src=two('#e00000');window.swap=()=>{sw.src=two('#00a000')}</script>`,
  own: `<style>#a{width:20px;height:20px;background:url("/icon.svg") no-repeat}</style><body style="${L}"><div id=a></div>`,
  csp: `<style>#a{width:20px;height:20px;background:url("/icon.svg") no-repeat}</style><body style="${L}"><div id=a></div>`,
  nudge: `<style>#r{background:#f6f8fa;padding:9px}#r:hover{background:#f3f4f6}</style><body style="${L}"><div id=r>row</div>`,
  sheet: `<style>.s{width:20px;height:20px;background:url("/sheet.svg") no-repeat;margin:4px}#b{background-position:0 -20px}#dark{background:#111;padding:1px}#c{background-position:0 -40px}#two{background-position:0 -60px}#d{width:10px;height:10px;background-size:10px 40px}#e::before{content:"";display:block;width:20px;height:20px;background:url("/sheet.svg") 0 0 no-repeat}#g{background-image:linear-gradient(transparent,transparent),url("/sheet.svg")}</style><body style="${L}"><div id=a class=s></div><div id=dark><div id=b class=s></div></div><div id=c class=s></div><div id=two class=s></div><div id=d class=s></div><div id=e></div><div id=g class=s></div>`,
  bighover: `<style>#big:hover .t{color:#cf222e}#big:hover .n{background:#fffbe6}#big:not(:hover) .o{color:#1a7f37}</style><body style="${L}"><div id=big><p class=t id=t>title <b id=tb>bold</b></p><p class=n id=n>note</p><p class=o id=o>other</p><p id=over>hover here</p>${'<i>x</i> '.repeat(600)}</div>`,
  shlayer: `<body style="${L}"><div id=h></div><script>h.attachShadow({mode:'open'}).innerHTML='<style>@layer a{p{background:#fffbe6 !important;color:#111 !important}}</style><p id=p>x</p><b id=q>y</b>'</script>`,
  reset: `<style>input:checked+.s{background:#cf222e}.s{display:inline-block;width:40px;height:20px;background:#ccc}</style><body style="${L}"><form id=f><input type=checkbox id=i><span class=s id=s></span></form>`,
  toolbar: `<style>h2{color:#a00}</style><body style="background:#fff;color:#222"><button id=ins>Insert</button><button id=ptr>Insert</button><div id=e contenteditable><h2>Minutes</h2><p>We met on Monday.</p><p>end</p></div><script>const put=(ev)=>{ev.preventDefault();document.execCommand('insertText',false,'1 May')};ins.onmousedown=ev=>ev.preventDefault();ins.onclick=ptr.onpointerdown=put;onkeydown=ev=>{if(ev.ctrlKey&&ev.key==='d')put(ev)}</script>`,
  dmlate: `<style>h2{background:#fde;color:#a00}</style><body style="${L}"><h2>Head</h2><p id=p>para</p>${'<p>line <b>x</b></p>'.repeat(220)}`,
  frames: `<style>i{display:block;width:16px;height:16px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='16'%3E${Array.from({ length: 10 }, (_, i) => `%3Crect x='${i * 16 + 2}' y='2' width='12' height='12' fill='%23${i === 9 ? '111' : '111'}'/%3E`).join('')}%3C/svg%3E") no-repeat}#red{background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='16'%3E${Array.from({ length: 10 }, (_, i) => `%3Crect x='${i * 16 + 2}' y='2' width='12' height='12' fill='%23${i === 9 ? 'b02020' : '111'}'/%3E`).join('')}%3C/svg%3E") -144px 0 no-repeat}</style><body style="${L}"><i id=i></i><i id=red></i>`,
  endless: `<body style="${L}"><i id=i style='display:inline-block;width:20px;height:20px;background:url("http://localhost:\${PORT}/endless.svg") no-repeat'></i>`,
  parentname: `<body style="${L}"><form><input name=parentElement><p id=p style="background:#f6f8fa">x</p></form>`,
  shreset: `<body style="${L}"><div id=h></div><script>h.attachShadow({mode:'open'}).innerHTML='<style>input:checked+.s{background:#cf222e}.s{display:inline-block;width:40px;height:20px;background:#ccc}</style><form id=f><input type=checkbox id=i><span class=s id=s></span></form>'</script>`,
  shbig: `<body style="${L}"><div id=h></div><script>h.attachShadow({mode:'open'}).innerHTML='<style>#big{background:#eee}#big:hover .t{color:#cf222e;background:#fffbe6}</style><div id=big><p class=t id=t>title</p><p id=over>hover</p>'+'<i>x</i> '.repeat(450)+'</div>'</script>`,
  laterule: `<style id=s>@layer a{.zz{color:red}}</style><body style="${L}"><p id=k class=k>x</p>`,
  early: `<style>.k{background:#fffbe6}</style><body style="${L}"><script>setTimeout(()=>{document.documentElement.className='x'},120);setTimeout(()=>{const d=document.createElement('div');d.className='k';d.textContent='new';document.body.append(d);setTimeout(()=>{window.seen=getComputedStyle(d).backgroundColor},60)},180)</script>`,
  bigsheet: `<style>i{float:left;width:16px;height:16px;background:url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="512"><pattern id="p" width="16" height="16" patternUnits="userSpaceOnUse"><path fill="#222" d="M3 3h10v4h-6v6h-4z"/></pattern><path fill="url(#p)" d="M0 0h1024v448h-1024z"/><path fill="#d02020" d="M0 460h1024v20h-1024z"/></svg>')}") no-repeat}</style><body style="${L}">${Array.from({ length: 100 }, (_, i) => `<i style="background-position:-${i % 60 * 16}px -${Math.floor(i / 60) * 16}px"></i>`).join('')}`,
  fatfiles: `<body style="${L}">${Array.from({ length: 150 }, (_, i) => `<i style='display:inline-block;width:20px;height:20px;background:url("/fat${i}.svg") no-repeat'></i>`).join('')}`,
  diff: `<style>.k{color:#ff7b72}</style><body style="background:#0d1117;color:#f0f6fc"><p id=del style="background:rgba(248,81,73,.1)">- <b id=w style="background:rgba(248,81,73,.4)">old</b> <i class=k id=k>if</i></p><p id=deln style="background:rgba(248,81,73,.3)">21</p><p id=add style="background:rgba(46,160,67,.15)">+ new</p><p id=addn style="background:rgba(63,185,80,.3)">22</p><p id=thumb style="background:rgba(60,90,200,.3)">thumbnail</p>`,
  difflight: `<body style="${L}"><p id=del style="background:#ffebe9">- old</p><p id=deln style="background:#ffcecb">21</p><p id=add style="background:#dafbe1">+ new</p><p id=addn style="background:#aceebb">22</p><p id=thumb style="background:#ddf4ff">note</p>`,
  grows: `<style>#g b::before{content:"x";background:linear-gradient(var(--a),#eee,#ccc)}.h{display:none;width:20px;height:20px;background:url("/late.svg") no-repeat}</style><body style="${L}"><i id=s style='display:block;width:16px;height:16px;background:url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="700" height="700"><path fill="#111" d="M0 0h300v600h-300z"/><path fill="#d02020" d="M320 0h250v600h-250z"/></svg>')}") no-repeat'></i><svg id=v width=20 height=20><path id=pp fill="#fff" d="M0 0h9v9z"/></svg><div id=g>${'<b style="--a:0deg">x</b>'.repeat(300)}</div><div id=hid></div>`,
  inview: `<body style="${L}"><p>text</p><iframe id=fr srcdoc="<body style='background:#fff;color:#111'>frame</body>"></iframe></body>`,
  a5late: `<body style="${L}"><x-late id=a></x-late><script>window.R=null;addEventListener('load',()=>setTimeout(()=>customElements.define('x-late',class extends HTMLElement{constructor(){super();R=this.attachShadow({mode:'closed'});R.innerHTML='<p style="background:#fffbe6">late</p>'}}),1500))</script>`,
  a5badge: `<style>.g::before{content:"NEW";background:linear-gradient(#ffe08a,#ffd24d)} .e{background:linear-gradient(#ffe08a,#ffd24d)} .c::before{content:"x";border:2px solid} .d{border:2px solid}</style><body style="${L}"><p id=g class=g>a</p><p id=e class=e>b</p><div style="background:#eef0f3"><span id=c class=c>c</span> <span id=d class=d>d</span></div>`,
  a5toast: `<style>.toast{background:#fffbe6;color:#333}</style><body style="${L}"><button id=b>Copy</button><pre id=code>npm install</pre>${'<div>x</div>'.repeat(500)}<script>b.onclick=()=>{document.body.append(Object.assign(document.createElement('div'),{className:'toast',id:'toast',textContent:'Copied!'}));getSelection().selectAllChildren(code);document.execCommand('copy');getSelection().removeAllRanges()}</script>`,
  a5gone: `<style>#big:hover .t{color:#cf222e}</style><body style="${L}"><div id=big>${'<span>x</span> '.repeat(450)}<b class=t>t</b></div><p id=after>after</p>`,
  a5bighover: `<style>#big:hover{background:#fff3cd} #big:hover .t{color:#cf222e}</style><body style="${L}"><div id=big style="color:#555">${'<span>x</span> '.repeat(450)}<b class=t id=t>t</b><i id=n>n</i></div><p id=away style="margin-top:300px">away</p>`,
  a5swapped: `<body style="${L}"><div id=h></div><script>window.r=h.attachShadow({mode:'open'});r.innerHTML='<div id=big>'+'<span>x</span> '.repeat(450)+'<b class=t>t</b></div>';window.put=(c)=>{const s=new CSSStyleSheet();s.replaceSync(c);r.adoptedStyleSheets=[s]};put('#big{color:#111}')</script>`,
  a5nestlayer: `<style>@layer base{.only{&:hover{color:#cf222e !important}}}</style><body style="${L}"><p id=plain style="color:#555">plain</p>`,
  a5clone: `<style>p{transition:color .2s}html.k{--z:1}</style><body style="${L}"><div id=big style="background:#f6f8fa"><input id=i>${'<span>x </span>'.repeat(450)}</div><p>other text</p>`,
  a5clear: `<body style="${L}"><div id=big style="background:#fff;color:transparent;padding:20px">${'<span style="color:#111">x </span>'.repeat(450)}</div>`,
  latewhite: `<body>${'<div class=lc><a href="#">link</a> <b>text</b></div>'.repeat(700)}`,
  sizzle: `<body style="${L}"><div id=big>${'<p>x <a href="#">y</a></p>'.repeat(300)}</div>`,
  countload: `<script>N=0;new MutationObserver(r=>{for(const x of r)if(x.target.localName==='p'&&x.target.dataset.owt)N++}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-owt']})</script><link rel=stylesheet href=slow.css><body>${'<p class=k>x</p>'.repeat(1500)}`,
  loadlabel: `<style>.k{background:#fff}#w[data-mode=dark] .k{background:#000;color:#fff}</style><body style="${L}"><img src=slow.svg><div id=w>${'<p class=k>x</p>'.repeat(400)}</div><script>addEventListener('DOMContentLoaded',()=>setTimeout(()=>{was=getComputedStyle(document.querySelector('.k')).backgroundColor;at=document.readyState;w.dataset.mode='dark'},150))</script>`,
  manylabels: `<style>p{background:#fff}[data-mode=dark] p{background:#000;color:#fff}</style><body style="${L}"><img src="slow2.svg">${('<div class=w>' + '<p>x</p>'.repeat(100) + '</div>').repeat(10)}<script>addEventListener('DOMContentLoaded',()=>setTimeout(()=>{at=document.readyState;was=getComputedStyle(document.querySelector('p')).backgroundColor;N=0;new MutationObserver(r=>{N+=r.length}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-owt']});document.querySelectorAll('.w').forEach(w=>{w.dataset.mode='dark'});setTimeout(()=>{soon=N},200)},150))</script>`,
  rawlabels: `<style>.b{height:30px}[data-mode=x] .b{background:#fffbe6}</style><body style="${L}"><img src=slow3.svg>${('<div class=w><div class=b>b</div>' + '<i>x</i>'.repeat(100) + '</div>').repeat(10)}<script>addEventListener('DOMContentLoaded',()=>setTimeout(()=>{at=document.readyState;document.querySelectorAll('.w').forEach(w=>{w.dataset.mode='x'});setTimeout(()=>{soon=[...document.querySelectorAll('.b')].filter(b=>getComputedStyle(b).backgroundColor==='rgb(255, 251, 230)').length},250)},150))</script>`,
  longpage: `<body style="${L}"><p id=top style="background:#eef">top</p>${'<p>x <a href="#">y</a></p>'.repeat(1500)}<p id=end style="background:#eef">end</p>`,
  windowdrag: `<style>.w{display:inline-block;width:20px;height:20px;overflow:hidden;position:relative}.w i{position:absolute;width:9000px;height:280px;left:-4000px;top:-100px}.w i::before{content:url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20width%3D%279000%27%20height%3D%27280%27%3E%3Crect%20x%3D%274000%27%20y%3D%27100%27%20width%3D%2720%27%20height%3D%2720%27%20fill%3D%27%23444746%27%2F%3E%3Crect%20x%3D%274100%27%20y%3D%27100%27%20width%3D%2720%27%20height%3D%2720%27%20fill%3D%27%23c5221f%27%2F%3E%3C%2Fsvg%3E")}</style><body style="${L}"><div id=src style="padding:20px">before some words here <span class=w><i id=ic></i></span> after</div><div id=ed contenteditable style="min-height:80px;border:1px solid">drop here</div>`,
  window: `<style>.w{width:20px;height:20px;overflow:hidden;position:relative;margin:10px}.w i{position:absolute;width:9000px;height:280px;left:-4000px;top:-100px}#wr i{left:-4100px}.w i.s::before{content:url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20width%3D%279000%27%20height%3D%27280%27%3E%3Crect%20x%3D%274000%27%20y%3D%27100%27%20width%3D%2720%27%20height%3D%2720%27%20fill%3D%27%23444746%27%2F%3E%3Crect%20x%3D%274100%27%20y%3D%27100%27%20width%3D%2720%27%20height%3D%2720%27%20fill%3D%27%23c5221f%27%2F%3E%3C%2Fsvg%3E")}#wm i{background:#444746;-webkit-mask:url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20width%3D%279000%27%20height%3D%27280%27%3E%3Crect%20x%3D%274000%27%20y%3D%27100%27%20width%3D%2720%27%20height%3D%2720%27%20fill%3D%27%23444746%27%2F%3E%3Crect%20x%3D%274100%27%20y%3D%27100%27%20width%3D%2720%27%20height%3D%2720%27%20fill%3D%27%23c5221f%27%2F%3E%3C%2Fsvg%3E") no-repeat;mask:url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20width%3D%279000%27%20height%3D%27280%27%3E%3Crect%20x%3D%274000%27%20y%3D%27100%27%20width%3D%2720%27%20height%3D%2720%27%20fill%3D%27%23444746%27%2F%3E%3Crect%20x%3D%274100%27%20y%3D%27100%27%20width%3D%2720%27%20height%3D%2720%27%20fill%3D%27%23c5221f%27%2F%3E%3C%2Fsvg%3E") no-repeat}</style><body style="${L}"><div class=w id=wg><i class=s></i></div><div class=w id=wr><i class=s></i></div><div class=w id=wm><i></i></div>`,
  samegrey: `<body style="${L}"><div style="background:#f8fafd;padding:20px"><div id=bar style="background:#f0f4f9;padding:20px"><button id=sb style="background:#f0f4f9;border:0">x</button><button id=sh style="background:#d3dbe5;border:0">y</button></div></div>`,
  shadowed: `<body style="${L}"><div id=h></div><script>h.attachShadow({mode:'open'}).innerHTML='<div id=e contenteditable style="font:bold 40px monospace;background:#fff;color:#000"><span style="color:#085">\u2588\u2588\u2588</span><span style="color:#219">\u2588\u2588\u2588</span></div>'</script>`,
};
const ICON = "<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><path fill='#444746' d='M2 2h16v6H2z'/></svg>";
let captchas = 0, endless = 0; // MB sent
const svgLog = []; let busy = 0, busiest = 0; // requests for icons
const server = http.createServer((q, s) => {
  if (q.url === '/slowimg') return setTimeout(() => s.end(), 1500);
  const p = q.url.slice(1), svg = p.endsWith('.svg');
  s.setHeader('content-type', svg ? 'image/svg+xml' : 'text/html');
  if (/^(icon|n\d+)\.svg/.test(p)) s.setHeader('access-control-allow-origin', '*');
  if (svg) {
    s.setHeader('cache-control', 'max-age=600');
    s.setHeader('vary', 'Origin');
    const r = { p, cors: !!q.headers.origin, referer: q.headers.referer };
    svgLog.push(r);
    if (p === 'sheet.svg') return s.end(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="80">${['#222', '#fff', '#dc2828', '#069'].map((c, i) => `<path fill="${c}" d="M2 ${i * 20 + 2}h16v6h-16z"/>`).join('')}<path fill="#900" d="M12 62h6v6h-6z"/></svg>`);
    if (/^slow\d?\.svg$/.test(p)) { setTimeout(() => s.end(ICON), 700); return; }
    if (p.startsWith('fat')) { s.setHeader('cache-control', 'max-age=600'); return s.end(ICON + `<!--${'x'.repeat(240 * 1024)}-->`); }
    if (p === 'endless.svg') { // doesn't say how big it is
      s.setHeader('access-control-allow-origin', '*');
      const more = () => { while (r.cors && endless < 100 && !s.destroyed) { endless++; if (!s.write(' '.repeat(1 << 20))) return s.once('drain', more); } s.end(); };
      return more();
    }
    if (p === 'huge.svg') { s.setHeader('access-control-allow-origin', '*'); s.end(ICON.replace('<path', `<!--${'x'.repeat(300000)}--><path`)); return; }
    if (p === 'captcha.svg') {
      s.setHeader('cache-control', 'no-store'); s.setHeader('content-type', 'image/svg+xml');
      return s.end(`<svg xmlns="http://www.w3.org/2000/svg" width="150" height="50"><path d="M5 40L145 10" stroke="#e02020" stroke-width="5"/><text x="20" y="36" font-size="32" font-weight="bold" fill="#111">${['AAAA', 'WXYZ', 'KKKK'][captchas++ % 3]}</text></svg>`);
    }
    if (p === 'logo2x.svg') {
      s.setHeader('access-control-allow-origin', '*');
      return s.end(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><path fill="#dc2828" d="M10 20h50v40h-50z"/><path fill="#141414" d="M76 20h104v40h-104z"/></svg>`);
    }
    if (p === 'vary.svg') { s.setHeader('cache-control', 'no-store'); s.setHeader('vary', 'Accept'); }
    if (p === 'once.svg' || p === 'hop.svg' || p === 'far.svg') s.setHeader('cache-control', 'no-store');
    if (p === 'far.svg') s.setHeader('access-control-allow-origin', '*');
    if (p === 'hop.svg') { s.writeHead(302, { location: `http://localhost:${server.address().port}/far.svg` }); s.end(); return; }
    if (r.cors) { busiest = Math.max(busiest, ++busy); setTimeout(() => { busy--; s.end(ICON); }, 60); return; }
  }
  if (p.startsWith('raw.css')) { s.setHeader('content-type', 'text/css'); return s.end('#r{background:#fffbe6}'); }
  if (p.startsWith('none.css')) { s.setHeader('content-type', 'text/css'); return s.end('.none{color:red}'); }
  if (p.startsWith('held.css')) { s.setHeader('content-type', 'text/css'); setTimeout(() => s.end('#top{background:#fffbe6;min-height:100vh}#end{background:#eef}'), 400); return; }
  if (p === 'heldpage') { // counts the pictures drawn with the site's own background, and keeps `load` from being heard
    s.write(`<!doctype html><head><script>document.addEventListener('load',(e)=>e.stopImmediatePropagation(),true);RAW=0;DRAWN=0;N=0;new MutationObserver((r)=>{for(const x of r)if(x.target.id==='top')N++}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-owt']});const f=()=>{const c=new MessageChannel();c.port1.onmessage=()=>{const e=document.querySelector('#top');if(!e)return;DRAWN++;if(getComputedStyle(e).backgroundColor==='rgb(255, 251, 230)')RAW++};c.port2.postMessage(0);if(performance.now()<1300)requestAnimationFrame(f);else if(!window.END){END=getComputedStyle(document.querySelector('#end')).backgroundColor;WRITES=N}};requestAnimationFrame(f)</script><link rel=stylesheet href="held.css?${Math.random()}"></head><body style="${L}"><div id=top>${'<p>x <b>y</b></p>'.repeat(3000)}</div><div id=end>end</div>`);
    setTimeout(() => s.end('<i>end</i>'), 1500);
    return;
  }
  if (p.startsWith('grown')) { // small at its first full pass, and still loading when it's big
    const css = (after) => `<link rel=stylesheet href="${p === 'grownraw' && after ? 'raw' : 'none'}.css?${after}" onload="${after}">`;
    s.write(`<!doctype html><script>N=0;new MutationObserver(r=>{for(const x of r)if(x.target.localName==='p')N++}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-owt']})</script><style>body{${L}}p{background:#f6f8fa}</style><body>${css('')}<i id=r style="position:fixed;left:0;top:0;width:90px;height:30px">x</i>`);
    setTimeout(() => s.write('<p>x <b>y</b></p>'.repeat(9000) + css('setTimeout(()=>{soon=N/9000;raw=getComputedStyle(r).backgroundColor},60)')), 150);
    setTimeout(() => s.end('<i>end</i>'), 1500);
    return;
  }
  if (p === 'streamed') { // its white part doesn't fill the screen yet at the first pass
    s.write(`<!doctype html><script>N=0;new MutationObserver(r=>{N+=r.length}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-owt']});addEventListener('load',()=>{early=N;N=0})</script><style>body{margin:0;background:#dde3ea;color:#111}#main{background:#fff}</style><body><div id=main><p id=one>x</p>`);
    setTimeout(() => s.write('<p>x</p>'.repeat(60)), 200);
    setTimeout(() => s.write('<p>x <b>y</b></p>'.repeat(6000)), 500);
    setTimeout(() => s.end('<i>end</i>'), 1000);
    return;
  }
  if (p === 'slow.css') { s.setHeader('content-type', 'text/css'); setTimeout(() => s.end('body{background:#fff;color:#111}.k{background:#f6f8fa}'), 250); return; }
  if (p === 'csp') s.setHeader('content-security-policy', "img-src 'self'");
  s.end(svg ? ICON : (pages[p] || '').replaceAll('${PORT}', server.address().port));
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/`;
const go = async (p) => { await page.send('Page.navigate', { url: base + p }); await sleep(1000); for (let i = 0; i < 50 && !await page.ev(`location.pathname === '/${p}' && document.readyState === 'complete'`); i++) await sleep(100); };
const cs = (sel, prop, ps) => page.ev(`getComputedStyle(document.querySelector('${sel}')${ps ? `, '${ps}'` : ''}).${prop}`);
const lum = (s) => { const [r, g, b] = s.match(/[\d.]+/g).map(Number); return r * 0.2126 + g * 0.7152 + b * 0.0722; };
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (${detail})`); if (!ok) failed++; };

// Disabled site: the button says so and the page is left alone.
await go('text');
await worker(`chrome.storage.local.set({disabled: ['${new URL(base).host}']})`);
await go('text');
const title = await worker(`chrome.tabs.query({}).then(ts => chrome.action.getTitle({tabId: ts[0].id}))`);
const untouched = await cs('#strong', 'color');
check('disabled site: button + untouched', /off for this site/.test(title) && untouched === 'rgb(17, 17, 17)', `title=${title} text=${untouched}`);
await worker(`chrome.storage.local.set({disabled: []})`);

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
check('dim never outshines secondary', lum(st) > lum(se) && lum(se) >= lum(di), `${st} / ${se} / ${di}`);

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
const tintShift = (under, over) => { const [u, o] = [under, over].map((s) => s.match(/[\d.]+/g).map(Number)); return Math.max(...[0, 1, 2].map((k) => Math.abs(o[k] - u[k]) * (o[3] ?? 1))); };
await go('chip');
const chip = await cs('#chip', 'backgroundColor');
const alpha = Number((chip.match(/rgba\([^)]*,\s*([\d.]+)\)/) || [, 1])[1]);
check('chip in card visible', alpha > 0.03 && tintShift(await cs('#card', 'backgroundColor'), chip) >= 5, `card=${await cs('#card', 'backgroundColor')} chip=${chip}`);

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
// Brave and Helium add a little noise to pixels read from a canvas.
const near = (a, b) => { const n = (s) => String(s).match(/\d+/g) || [], x = n(a), y = n(b); return x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) <= 2); };
const centerOf = (expr) => page.ev(`(() => { const r = (${expr}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
const move = async (x, y) => { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(250); };
const mid = (s) => centerOf(`document.querySelector('${s}')`);
const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(150); };

// Inherited text keeps its color after hover, appended content and attribute flips.
await go('inherit');
let [ix, iy] = await centerOf(`document.getElementById('ia')`);
await move(ix, iy); await move(600, 800);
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
check('modal scrim not taken as page base', !!sc0 && (await cs('#sc', 'backgroundColor')) === sc0, `${sc0} -> ${await cs('#sc', 'backgroundColor')}`);

// Hover moves between siblings inside a shadow root.
await go('shadow');
const sh = (id) => page.ev(`getComputedStyle(document.getElementById('host').shadowRoot.getElementById('${id}')).backgroundColor`);
const [s1x, s1y] = await centerOf(`document.getElementById('host').shadowRoot.getElementById('sb1')`);
const [s2x, s2y] = await centerOf(`document.getElementById('host').shadowRoot.getElementById('sb2')`);
await move(s1x, s1y); await move(s2x, s2y);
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
await move(nx, ny); await move(ax, ay);
await page.ev(`document.body.insertAdjacentHTML('beforeend', '<div><p id=n2>late <b id=n3>x</b></p></div>')`);
await sleep(300);
const nested = [await cs('#np', 'color'), await cs('#nb', 'color'), await cs('#n2', 'color'), await cs('#n3', 'color')];
check('nested text stays strong after hover and inserts', nested.every((c) => c === 'rgb(216, 222, 233)'), nested.join(' / '));

// Text on a gradient is judged against the gradient.
await go('grad');
const gi = await cs('#gb', 'backgroundImage'), gt = await cs('#gb', 'color');
const gStop = gi.match(/rgb\([^)]*\)/)[0];
check('text on a gradient stays readable', gStop !== 'rgb(26, 115, 232)' && ctr(gStop, gt) >= 3, `${gt} on ${gStop} = ${ctr(gStop, gt).toFixed(2)}:1`);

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
await move(tx0, ty0);
await click(tx0, ty0);
await sleep(400);
const t1 = await cs('#ts', 'backgroundColor');
check('toggle switch changes when clicked', t0 !== t1 && t1 === 'rgb(129, 161, 193)', `${t0} -> ${t1}`);

// A stylesheet added later is themed.
await go('latecss');
await page.ev(`document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '.card{background:#fffbe6;padding:20px}' }))`);
await sleep(800);
const lb = await cs('#lc', 'backgroundColor'), lt = await cs('#lc', 'color');
check('late stylesheet is themed', lb !== 'rgb(255, 251, 230)' && ctr(lb, lt) >= 4.5, `${lt} on ${lb} = ${ctr(lb, lt).toFixed(2)}:1`);

// --- round-4 audit ---
const { send, ev } = page;
const cmd = async (c) => { await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'F13', commands: [c] }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F13' }); await sleep(200); };
// The colors really painted in a part of the screen, most common first.
const colorsIn = async (x, y, width, height) => {
  const shot = (await page.send('Page.captureScreenshot', { format: 'png', clip: { x: Math.round(x), y: Math.round(y), width, height, scale: 1 } })).result.data;
  return new Set(await page.ev(`(async()=>{const i=new Image();i.src='data:image/png;base64,${shot}';await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);const d=x.getImageData(0,0,c.width,c.height).data,m={};for(let k=0;k<d.length;k+=4){const q=d[k]+','+d[k+1]+','+d[k+2];m[q]=(m[q]||0)+1}return Object.keys(m).sort((a,b)=>m[b]-m[a])})()`));
};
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
await t('colored editor text repainted, HTML untouched', 'edcolor', async () => { const h = await ev(`document.getElementById('e').innerHTML`); const hl = await ev(`[...CSS.highlights.keys()].length`); await send('Page.captureScreenshot'); const v = await cs('#s', 'color'); const [x, y] = await mid('#s'); const seen = await colorsIn(x - 60, y - 12, 120, 24); return [hl > 0 && [...seen].some((c) => near(c, '216,222,233')) && ![...seen].some((c) => near(c, '0,0,0')) && !/216|owt/.test(h), `color=${v} highlights=${hl} painted=${[...seen].slice(0, 3).join(' ')}`]; });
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
await t('placeholder contrast', 'placeholder', async () => { const f = await cs('#i', 'color', '::placeholder'), b = await cs('#i', 'backgroundColor'); const c = ctr(f, b); return [c >= 3, `${f} on ${b} ${c.toFixed(2)}:1`]; });
await t('box-shadow outline', 'shadowb', async () => { const v = await cs('#d', 'boxShadow'); return [!v.includes('255, 255, 255') && !v.includes('208, 215, 222'), v]; });
await t('system dark/light flips after load', 'scheme', async () => { await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await sleep(900); const v = await cs('#d', 'backgroundColor'); await send('Emulation.setEmulatedMedia', { features: [] }); return [v !== 'rgb(34, 34, 34)', v]; });
await t('srcdoc iframe themed', 'srcdoc', async () => { const v = await ev(`getComputedStyle(document.getElementById('f').contentDocument.body).backgroundColor`); return [v !== 'rgb(255, 255, 255)', v]; });
await t('see-through iframe stays see-through', 'tframe', async () => { const v = await ev(`(()=>{const d=document.getElementById('f').contentDocument;return getComputedStyle(d.documentElement).backgroundColor+' '+getComputedStyle(d.body).backgroundColor+' text '+getComputedStyle(d.querySelector('p')).color})()`); return [v.startsWith('rgba(0, 0, 0, 0)'), v]; });
await t('dark logo inverted on a dark theme', 'logo', async () => { const v = await cs('#l', 'filter'), ph = await cs('#ph', 'filter'), col = await cs('#col', 'filter'); return [v === 'invert(1)' && ph === 'none' && col === 'none', `logo=${v} photo=${ph} colored=${col}`]; });
await t('pressed color ends when released elsewhere', 'active', async () => { const [x, y] = await mid('#b'); const rest = await cs('#b', 'backgroundColor'); await move(x, y); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await sleep(200); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 700, button: 'left', buttons: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 900, y: 700, button: 'left', clickCount: 1 }); await sleep(300); const v = await cs('#b', 'backgroundColor'); return [v !== RED, `rest=${rest} after=${v}`]; });
await t('sibling that stops matching is reset', 'unsib', async () => { const a = await cs('#p', 'backgroundColor'); await ev(`document.getElementById('t').className=''`); await sleep(300); const v = await cs('#p', 'backgroundColor'); return [a !== v && v === 'rgba(0, 0, 0, 0)', `${a} -> ${v}`]; });
await t("image the site filters itself is left alone", 'filt', async () => { const v = await cs('#l', 'filter'); return [v === 'invert(1) sepia(1)', v]; });
await t('copying keeps an inline transition', 'copytr', async () => { await ev(`getSelection().selectAllChildren(document.getElementById('c'))`); await cmd('copy'); const v = await ev(`document.getElementById('c').style.transition`), k = await cs('#c', 'color'); const d = await cs('#c', 'transitionDuration'); return [/color 1s/.test(v) && d === '1s' && k === FG, `${v} / ${d} / ${k}`]; });
for (const [name, file] of [['faint accents (Rose Pine)', 'rose-pine'], ['raised = background (Last Horizon)', 'last-horizon'], ['raised = background (Solitude)', 'solitude'], ['faint accents (Catppuccin Latte)', 'catppuccin-latte'], ['faint accents (Flexoki Light)', 'flexoki-light']]) {
  copyFileSync(`/usr/share/omarchy/themes/${file}/colors.toml`, join(ext, 'colors.toml'));
  await t(`theme: ${name}`, 'theme', async () => { await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(700); const bg = await cs('body', 'backgroundColor'), card = await cs('#card', 'backgroundColor'), fg = await cs('body', 'color'); const cols = []; for (const s of ['#a', '#y', '#b', '#g', '#c', '#m']) cols.push(await cs(s, 'color')); return [bg !== 'rgb(255, 255, 255)' && card !== bg && cols.every((c) => ctr(c, bg) >= 3 && c !== fg), `bg ${bg} card ${card} worst link ${Math.min(...cols.map((c) => ctr(c, bg))).toFixed(2)}:1, plain-text links ${cols.filter((c) => c === fg).length}`]; });
}

// --- 0.3.0: Opus + Neon audit of 0.2.2 ---
nord();
await go('text');
const html = (s) => ev(`document.querySelector('${s}').innerHTML`);
const drag = async (from, to) => { // text or image drag with the real drag-and-drop machinery
  let data = null;
  const on = (e) => { const m = JSON.parse(e.data); if (m.method === 'Input.dragIntercepted') data = m.params.data; };
  page.ws.addEventListener('message', on);
  await send('Input.setInterceptDrags', { enabled: true });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from[0], y: from[1] });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from[0], y: from[1], button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i < 6; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from[0] + i * 6, y: from[1] + i * 3, button: 'left', buttons: 1 }); await sleep(40); }
  await sleep(200);
  if (data && to) for (const type of ['dragEnter', 'dragOver', 'drop']) { await send('Input.dispatchDragEvent', { type, x: to[0], y: to[1], data }); await sleep(60); }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: (to || from)[0], y: (to || from)[1], button: 'left', clickCount: 1 });
  await send('Input.setInterceptDrags', { enabled: false });
  page.ws.removeEventListener('message', on);
  await sleep(250);
  return data;
};
const selectA = `document.getElementById('e').focus();getSelection().setBaseAndExtent(a.firstChild,0,a.lastChild,3)`;
for (const p of ['paste', 'pastecss']) for (const how of ['copy', 'cut']) {
  await t(`${how} and paste in an editor adds no colors (${p})`, p, async () => { await ev(selectA); await sleep(150); await cmd(how); await ev(`getSelection().collapse(z.firstChild,3)`); await cmd('paste'); const h = await html('#e'); return [h.includes('zedalpha <b>bold</b> te') && !/style|owt/.test(h), h]; });
}
await t('page text pasted into an editor stays plain', 'paste', async () => { await ev(`getSelection().selectAllChildren(out)`); await cmd('copy'); await ev(`document.getElementById('e').focus();getSelection().collapse(z.firstChild,3)`); await cmd('paste'); const h = await html('#e'); return [/zedplain page <a href="[^"]*#">text<\/a>/.test(h) && !/style|owt/.test(h), h]; });
await t('page text dropped into an editor carries no theme colors', 'paste', async () => { await ev(`getSelection().selectAllChildren(out)`); const f = await ev(`(r=>[r.x+20,r.y+8])(out.getBoundingClientRect())`), to = await ev(`(r=>[r.x+26,r.y+8])(z.getBoundingClientRect())`); const d = await drag(f, to); const h = await html('#e'); return [!!d && /plain page <a href="[^"]*"[^>]*>text/.test(h) && !/color|owt/.test(h), h]; });
await t('fade-out finishes and its overlay goes away', 'fade', async () => { await ev(`m.classList.add('closing')`); await sleep(900); const [x, y] = await mid('#b'); await move(x, y); await click(x, y); const l = await ev(`log.join()`); return [l === 'end,clicked', l]; });
await t('transition: all keeps its non-color parts', 'fadeall', async () => { await ev(`m.classList.add('closing')`); await sleep(900); const l = await ev(`log.join()`); return [/end clip-path/.test(l) && /end opacity/.test(l) && !/cancel (clip|opac)/.test(l), l]; });
await t('pausing colors keeps the other durations', 'timing', async () => { await ev(`d.className='x';d.style.opacity='.5'`); await sleep(500); const o = Number(await cs('#d', 'opacity')); return [o > 0.85, `opacity after 0.5 of 5 s: ${o}`]; });
await t('inline transition-duration survives', 'longhand', async () => { await ev(`d.className='x'`); await sleep(300); const v = await ev(`d.getAttribute('style')`), k = await cs('#d', 'transitionDuration'); return [v === 'transition-duration:.4s' && k === '0.4s', `${v} / ${k}`]; });
await t('inline var() background and border survive', 'varbg', async () => { const g = async () => [await cs('#c', 'backgroundColor'), await cs('#c', 'borderTopColor'), await ev(`getComputedStyle(h.shadowRoot.getElementById('s')).backgroundColor`)].join(' | '); const a = await g(); for (const s of ['#c', '#h']) await move(...await mid(s)); await move(1100, 850); await ev(`document.body.className='x'`); await sleep(600); const b = await g(); const st = await ev(`c.getAttribute('style')+h.shadowRoot.getElementById('s').getAttribute('style')`); return [a === b && a === [BLUE, RED, BLUE].join(' | ') && (st.match(/var\(/g) || []).length === 3, `${a} -> ${b}`]; });
await t('non-editable parts of an editor are left alone', 'island', async () => { const h = await html('#e'); return [h === await ev(`(()=>{const x=document.createElement('div');x.innerHTML='<p>Hi <span contenteditable=false class=m style="background:#eef">@bob</span> ok</p><figure contenteditable=false><i>pic</i><figcaption contenteditable=true>cap</figcaption></figure>';return x.innerHTML})()`), h]; });
await t('pages reading their own HTML get no theme colors', 'readdom', async () => { await ev(`ed.innerHTML=post.innerHTML;l.innerHTML+='<p>two</p>'`); await sleep(400); const v = await ev(`[ed.innerHTML,new XMLSerializer().serializeToString(s),k.style.backgroundColor,l.innerHTML,h.shadowRoot.innerHTML].join(' ~ ')`); return [!/!important|216|235, 203|191, 97/.test(v) && v.startsWith('<p>Hello <a href="#">link</a></p> ~') && v.includes('rgb(255, 0, 0)'), v]; });
await t('page guarding its own style attribute does not loop', 'guard', async () => { await sleep(500); const v = await ev(`n`); return [v < 3, `${v} rewrites`]; });
await t("rules a page adds to the last stylesheet stay", 'lastsheet', async () => { await ev(`(s=>s.insertRule('#d{width:77px}',s.cssRules.length))(document.styleSheets[document.styleSheets.length-1]);document.body.className='x'`); await sleep(700); const v = await cs('#d', 'width'); return [v === '77px', v]; });
await t('page replacing its stylesheet list keeps the theme', 'replaced', async () => { const a = await cs('#d', 'backgroundColor'); await ev(`document.adoptedStyleSheets=[new CSSStyleSheet()]`); await sleep(1400); const b = await cs('#d', 'backgroundColor'); return [a === b && a !== 'rgb(238, 238, 238)', `${a} -> ${b}`]; });
await t("site's !important in a cascade layer is themed", 'layered', async () => { const v = await cs('#d', 'backgroundColor'); return [v === 'rgb(59, 66, 82)', v]; });
await t('number of generated rules is capped', 'manycolors', async () => { const n = await ev(`new Set([...document.querySelectorAll('[data-owt]')].map(e=>e.dataset.owt)).size`), v = await cs('#last', 'backgroundColor'); return [n <= 500 && v !== 'rgb(238, 238, 238)', `${n} rules, last element ${v}`]; });
await t('copying inside a shadow root carries no theme colors', 'shcopy', async () => { const [x, y] = await ev(`(r=>[r.x+20,r.y+8])(h.shadowRoot.getElementById('p').getBoundingClientRect())`); for (const n of [1, 2, 3]) for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: n }); await sleep(200); await cmd('copy'); await ev(`document.getElementById('t').focus()`); await cmd('paste'); const g = String(await ev(`window.got`)); const k = await ev(`getComputedStyle(document.querySelector('#h').shadowRoot.getElementById('p')).color`); return [g.includes('rgb(34, 34, 34)') && !/216, 222|owt/.test(g) && k === FG, `${k} ${g.slice(-110)}`]; });
await t('dragged logo is not inverted', 'logo', async () => { const d = await drag(await mid('#l')); const h = (d?.items || []).filter((i) => i.mimeType === 'text/html').map((i) => i.data.replace(/data:image[^"]+/, '..')).join(); await sleep(200); return [/<img/.test(h) && !/invert|owt/.test(h) && await cs('#l', 'filter') === 'invert(1)', h]; });
await t('custom element with a color transition recovers', 'cardfade', async () => { const a = await cs('#mc', 'backgroundColor'); await ev(`mc.classList.add('hi')`); await sleep(800); const b = await cs('#mc', 'backgroundColor'); await ev(`mc.classList.remove('hi')`); await sleep(800); const k = await cs('#mc', 'backgroundColor'); return [a === k && b === BLUE, `${a} -> ${b} -> ${k}`]; });
await t('sprite icons follow the place they are used', 'sprite', async () => { const o = []; for (const i of ['i1', 'i2', 'i3', 'i4']) { const [x, y] = await mid('#' + i); o.push([...await colorsIn(x - 2, y - 2, 4, 4)][0]); } return [near(o, '34,39,48 163,190,140 216,222,233 191,97,106'), o.join(' ')]; });
await t('icon cut-outs stay readable, also after a redo', 'badge', async () => { const g = async () => [ctr(await cs('#play', 'fill'), await cs('#bg', 'fill')), ctr(await cs('#glyph', 'fill'), await cs('#hole', 'fill'))].map((n) => n.toFixed(1)).join(' '); const play = ctr(await cs('#play', 'fill'), await cs('#bg', 'fill')); const a = await g(), f = await cs('#hole', 'fill'); await ev(`hole.setAttribute('class','x')`); await sleep(300); return [play >= 2.5 && a === await g() && f === await cs('#hole', 'fill'), `${a} | ${f} -> ${await cs('#hole', 'fill')}`]; });
await t('shapes inside a mask keep their colors', 'mask', async () => { const v = await cs('#k rect', 'fill'); const [x, y] = await mid('#v'); const p = [...await colorsIn(x - 2, y - 2, 4, 4)][0]; return [v === 'rgb(255, 255, 255)' && near(p, '129,161,193'), `${v} painted ${p}`]; });
await t('focus ring visible, faint outline stays faint', 'ring', async () => { await ev(`b.focus()`); await sleep(250); const bg = await cs('body', 'backgroundColor'), o = ctr(await cs('#b', 'outlineColor'), bg), q = ctr(await cs('#q', 'outlineColor'), bg); return [o >= 3 && q < 3, `ring ${o.toFixed(2)}:1 quiet ${q.toFixed(2)}:1`]; });
await t(':focus-within shows and ends', 'form', async () => { const a = await cs('#w', 'borderTopColor'); await ev(`document.getElementById('n').focus()`); await sleep(250); const b = await cs('#w', 'borderTopColor'); await ev(`document.activeElement.blur()`); await sleep(250); const k = await cs('#w', 'borderTopColor'); return [a === k && b === BLUE, `${a} -> ${b} -> ${k}`]; });
await t('only one radio button looks selected', 'form', async () => { await ev(`r1.focus()`); const o = []; for (let i = 0; i < 2; i++) { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 }); await sleep(300); o.push((await Promise.all(['#s1', '#s2', '#s3'].map((s) => cs(s, 'backgroundColor')))).map((c) => (c === BLUE ? 'X' : '-')).join('')); } return [o.join() === '-X-,--X', o.join()]; });
await t('reused rule reaches a new shadow root', 'reuse', async () => { await ev(`(()=>{const d=document.createElement('div');d.id='dyn';d.attachShadow({mode:'open'}).innerHTML='<style>#p::before{content:"A";background:#ffffcc;color:#111}</style><p id=p>s</p>';document.body.append(d)})()`); await sleep(400); const v = await ev(`getComputedStyle(dyn.shadowRoot.getElementById('p'),'::before').backgroundColor`); return [v === 'rgb(59, 66, 82)', v]; });
await t('hover too close to rest color is nudged', 'nudge', async () => { const a = await cs('#r', 'backgroundColor'); await move(...await mid('#r')); const b = await cs('#r', 'backgroundColor'); await move(1100, 850); return [a !== b && await cs('#r', 'backgroundColor') === a, `${a} -> ${b}`]; });
await t('colored editor text prints dark', 'print', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'owt-pdf-'));
  writeFileSync(join(dir, 'p.pdf'), Buffer.from((await send('Page.printToPDF', { printBackground: true })).result.data, 'base64'));
  try { execFileSync('pdftoppm', ['-r', '50', '-singlefile', join(dir, 'p.pdf'), join(dir, 'p')]); } catch { return [true, 'SKIPPED: needs pdftoppm (poppler)']; }
  const b = readFileSync(join(dir, 'p.ppm')); let dark = 0, pale = 0;
  for (let i = b.indexOf('255\n') + 4; i < b.length; i += 3) { if (b[i] < 40 && b[i + 2] < 40) dark++; else if (b[i] === 216 && b[i + 1] === 222) pale++; }
  await sleep(400);
  return [dark > 300 && pale === 0 && await cs('body', 'backgroundColor') === 'rgb(46, 52, 64)', `dark ${dark} pale ${pale}`];
});
await t('site turned off in another tab is untouched, and comes back', 'other', async () => {
  const look = async () => `${await cs('body', 'backgroundColor')} ${await cs('#h', 'color')}`;
  const set = async (list) => { await worker(`chrome.storage.local.set({disabled:${JSON.stringify(list)}})`); await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(600); };
  const a = await look(); await set([await ev(`location.host`)]);
  await move(...await mid('#h')); await ev(`document.body.className='x'`); await sleep(600);
  const b = await look(), marks = await ev(`document.querySelectorAll('[data-owt]').length+CSS.highlights.size`);
  await set([]); await move(1100, 850); const k = await look();
  return [b === 'rgb(255, 255, 255) rgb(17, 17, 17)' && marks === 0 && a === k, `${a} -> ${b} (${marks} left) -> ${k}`];
});
// --- 0.3.0: second audit ---
await t('nothing of ours is added to the page itself', 'untouched', async () => { const v = await ev(`(()=>{const s=document.styleSheets[0];s.cssRules[0].style.height='50px';s.insertRule('#d{width:222px}',1);const c=getComputedStyle(d);return [document.documentElement.firstChild.nodeName,document.styleSheets.length,c.height,c.width].join()})()`); return [v === 'HEAD,1,50px,222px', v]; });
await t('layered !important utilities are themed, also on hover', 'twlayer', async () => { const a = await cs('#d', 'backgroundColor'); await move(...await mid('#d')); const b = await cs('#d', 'backgroundColor'); await move(1100, 850); const k = await cs('#d', 'backgroundColor'), s = await ev(`q.getAttribute('style')`); return [a === k && a !== b && ![a, b].some((v) => /25[0-5], 2/.test(v)) && s === null, `${a} -> ${b} -> ${k}`]; });
await t('page that morphs its HTML keeps the theme', 'morph', async () => { const g = async () => `${await cs('#c', 'backgroundColor')} ${await cs('#q', 'color')}`; const a = await g(); await ev(`document.querySelectorAll('[data-owt]').forEach(e=>e.removeAttribute('data-owt'))`); await sleep(500); const b = await g(); return [a === b && !a.includes('246, 248'), `${a} -> ${b}`]; });
await t('copying across a web component shows its site colors', 'across', async () => { const k = await ev(`themed()`); await ev(`getSelection().setBaseAndExtent(p1.firstChild,0,p2.firstChild,5)`); await cmd('copy'); const v = await ev(`window.at`); await sleep(300); return [k === FG && v === 'rgb(34, 34, 34)' && await ev(`themed()`) === FG, `${k}, while copying ${v}`]; });
await t("text moved inside an editor keeps its author's colors", 'move', async () => { await ev(`document.getElementById('e').focus();getSelection().selectAllChildren(w)`); const f = await mid('#w'), to = await ev(`(r=>[r.x+40,r.y+8])(z.getBoundingClientRect())`); const d = await drag(f, to); const h = await html('#z'); return [!!d && /IMPORTANT/.test(h) && /208, 0, 0|d00000/.test(h) && /255, 255, 0|ffff00/.test(h) && !/216, 222|46, 52|59, 66|owt/.test(h), h]; });
await t('text dropped from another window adds no colors', 'pastecss', async () => { const [x, y] = await ev(`(r=>[r.x+10,r.y+8])(z.getBoundingClientRect())`); const data = { items: [{ mimeType: 'text/html', data: '<span style="color:rgb(34, 34, 34);background-color:rgb(250, 250, 250)">dropped</span>' }], dragOperationsMask: 1 }; for (const type of ['dragEnter', 'dragOver', 'drop']) { await send('Input.dispatchDragEvent', { type, x, y, data }); await sleep(60); } await sleep(200); const h = await html('#z'); return [h.includes('dropped') && !/style|owt/.test(h), h]; });
await t('joining lines saves no editor background', 'join', async () => { await ev(`document.getElementById('e').focus();getSelection().collapse(z.firstChild,0);document.execCommand('delete')`); const h = await html('#e'); return [h.includes('onetwo') && !/style/.test(h), h]; });
await t('past the rule cap, existing rules are still shared', 'capped', async () => { await ev(`document.body.append(Object.assign(document.createElement('p'),{id:'two',textContent:'y'}))`); await sleep(400); const v = await ev(`[one,two].map(e=>e.getAttribute('data-owt')+'/'+e.getAttribute('style')).join()`); return [/^(\d+)\/null,\1\/null$/.test(v), v]; });
const uncache = () => send('Network.clearBrowserCache');
const crossIcons = (on) => worker(`chrome.storage.local.set({crossIcons:${on}})`);
await uncache(); svgLog.length = 0;
await t('icons from other servers are not requested by default', 'icons', async () => { await sleep(300); const n = svgLog.filter((r) => r.cors).length, v = await cs('#cross', 'backgroundImage'); return [svgLog.length > 0 && n === 0 && v.includes('/icon.svg'), `${n} extra requests, ${v}`]; });
await uncache(); svgLog.length = 0;
await t("the site's own icons are repainted without a second request", 'own', async () => { const v = await cs('#a', 'backgroundImage'), n = svgLog.filter((r) => r.p === 'icon.svg').length; return [v.includes('data:image/png') && n === 1, `${n} request(s), ${v.slice(0, 40)}`]; });
const press = async (key, code) => { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code }); await sleep(250); };
const CLEAN = ['<p>onetwo words</p>', '<h2>one<span style="color: rgb(34, 34, 34);">two words</span></h2>', '<p>onetwo words</p>'];
const joins = (put, act) => async () => { const v = []; for (const n of [1, 2, 3]) { const [x, y] = await mid(`#e${n} p:last-child`); await click(x, y); await ev(`(()=>{const e=e${n},a=e.firstElementChild.firstChild,b=e.lastElementChild.firstChild;${put}})()`); await act(); v.push(await html(`#e${n}`)); } return [v, v.join('')]; };
await t('Backspace joining lines writes no colors into the text', 'joins', async () => { const [v, d] = await joins('getSelection().collapse(b,0)', () => press('Backspace', 8))(); return [v.join() === CLEAN.join(), d]; });
await t('Delete joining lines writes no colors into the text', 'joins', async () => { const [v, d] = await joins('getSelection().collapse(a,3)', () => press('Delete', 46))(); return [v.join() === CLEAN.join(), d]; });
await t('typing over two lines writes no colors into the text', 'joins', async () => { const [v, d] = await joins('getSelection().setBaseAndExtent(a,2,b,1)', () => send('Input.insertText', { text: 'Z' }))(); return [v.join() === CLEAN.map((s) => s.replace(/one(<span[^>]*>)?two/, 'onZ$1wo')).join(), d]; });
await t('big popover is themed whole', 'bigpop', async () => { await ev(`m.showPopover()`); await sleep(300); const a = await cs('#f', 'color'), b = await cs('#f', 'backgroundColor'); return [b !== 'rgb(238, 238, 255)' && ctr(a, b) >= 4.5, `${a} on ${b}`]; });
await t('Ctrl+Shift+Backspace joining lines writes no colors into the text', 'joins', async () => { const [v, d] = await joins('getSelection().collapse(b,0)', async () => { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8, modifiers: 10 }); await sleep(200); })(); return [v.join() === CLEAN.join(), d]; });
await t('joining lines inside a web component writes no colors into the text', 'joinshadow', async () => { await ev(`(()=>{const e=R.getElementById('e');e.focus();getSelection().collapse(e.lastElementChild.firstChild,0)})()`); await sleep(200); await press('Backspace', 8); await sleep(200); const h = await ev(`R.getElementById('e').innerHTML`); return [h === '<p>onetwo words</p>', h]; });
await t('dialog backdrop is themed from its first frame', 'popover', async () => { const v = await ev(`(async()=>{const d=document.getElementById('dlg'),o=[];d.showModal();for(let i=0;i<4;i++){await new Promise(requestAnimationFrame);await new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=r;c.port2.postMessage(0)});o.push(getComputedStyle(d,'::backdrop').backgroundColor)}return o.join('|')})()`); return [v.split('|').every((x) => x === 'rgba(46, 52, 64, 0.9)'), v]; });
await uncache(); svgLog.length = 0;
await t('images the browser may not keep are not asked for again', 'once', async () => { await sleep(5000); const n = svgLog.filter((r) => r.p === 'once.svg').length; return [n === 1, `${n} request(s)`]; });
await t('an invalid image address does not stop the theme', 'badurl', async () => { const v = await cs('#t', 'color'); return [v === 'rgb(216, 222, 233)', v]; });
await uncache();
await t('an icon that loads slowly is still repainted', 'slow', async () => { await sleep(4500); const v = await cs('#a', 'backgroundImage'); return [v.includes('data:image/png'), v.slice(0, 50)]; });
await crossIcons(true); await uncache();
await t("one image that's too big doesn't rule out its server", 'cdn', async () => { await sleep(1500); const v = await cs('#late', 'backgroundImage'); return [v.includes('data:image/png'), v.slice(0, 50)]; });
await crossIcons(false);
await t('two-color logos and round photos keep their colors', 'judged', async () => { const v = [await cs('#duo', 'filter'), await cs('#duo', 'content'), await cs('#face', 'filter'), await cs('#face', 'content')]; return [v.join() === 'none,normal,none,normal', v.join().slice(0, 90)]; });
await t('a repainted SVG without a size keeps its size', 'judged', async () => { const v = await ev(`[vb.width,vb.height,getComputedStyle(vb).content.includes('data:image/png')].join()`); return [v === '160,40,true', v]; });
await t('an image swapped inside a component is updated', 'judged', async () => { const g = () => ev(`getComputedStyle(sw).content`); const b = await g(); await ev(`swap()`); await sleep(500); const k = await g(); return [b.includes('data:') && k.includes('data:') && b !== k, `${b.length} ${k.length} ${b !== k}`]; });
const sized = (width) => send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
svgLog.length = 0;
await t('an image on the page is repainted without asking for it again, whatever its headers', 'vary', async () => { const v = await cs('#a', 'filter'), n = svgLog.filter((r) => r.p === 'vary.svg').length; return [v === 'invert(1)' && n === 1, `${v}, ${n} request(s)`]; });
await t('an icon that a narrower window shows is repainted', 'hidicon', async () => { await sleep(21500); await sized(800); await sleep(2000); const v = await cs('#a', 'backgroundImage'); await sized(1200); return [v.includes('data:image/png'), v.slice(0, 50)]; });
await t('a repainted SVG without a size grows with the window', 'widen', async () => { const a = await ev(`a.width`); await sized(1800); await sleep(700); const v = await ev(`a.width+' '+getComputedStyle(a).content.includes('data:image/png')`); await sized(1200); return [a === 180 && v === '270 true', `${a} -> ${v}`]; });
await send('Emulation.clearDeviceMetricsOverride');
await t('a dialog backdrop that fades in is themed', 'fadeback', async () => { await ev(`d.showModal()`); await sleep(700); const v = await ev(`getComputedStyle(d,'::backdrop').backgroundColor`); return [v === 'rgba(46, 52, 64, 0.85)', v]; });
await t('colors follow a field that turns valid while typing', 'typing', async () => { const g = async () => [await cs('#i', 'borderTopColor'), await cs('#b', 'backgroundColor')]; await ev(`i.focus()`); await sleep(200); const a = await g(); await send('Input.insertText', { text: 'x' }); await sleep(200); const b = await g(); return [a[0] !== b[0] && a[1] !== b[1], `${a} -> ${b}`]; });
await worker(`chrome.storage.local.set({disabled:['127.0.0.1:${server.address().port}']})`);
await t('a tab opened while the site was off is themed once it is on again', 'text', async () => { const a = await cs('body', 'backgroundColor'); await worker(`chrome.storage.local.set({disabled:[]})`); await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(500); const b = await cs('body', 'backgroundColor'); return [a === 'rgb(255, 255, 255)' && b === 'rgb(46, 52, 64)', `${a} -> ${b}`]; });
await worker(`chrome.storage.local.set({disabled:[]})`);
await t('a component that swaps its stylesheets keeps the theme', 'reskin', async () => { const g = () => ev(`getComputedStyle(R.getElementById('p')).backgroundColor`); const a = await g(); await ev(`skin('#cc0000')`); await sleep(1400); const b = await g(); return [a !== b && ![a, b].some((v) => /26, 115, 232|204, 0, 0/.test(v)), `${a} -> ${b}`]; });
await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await t('a new picture at the same address is shown, not the old one', 'captcha', async () => { const g = () => cs('#a', 'content'); await sleep(500); const s = [await g()]; await ev(`w.innerHTML=''`); await send('HeapProfiler.collectGarbage'); await ev(`w.innerHTML='<img id=a src="/captcha.svg">'`); await sleep(1000); s.push(await g()); await ev(`w.innerHTML=''`); await send('HeapProfiler.collectGarbage'); await ev(`w.innerHTML='<img id=a src="/captcha.svg">'`); await sleep(1000); s.push(await g()); return [new Set(s).size === 3 && s.every((v) => v.includes('data:image/png')), `${new Set(s).size} different of 3, ${captchas} sent`]; });
await send('Network.setCacheDisabled', { cacheDisabled: false }); await send('Network.disable');
await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 2, mobile: false });
await t('a repainted 2x logo stays sharp', 'sharp', async () => { await sleep(500); const v = await ev(`(async()=>{const m=getComputedStyle(a).content.match(/url\\("(.*?)"\\)/);if(!m)return 'original';const i=new Image();i.src=m[1];await i.decode();return i.naturalWidth+' shown '+a.width})()`); return [v === '300 shown 150', v]; });
await send('Emulation.clearDeviceMetricsOverride');
await t('an image with itself as its background is no problem', 'selfback', async () => { await sleep(500); await ev(`b.className='x'`); await sleep(500); const v = [await cs('#b', 'backgroundColor'), await ev(`document.querySelectorAll('[data-owt-nt]').length`)]; return [v[0] !== 'rgb(238, 238, 238)' && v[1] === 0, v]; });
await t('components keep the theme after one moves to an iframe', 'moved', async () => { await ev(`f.contentDocument.body.append(h)`); await sleep(1300); await ev(`skin(k,'#cc0000')`); await sleep(1400); const v = await ev(`getComputedStyle(k.shadowRoot.querySelector('p')).backgroundColor`); return [v !== 'rgb(204, 0, 0)', v]; });
await worker(`chrome.storage.local.set({crossIcons:true})`);
await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 2, mobile: false });
await t("another server's 2x logo keeps its size", 'farsharp', async () => { await sleep(1200); const v = await ev(`a.getBoundingClientRect().width+' '+getComputedStyle(a).content.includes('data:image/png')`); return [v === '100 true', v]; });
await send('Emulation.clearDeviceMetricsOverride');
await worker(`chrome.storage.local.set({crossIcons:false})`);
const hop = async () => { await sleep(500); const far = svgLog.filter((r) => r.p === 'far.svg').length, again = svgLog.filter((r) => r.p === 'hop.svg'), v = await cs('#a', 'backgroundImage'); return [far === 1 && again.length === 1 && v.includes('hop.svg'), `${far} request(s) to the other server (1 is the page's), ${JSON.stringify(again)}, ${v.slice(0, 50)}`]; };
await uncache(); svgLog.length = 0;
await t("an icon that redirects to another server isn't followed there", 'hop', hop);
await t('setting applies to open tabs, both ways', 'icons', async () => { const g = async () => (await cs('#cross', 'backgroundImage')).includes('data:image/png'); const a = await g(); await crossIcons(true); await sleep(900); const b = await g(); await crossIcons(false); await sleep(900); const k = await g(); return [!a && b && !k, [a, b, k].join()]; });
await crossIcons(true);
await uncache(); svgLog.length = 0;
await t('requests to other servers carry no page address', 'icons', async () => { const r = svgLog.filter((r) => r.cors); return [r.length > 0 && r.every((x) => !x.referer), JSON.stringify(r)]; });
svgLog.length = 0; busiest = 0;
await t('icon requests are limited, at once and in total', 'many', async () => { await sleep(5000); const n = svgLog.filter((r) => r.cors).length, last = await ev(`getComputedStyle(document.body.lastElementChild).backgroundImage`); return [n === 300 && busiest <= 6 && last.includes('n399.svg'), `${n} requests, ${busiest} at once, last one ${last}`]; });
await t('memory for icons is limited; the rest keep their colors', 'heavy', async () => { await sleep(1500); const n = await ev(`[...document.querySelectorAll('i')].filter(e=>getComputedStyle(e).backgroundImage!==e.style.backgroundImage).length`); return [n > 40 && n <= 67, `${n} of 120 repainted (250x250, 32 MB)`]; });
for (const [name, page, min, max] of [['copies of a big shared file count at full size', 'bigsheet', 8, 15], ["an image's own file counts too", 'fatfiles', 60, 104]]) {
  await t(`memory for icons: ${name}`, page, async () => { await sleep(4000); const n = await ev(`[...document.querySelectorAll('i')].filter(e=>getComputedStyle(e).backgroundImage.includes('image/png')).length`); return [n >= min && n <= max, `${n} repainted`]; });
}
await t('image icons take the theme color', 'icons', async () => { const o = {}; for (const [k, s, dx] of [['bg', '#a', 0], ['mask', '#msk', 0], ['cross', '#cross', 0]]) { const [x, y] = await mid(s); o[k] = [...await colorsIn(x - 4, y - 6, 8, 3)][0]; } const [px, py] = await ev(`(r=>[r.x+6,r.y+8])(p.getBoundingClientRect())`); o.pseudo = (await cs('#p', 'backgroundImage', '::before')).includes('data:image/png'); const v = JSON.stringify(o); return [Object.values(o).slice(0, 3).every((c) => near(c, '216,222,233') || near(c, '173,181,196')) && o.pseudo, v]; });
await t('patterns, photos and refused images keep their colors', 'icons', async () => { const v = [await cs('#pat', 'backgroundImage'), await cs('#no', 'backgroundImage'), await cs('#phot', 'content'), await cs('#phot', 'filter')]; return [v[0].includes('svg+xml') && v[1].includes('refuse.svg') && v[2] === 'normal' && v[3] === 'none', v.map((s) => s.slice(0, 40)).join(' | ')]; });
await t("a logo's dark lettering is lightened, its colors stay", 'icons', async () => { const [x, y] = await ev(`(r=>[r.x,r.y])(mix.getBoundingClientRect())`); const word = [...await colorsIn(x + 60, y + 12, 20, 5)][0], red = [...await colorsIn(x + 10, y + 10, 10, 8)][0]; return [near(word, '216,222,233') && near(red, '234,67,53') && await ev(`mix.width+'x'+mix.height`) === '120x30', `${word} / ${red}`]; });
await t('page that forbids data: images keeps its icons', 'csp', async () => { await sleep(900); const v = await cs('#a', 'backgroundImage'); return [v.includes('icon.svg'), v]; });
await t('popover is readable, from its first frame', 'popover', async () => { const v = JSON.parse(await ev(`(async()=>{const e=document.getElementById('pop'),out=[];e.showPopover();for(let i=0;i<4;i++){await new Promise(requestAnimationFrame);await new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=r;c.port2.postMessage(0)});const s=getComputedStyle(e);out.push([s.color,s.backgroundColor])}return JSON.stringify(out)})()`)); const r = v.map(([f, b]) => +ctr(f, b).toFixed(1)); return [r.every((x) => x >= 4.5) && !v.join().includes('255, 251, 230'), `${r} ${v[0]}`]; });
await t('popover in a shadow root is readable', 'popover', async () => { const [f, b] = JSON.parse(await ev(`(async()=>{const e=document.getElementById('h').shadowRoot.getElementById('p');e.showPopover();await new Promise(r=>setTimeout(r,300));const s=getComputedStyle(e);return JSON.stringify([s.color,s.backgroundColor])})()`)); return [b !== 'rgb(255, 251, 230)' && ctr(f, b) >= 4.5, `${f} on ${b}`]; });
await t('light backdrops take the theme color, dark ones stay', 'popover', async () => { const v = []; for (const id of ['pop', 'dlg', 'dark']) { await ev(`(()=>{const e=document.getElementById('${id}');e.popover?e.showPopover():e.showModal()})()`); await sleep(300); v.push(await cs('#' + id, 'backgroundColor', '::backdrop')); await ev(`(()=>{const e=document.getElementById('${id}');e.popover?e.hidePopover():e.close()})()`); } return [v.join('|') === 'rgba(46, 52, 64, 0.9)|rgba(46, 52, 64, 0.9)|rgba(0, 0, 0, 0.5)', v.join(' | ')]; });
await t('bigger logo files are repainted, at the same size', 'biglogo', async () => { await sleep(400); const v = JSON.parse(await ev(`JSON.stringify([getComputedStyle(word).filter,getComputedStyle(mx).content.slice(0,40),getComputedStyle(thin).content.slice(0,30),[auto.width,auto.height],getComputedStyle(photo).filter+getComputedStyle(photo).content,getComputedStyle(edge).content.slice(0,30)])`)); return [v[0] === 'invert(1)' && v[1].includes('data:image/png') && v[2].includes('data:') && v[5].includes('data:') && v[3].join() === '380,100' && v[4] === 'nonenormal', JSON.stringify(v)]; });
await t('a repainted copy is never huge', 'noisy', async () => { await sleep(500); const n = await ev(`Math.max(...[big,small].map(e=>{const u=getComputedStyle(e).backgroundImage;return u.includes('data:image/png')&&u!==e.style.backgroundImage?u.length:0}))`); return [n > 0 && n <= 66000, `longest ${n} characters`]; });
await crossIcons(false);
await t('pasting and copying never draw an unthemed frame', 'pastecss', async () => {
  // Records what the page looks like when frames are due; the wait makes one due at once.
  await ev(`(()=>{window.bad=0;const look=()=>{if(getComputedStyle(document.body).backgroundColor!=='rgb(46, 52, 64)')bad++};for(const t of ['paste','copy'])document.addEventListener(t,()=>{const u=performance.now()+40;while(performance.now()<u);requestAnimationFrame(()=>{look();requestAnimationFrame(look)})})})()`);
  await ev(selectA); await cmd('copy'); await sleep(200); await ev(`getSelection().collapse(z.firstChild,3)`);
  for (let i = 0; i < 5; i++) { await cmd('paste'); await sleep(200); }
  const h = await html('#e'); return [await ev(`bad`) === 0 && !/style|owt/.test(h), `${await ev(`bad`)} unthemed frames`];
});
for (const file of ['nord', 'tokyo-night', 'catppuccin-latte']) {
  copyFileSync(`/usr/share/omarchy/themes/${file}/colors.toml`, join(ext, 'colors.toml'));
  await t(`dark page's icon stays readable (${file})`, 'darkbadge', async () => { await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(700); const f = (s) => cs(s, 'fill'); const p = ctr(await f('#play'), await f('#bg')), w = ctr(await f('#word'), await cs('body', 'backgroundColor')); return [await cs('body', 'backgroundColor') !== 'rgb(15, 15, 15)' && p >= 2.5 && w >= 2.5, `triangle ${p.toFixed(2)}:1 word ${w.toFixed(2)}:1`]; });
  await t(`line icon readable on its backing (${file})`, 'backing', async () => { const v = ctr(await cs('#st', 'stroke'), await cs('#bk', 'fill')); return [await cs('#bk', 'fill') !== 'rgb(255, 255, 255)' && v >= 2.5, v.toFixed(2)]; });
}
for (const [file, light] of [['vantablack', 0], ['white', 1], ['rose-pine', 1], ['catppuccin-latte', 1]]) {
  copyFileSync(`/usr/share/omarchy/themes/${file}/colors.toml`, join(ext, 'colors.toml'));
  await t(`nested cards and buttons readable (${file})`, 'nested3', async () => { await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(700); const g = (s, p) => cs(s, p); const c1 = await g('#c1', 'backgroundColor'), c2 = await g('#c2', 'backgroundColor'), b1 = await g('#c1', 'borderTopColor'); const btn = Math.min(ctr(await g('#red', 'backgroundColor'), await g('#red', 'color')), ctr(await g('#grn', 'backgroundColor'), await g('#grn', 'color'))); return [c1 !== 'rgb(246, 248, 250)' && c1 !== c2 && b1 !== c1 && btn >= 3, `c1 ${c1} c2 ${c2} border ${b1} worst button ${btn.toFixed(2)}:1`]; });
  if (light) await t(`icon cut-outs readable (${file})`, 'badge', async () => { const v = [ctr(await cs('#play', 'fill'), await cs('#bg', 'fill')), ctr(await cs('#glyph', 'fill'), await cs('#hole', 'fill'))]; return [Math.min(...v) >= 2.5, v.map((n) => n.toFixed(2)).join(' ')]; });
}

// Several icons in one file: each follows the place it's shown.
nord();
await go('text'); await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(900);
const painted = async (sel, dx, dy) => { const r = await ev(`(()=>{const r=document.querySelector('${sel}').getBoundingClientRect();return [r.x,r.y]})()`); return [...await colorsIn(r[0] + dx, r[1] + dy, 2, 2)][0]; };
await t('icons that share a file are repainted one by one', 'sheet', async () => {
  await sleep(600);
  const v = [await painted('#a', 8, 4), await painted('#e', 8, 4), await painted('#g', 8, 4), await painted('#d', 4, 2), await painted('#c', 8, 4), await painted('#two', 6, 4), await painted('#two', 14, 4)];
  const b = await painted('#b', 8, 4), bg = await painted('#dark', 1, 1), n = (c) => ctr(`rgb(${b})`, `rgb(${c})`);
  return [v.slice(0, 4).every((c) => near(c, '216,222,233')) && near(v[4], '220,40,40') && near(v[5], '0,102,153') && near(v[6], '153,0,0') && n(bg) >= 3, `${v.join(' ')} | on dark ${b} over ${bg}`];
});
await t('a shared icon file the page moves keeps showing', 'sheet', async () => { await sleep(600); await ev(`a.style.backgroundPosition='0 -40px'`); await sleep(300); const v = await painted('#a', 8, 4); return [near(v, '220,40,40'), v]; });
await t('hover rules added inside a layer or media block are found', 'bighover', async () => {
  await ev(`(()=>{const s=document.createElement('style');s.id='late';s.textContent='@media all{.zz{color:red}}';document.head.append(s)})()`); await sleep(1200);
  await move(...await mid('#over')); await move(1100, 850);
  await ev(`(()=>{late.sheet.cssRules[0].insertRule('#big:hover #over{background:#fffbe6}');document.head.append(document.createElement('style'))})()`); await sleep(1200);
  const a = await cs('#over', 'backgroundColor'); await move(...await mid('#t')); const b = await cs('#over', 'backgroundColor');
  return [a !== b && ctr(b, FG) >= 4.5, `${a} -> ${b}`];
});
await t('hovering a big container recolors what is inside', 'bighover', async () => {
  const all = async () => [await cs('#t', 'color'), await cs('#tb', 'color'), await cs('#n', 'backgroundColor'), await cs('#o', 'color')];
  const x = await all(); await move(...await mid('#over')); const y = await all(); await move(1100, 890); await ev(`document.body.style.paddingTop='1px'`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 3 }); await sleep(300); const z = await all();
  return [y[0] === RED && y[1] === RED && y[2] !== 'rgb(255, 251, 230)' && y[2] !== x[2] && y[3] === FG && x[3] !== FG && x.join() === z.join(), `${x.join(' ')} -> ${y.join(' ')} -> ${z.join(' ')}`];
});
await t("a component's !important in a cascade layer is themed", 'shlayer', async () => { const v = await ev(`['p','q'].map(i=>getComputedStyle(h.shadowRoot.getElementById(i)).backgroundColor+' '+h.shadowRoot.getElementById(i).hasAttribute('style')).join(' / ')`); return [!v.includes('255, 251, 230') && v.endsWith('false'), v]; });
await t('resetting a form resets its colors', 'reset', async () => { const [x, y] = await mid('#i'), a = await cs('#s', 'backgroundColor'); await click(x, y); await move(1100, 850); const b = await cs('#s', 'backgroundColor'); await ev('f.reset()'); await sleep(300); const c = await cs('#s', 'backgroundColor'); return [b === RED && a === c, `${a} -> ${b} -> ${c}`]; });

// From the audit of 0.4.2, and the marketplace's review of 0.4.1.
await t('a download that turns out too big is stopped', 'text', async () => {
  await worker(`chrome.storage.local.set({crossIcons:true})`); await go('endless'); await sleep(1500);
  await worker(`chrome.storage.local.set({crossIcons:false})`); return [endless > 0 && endless < 20, `${endless} of 100 MB sent`];
});
await t("a site's own editor buttons write no theme colors", 'toolbar', async () => {
  const v = [];
  for (const how of ['#ins', '#ptr', 'key']) {
    await go('toolbar');
    const [x, y] = await mid('#e p'); await click(x, y);
    await ev(`getSelection().setBaseAndExtent(document.querySelector('h2').firstChild,4,document.querySelector('p').firstChild,3)`); await sleep(200);
    if (how === 'key') for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68, modifiers: 2 });
    else { const [a, b] = await mid(how); await click(a, b); }
    await sleep(200); v.push(await ev(`document.getElementById('e').innerHTML`));
  }
  return [v.every((h) => h.includes('Minu1 May') && !/216, 222|255, 255, 255|46, 52/.test(h)), v.join(' | ')];
});
await t('designMode turned on late writes no theme colors', 'dmlate', async () => {
  await ev(`document.designMode='on'`); await sleep(600); await ev(`getSelection().collapse(document.getElementById('p').firstChild,0)`); await cmd('deleteBackward');
  const h = await ev(`document.querySelector('h2').innerHTML`); return [h === 'Head<span style="background-color: rgb(255, 255, 255); color: rgb(17, 17, 17);">para</span>', h]; // as without the extension
});
await t('icons animated through one file never show an old color', 'frames', async () => {
  await sleep(600); const v = [];
  for (let k = 1; k < 5; k++) { await ev(`i.style.backgroundPosition='-${k * 16}px 0'`); await sleep(100); v.push(await painted('#i', 6, 6)); }
  const red = await painted('#red', 6, 6);
  return [v.every((c) => near(c, '216,222,233')) && near(red, '191,97,106'), `${v.join(' ')}, red one ${red}`];
});
await t('thin dark icons in a file with a red one do not turn red', 'bigsheet', async () => { await sleep(1500); const v = await painted('i', 5, 5); return [near(v, '216,222,233'), v]; });
await t('resetting a form inside a component resets its colors', 'shreset', async () => {
  const s = `getComputedStyle(h.shadowRoot.getElementById('s')).backgroundColor`, a = await ev(s);
  const [x, y] = await ev(`(r=>[r.x+6,r.y+6])(h.shadowRoot.getElementById('i').getBoundingClientRect())`); await click(x, y);
  await move(1100, 850); const b = await ev(s); await ev(`h.shadowRoot.getElementById('f').reset()`); await sleep(300); const c = await ev(s); return [b === RED && a === c, `${a} -> ${b} -> ${c}`];
});
await t('hovering a big container inside a component stays readable', 'shbig', async () => {
  const [x, y] = await ev(`(r=>[r.x+20,r.y+8])(h.shadowRoot.getElementById('over').getBoundingClientRect())`); await move(x, y);
  const [f, b] = await ev(`(c=>[c.color,c.backgroundColor])(getComputedStyle(h.shadowRoot.getElementById('t')))`); return [b !== 'rgb(255, 251, 230)' && ctr(f, b) >= 3, `${f} on ${b}`];
});
await t('an !important rule added inside a layer is themed', 'laterule', async () => {
  await ev(`(()=>{s.sheet.cssRules[0].insertRule('.k{background:#fffbe6 !important}');document.head.append(document.createElement('style'))})()`); await sleep(1200); const v = await cs('#k', 'backgroundColor'); return [v !== 'rgb(255, 251, 230)', v];
});
await t('content added early in loading shows no old color', 'early', async () => { const v = await ev('window.seen'); return [!!v && v !== 'rgb(255, 251, 230)', v]; });
await t('a form field named parentElement does not hang the page', 'text', async () => {
  const v = await Promise.race([go('parentname').then(() => cs('#p', 'backgroundColor')), sleep(8000).then(() => 'hangs')]);
  if (v === 'hangs') { console.log('FAIL  the tab hangs, stopping'); process.exit(1); }
  return [v !== 'rgb(246, 248, 250)', v];
});

await t('nothing kept for a page grows without a limit', 'grows', async () => {
  await sleep(500);
  // Watches the extension's own lists, in the world its script runs in.
  const events = []; page.ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.method === 'Runtime.executionContextCreated') events.push(m.params.context); });
  await send('Runtime.enable'); await sleep(200); await send('Runtime.disable');
  const world = events.findLast((c) => c.name === 'Web Theme for Omarchy');
  const inWorld = async (expression) => (await send('Runtime.evaluate', { expression, contextId: world.id, returnByValue: true })).result.result?.value;
  await inWorld(`(()=>{const m=globalThis.__m={maps:new Set(),lists:new Set()};for(const C of [Map,WeakMap]){const set=C.prototype.set;C.prototype.set=function(k,v){if(C===Map)m.maps.add(this);if(Array.isArray(v)&&typeof v[0]==='function')m.lists.add(v);return set.call(this,k,v)}}const push=Array.prototype.push;Array.prototype.push=function(...a){if(a[0] instanceof WeakRef)m.lists.add(this);return push.apply(this,a)}})()`);
  await ev(`(async()=>{const wait=(ms)=>new Promise(r=>setTimeout(r,ms));for(let k=0;k<24;k++){
    [...g.children].forEach((b,i)=>b.style.setProperty('--a',(k*300+i)/50+'deg'));
    [...g.children].forEach((b,i)=>{b.style.color='rgb('+(k*8)+','+(i%256)+','+(i>>8)+')'});
    pp.setAttribute('fill',k%2?'#fff':'#fefefe');
    hid.innerHTML='<i class=h></i>'.repeat(150);await wait(110)}
    for(let k=0;k<260;k++){s.style.backgroundPosition='-'+(k%26)*10+'px -'+Math.floor(k/26)*30+'px';await wait(36)}})()`);
  await sleep(700);
  const [maps, lists, parts] = await inWorld(`[Math.max(...[...__m.maps].map((x)=>x.size)),Math.max(0,...[...__m.lists].map((x)=>x.length)),Math.max(0,...[...__m.maps].filter((x)=>/^\\d+,\\d+,\\d+,\\d+$/.test([...x.keys()][0])).map((x)=>x.size))]`);
  const pending = await inWorld(`Math.max(0,...[...__m.lists].filter((x)=>typeof x[0]==='function').map((x)=>x.length))`);
  return [maps <= 5000 && lists <= 2000 && parts > 50 && parts <= 200 && pending <= 2, `largest map ${maps}, list ${lists}, icon parts ${parts}, waiting SVG colors ${pending}`];
});
await t('a visible page and its frames follow a theme switch without being focused', 'inview', async () => {
  await sleep(500);
  const look = () => ev(`[document, fr.contentDocument].map((d) => getComputedStyle(d.body).backgroundColor).join(' | ')`);
  const before = await look();
  await ev(`window.__f = 0; window.addEventListener('focus', () => __f++)`);
  copyFileSync('/usr/share/omarchy/themes/catppuccin-latte/colors.toml', join(ext, 'colors.toml'));
  await sleep(3500);
  const after = await look(), focused = await ev('__f');
  nord();
  await sleep(3500);
  const back = await look(), a = after.split(' | '), b = before.split(' | ');
  return [focused === 0 && a[0] !== b[0] && a[1] !== b[1] && back === before, `${before} -> ${after} -> ${back}`];
});
await t('an icon seen through a small window on a huge picture is readable', 'window', async () => {
  const o = {}; for (const id of ['wg', 'wr', 'wm']) { const [x, y] = await mid('#' + id); o[id] = [...await colorsIn(x - 2, y - 2, 4, 4)][0]; }
  const bg = 'rgb(46, 52, 64)', c = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, ctr(`rgb(${v})`, bg)])), [r, g] = o.wr.split(',').map(Number);
  return [c.wg >= 4 && c.wm >= 4 && c.wr >= 2 && r > g + 40, JSON.stringify({ o, c })];
});
await t('dragging text with such an icon into an editor takes nothing of ours along', 'windowdrag', async () => {
  await ev(`getSelection().selectAllChildren(src)`);
  const [[x, y], [ex, ey]] = JSON.parse(await ev(`JSON.stringify([src, ed].map((e) => { const r = e.getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2]; }))`));
  const flipped = await cs('#ic', 'filter'), mouse = (type, x, y, buttons = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  await mouse('mousePressed', x, y); for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', x + (ex - x) * i / 12, y + (ey - y) * i / 12); await sleep(40); } await mouse('mouseReleased', ex, ey, 0); await sleep(500);
  const html = await ev('ed.innerHTML');
  return [flipped.startsWith('invert') && html.includes('some words') && !/filter|owt/.test(html), html.slice(0, 200)];
});
await t("a button in its bar's color stays invisible, a darker one does not", 'samegrey', async () => { const [a, b, c] = [await cs('#bar', 'backgroundColor'), await cs('#sb', 'backgroundColor'), await cs('#sh', 'backgroundColor')]; return [a === b && a !== c, [a, b, c].join(' / ')]; });
await t('colored code in an editor inside a web component is readable, and untouched', 'shadowed', async () => {
  await sleep(500);
  const r = JSON.parse(await ev(`JSON.stringify([...h.shadowRoot.querySelectorAll('span')].map((s) => { const b = s.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }))`));
  const o = []; for (const [x, y] of r) o.push([...await colorsIn(x - 2, y - 2, 4, 4)][0]);
  const html = await ev(`h.shadowRoot.querySelector('#e').innerHTML`);
  return [o.every((v) => ctr(`rgb(${v})`, 'rgb(46, 52, 64)') >= 3) && o[0] !== o[1] && !html.includes('owt'), o.join(' / ')];
});
for (const page of ['diff', 'difflight']) await t(`${page}: removed lines are reddish, added ones greenish, readable`, page, async () => {
  const over = (s, u) => { const [r, g, b, a = 1] = s.match(/[\d.]+/g).map(Number); return [r, g, b].map((v, i) => Math.round(v * a + u[i] * (1 - a))); };
  const bg = [46, 52, 64], v = {}; for (const id of ['del', 'deln', 'add', 'addn', 'thumb']) v[id] = over(await cs('#' + id, 'backgroundColor'), bg);
  const lean = (c, i) => (c[i] - bg[i]) - (c[2 - 2 * (i === 2)] - bg[2 - 2 * (i === 2)]), red = (c) => c[0] - bg[0] - (c[1] - bg[1]), text = [];
  for (const id of ['del', 'deln', 'add', 'addn']) text.push(ctr(await cs('#' + id, 'color'), `rgb(${v[id]})`));
  if (page === 'diff') { const w = over(await cs('#w', 'backgroundColor'), v.del); text.push(ctr(await cs('#w', 'color'), `rgb(${w})`), ctr(await cs('#k', 'color'), `rgb(${v.del})`)); if (red(w) <= red(v.del)) text.push(0); }
  return [red(v.del) > 8 && red(v.deln) > red(v.del) && lean(v.add, 1) > 5 && lean(v.addn, 1) > lean(v.add, 1) && red(v.add) < 0 && Math.abs(red(v.thumb)) < 12 && Math.min(...text) >= 3, `${JSON.stringify(v)} lowest contrast ${Math.min(...text).toFixed(1)}`];
});

// Community themes: older names for the colors, and a selection color meant for dark text.
await t('theme with the old color0-15 names', 'theme', async () => {
  writeFileSync(join(ext, 'colors.toml'), `accent = "#6e6a58"\nforeground = "#ebdbb2"\nbackground = "#0d0d0d"\nselection_background = "#ebdbb2"\ncolor0 = "#0d0d0d"\ncolor1 = "#d35f5f"\ncolor2 = "#a3850e"\ncolor3 = "#4d574e"\ncolor4 = "#6e6a58"\ncolor5 = "#bfa75d"\ncolor6 = "#7a6a2c"\ncolor7 = '#f6f1dd'\ncolor8 = "#303531"\n`);
  await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(900);
  const bg = await cs('body', 'backgroundColor'), card = await cs('#card', 'backgroundColor'), fg = await cs('body', 'color'), red = await cs('#a', 'color');
  nord(); await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(900);
  return [bg === 'rgb(13, 13, 13)' && ctr(card, fg) >= 7 && ctr(card, bg) > 1.03, `page ${bg}, card ${card}, text ${fg}, ${red}`];
});

await t('faint text stays fainter than normal text in every theme', 'text', async () => {
  writeFileSync(join(ext, 'colors.toml'), `accent = "#50a050"\nbackground = "#0f191c"\nforeground = "#8aa88a"\nlight_foreground = "#789078"\ndark_foreground = "#ffd700"\nlighter_background = "#1a282c"\n`);
  await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(900);
  const bg = await cs('body', 'backgroundColor'), [a, b] = [ctr(await cs('#strong', 'color'), bg), ctr(await cs('#dim', 'color'), bg)];
  nord(); await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(900);
  return [bg === 'rgb(15, 25, 28)' && b <= a, `normal ${a.toFixed(1)}:1, faint ${b.toFixed(1)}:1`];
});

// The toolbar popup, opened as a page. The tab it's about is made up, and noted when reloaded.
const popup = async (url, dark = true) => {
  const id = await worker('chrome.runtime.id');
  await send('Page.enable');
  const { result } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.protocol === 'chrome-extension:') { chrome.tabs.query = async () => [{ id: 7, url: ${JSON.stringify(url)} }]; chrome.tabs.reload = (t) => { window.reloaded = t; }; chrome.tabs.sendMessage = async () => ${dark}; }` });
  await send('Page.navigate', { url: `chrome-extension://${id}/popup.html` }); await sleep(800);
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: result.identifier });
};
const flip = async (sel) => { const [x, y] = await mid(sel); await click(x, y); await sleep(300); };
const saved = () => worker(`chrome.storage.local.get(['disabled', 'crossIcons']).then((s) => JSON.stringify([s.disabled || [], !!s.crossIcons]))`);
await t('popup: turns the theme off and on for the site', 'text', async () => {
  await worker(`chrome.storage.local.set({disabled:['other.example'],crossIcons:false})`);
  await popup('https://site.example:8443/a?b'); const look = () => ev(`[$('host').textContent, $('site').checked, window.reloaded, $('state').textContent].join()`);
  const a = await look(); await flip('#site'); const b = await look(), c = await saved(); await flip('#site'); const d = await saved();
  return [a === 'site.example:8443,true,,Themed' && b.startsWith('site.example:8443,false,7,') && c === '[["other.example","site.example:8443"],false]' && d === '[["other.example"],false]', [a, b, c, d].join(' | ')];
});
await t('popup: the icon setting, in the theme\'s colors', 'text', async () => {
  await popup('https://site.example/'); const a = await ev(`$('icons').checked`); await flip('#icons'); const b = await saved(); await popup('https://site.example/'); const c = await ev(`$('icons').checked`), bg = await cs('body', 'backgroundColor');
  await worker(`chrome.storage.local.set({disabled:[],crossIcons:false})`); return [!a && b === '[["other.example"],true]' && c && bg === 'rgb(46, 52, 64)', [a, b, c, bg].join(' | ')];
});
await t('popup: dark or light like the site where the theme is off', 'text', async () => {
  await worker(`chrome.storage.local.set({disabled:['off.example'],crossIcons:false})`); const v = [];
  for (const [u, dark] of [['https://off.example/', true], ['https://off.example/', false], ['https://on.example/', false]]) { await popup(u, dark); v.push(await cs('body', 'backgroundColor')); }
  await flip('#site'); v.push(await cs('body', 'backgroundColor')); await worker(`chrome.storage.local.set({disabled:[]})`);
  return [v.join() === 'rgb(31, 31, 31),rgb(255, 255, 255),rgb(46, 52, 64),rgb(255, 255, 255)', v.join(' ')];
});
for (const [name, p, dark] of [['light', 'text', false], ['dark', 'darkbadge', true]]) await t(`a ${name} page says so, theme on or off`, 'text', async () => {
  const ask = () => worker(`chrome.tabs.query({}).then((ts) => chrome.tabs.sendMessage(ts[0].id, {type:'owt-dark'}, {frameId:0})).catch(String)`);
  await go(p); const a = await ask(); await worker(`chrome.storage.local.set({disabled:['${new URL(base).host}']})`); await go(p); const b = await ask(); await worker(`chrome.storage.local.set({disabled:[]})`);
  return [a === dark && b === dark, `${a} ${b}`];
});
await t('popup: works while the page is busy', 'text', async () => {
  await popup('https://busy.example/', 'new Promise(() => {})'); const a = await cs('body', 'backgroundColor'); await flip('#site'); const b = await saved(); await worker(`chrome.storage.local.set({disabled:[]})`);
  return [a === 'rgb(46, 52, 64)' && b === '[["busy.example"],false]', `${a} ${b}`];
});
await t('popup: small text is readable in every theme', 'text', async () => {
  writeFileSync(join(ext, 'colors.toml'), `background = "#181818"\nforeground = "#e4e4ef"\nlight_foreground = "#303540"\naccent = "#ffdd33"\n`);
  await popup('https://site.example/'); const v = ctr(await cs('small', 'color'), await cs('body', 'backgroundColor'));
  nord(); return [v >= 4.5, `${v.toFixed(1)}:1`];
});
await t('toolbar icon loses its grey when the site is turned on elsewhere', 'text', async () => {
  const title = () => worker(`chrome.tabs.query({}).then((ts) => chrome.action.getTitle({ tabId: ts[0].id }))`), host = new URL(base).host;
  await worker(`chrome.storage.local.set({disabled:['${host}']})`); await go('text'); const a = await title();
  await worker(`chrome.storage.local.set({disabled:[]})`); await ev(`window.dispatchEvent(new Event('focus'))`); await sleep(600); const b = await title();
  return [/off for this site/.test(a) && b.trim() === 'Web Theme for Omarchy', `${a} -> ${b}`];
});
await t('and keeps following the theme after that', 'text', async () => {
  const host = new URL(base).host, look = () => ev(`window.dispatchEvent(new Event('focus'))`).then(() => sleep(600));
  await worker(`chrome.storage.local.set({disabled:['${host}']})`); await go('text');
  await worker(`chrome.storage.local.set({disabled:[]})`); await look();
  await worker(`(() => { globalThis.drawn = 0; const set = chrome.action.setIcon.bind(chrome.action); chrome.action.setIcon = (o) => { if (o.tabId) drawn++; return set(o); }; })()`);
  const file = join(ext, 'colors.toml'); writeFileSync(file, readFileSync(file, 'utf8').replace(/^accent.*$/m, 'accent = "#ff00ff"')); await look();
  const n = await worker('drawn'); nord(); await look();
  return [n > 0, `${n} times redrawn`];
});
await t('popup: shows its version, on the title\'s line', 'text', async () => {
  await popup('https://site.example/'); const want = 'v' + JSON.parse(readFileSync(join(ext, 'manifest.json'))).version;
  const [text, right, off] = JSON.parse(await ev(`(() => { const v = $('version').getBoundingClientRect(), h = document.querySelector('header').getBoundingClientRect(); return JSON.stringify([$('version').textContent, Math.abs(v.right - h.right), Math.abs((v.top + v.bottom) - (h.top + h.bottom)) / 2]); })()`));
  return [text === want && right < 1 && off < 3, `${text} ${right} ${off}`];
});
await t('popup: nothing to switch on browser pages', 'text', async () => { const v = []; for (const u of ['chrome://extensions/', 'file:///a.html', undefined]) { await popup(u); v.push(await ev(`$('site').disabled && !$('site').checked`)); } return [v.every((x) => x === true), v.join()]; });
await t('toolbar icon is drawn in the theme\'s colors', 'text', async () => { const v = await worker(`(()=>{const i=icon({accent:'#ff0000',background:'#00ff00'});return [16,32].map(s=>i[s].width+':'+[...i[s].data.slice((s*(s/8|0)+s/2)*4,(s*(s/8|0)+s/2)*4+3)]).join(' ')+' '+(shown.length>0)})()`); return [near(v, '16:255,0,0 32:255,0,0') && v.endsWith('true'), v]; });

// --- 0.5.0: whole-project audit ---
const text = (sel, ps) => cs(sel, 'color', ps);
await t('components defined late are themed', 'a5late', async () => { await sleep(3500); const v = await ev(`getComputedStyle(R.querySelector('p')).backgroundColor`); return [v !== 'rgb(255, 251, 230)', v]; });
await t('a gradient badge reads like a gradient box', 'a5badge', async () => { const v = [await text('#g', '::before'), await text('#e')]; return [v[0] === v[1], v.join(' / ')]; });
await t("a badge's border in the text color survives a partial pass", 'a5badge', async () => {
  const look = async () => `${await cs('#c', 'borderTopColor', '::before')} ${await cs('#d', 'borderTopColor')}`, a = await look();
  await ev(`c.setAttribute('data-z', 1); d.setAttribute('data-z', 1)`); await sleep(300);
  const b = await look(); return [a === b && a.slice(0, a.length / 2 | 0) === a.slice((a.length / 2 | 0) + 1), `${a} -> ${b}`];
});
await t("a message shown by the page's own copy button is themed", 'a5toast', async () => { const [x, y] = await mid('#b'); await move(x, y); await click(x, y); await move(1100, 850); await sleep(600); const v = await cs('#toast', 'backgroundColor'); return [v !== 'rgb(255, 251, 230)', v]; });
await t('a logo stays light when the page drops our mark', 'a5badge', async () => {
  await ev(`(async()=>{const i=document.body.appendChild(new Image());i.id='logo';i.src=${blackPng};await i.decode()})()`); await sleep(600);
  const a = await cs('#logo', 'filter'); await ev(`logo.removeAttribute('data-owt')`); await sleep(600);
  const b = await cs('#logo', 'filter'); return [a !== 'none' && a === b, `${a} -> ${b}`];
});
await t('removing what the mouse is over throws nothing', 'a5gone', async () => {
  const errors = [], hear = (e) => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); };
  page.ws.addEventListener('message', hear); await send('Runtime.enable');
  await move(...await mid('#big')); await ev(`big.remove()`); await move(...await mid('#after')); await move(1100, 850);
  await send('Runtime.disable'); page.ws.removeEventListener('message', hear);
  return [!errors.length, errors.join() || 'no errors'];
});
await t('hovering a big section shows its hover colors, and they end', 'a5bighover', async () => {
  const look = async () => [await cs('#big', 'backgroundColor'), await text('#t'), await text('#big'), await text('#n')], a = await look();
  await move(...await mid('#big')); const b = await look(); await move(...await mid('#away')); const c = await look();
  return [a[0] !== b[0] && a[1] !== b[1] && a.join() === c.join(), [a, b, c].map((x) => x.join(' ').replaceAll('rgb', '').replaceAll(', ', ',')).join(' -> ')];
});
await t('hover rules in a replaced shadow stylesheet count', 'a5swapped', async () => {
  const at = async () => { await move(...await centerOf(`window.r.getElementById('big')`)); return ev(`getComputedStyle(r.querySelector('.t')).color`); };
  const a = await at(); await move(1100, 850); await ev(`put('#big{color:#111} #big:hover .t{color:#cf222e}')`); await sleep(1500);
  const b = await at(); return [a !== b, `${a} -> ${b}`];
});
await t('nested rules in a layer leave other elements alone', 'a5nestlayer', async () => { await move(...await mid('#plain')); const v = await ev(`plain.getAttribute('style')`); return [v === 'color:#555', v]; });

await t('CSS that arrives late shows its own colors only for a moment', 'latewhite', async () => {
  const [white, ends] = await ev(`(async () => {
    const seen = [], bg = () => getComputedStyle(document.querySelector('.lc')).backgroundColor;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'data:text/css,body,.lc{background:white;color:black}'; document.head.append(l);
    const t0 = performance.now(); let white = 0, last = t0;
    while (performance.now() - t0 < 1500) { await new Promise(requestAnimationFrame); const now = performance.now(); if (bg() === 'rgb(255, 255, 255)') white += now - last; last = now; }
    return [Math.round(white), bg()];
  })()`);
  return [white < 400 && ends !== 'rgb(255, 255, 255)', `${white} ms, then ${ends}`];
});
await t('a temporary id on a big container redoes nothing', 'sizzle', async () => {
  await sleep(1500);
  const [n, themed] = await ev(`(async () => {
    let n = 0; const o = new MutationObserver((r) => { n += r.length; }); o.observe(big, { subtree: true, attributes: true, attributeFilter: ['data-owt'] });
    for (let i = 0; i < 3; i++) { big.id = 'sizzle1'; document.getElementById('sizzle1').id = 'big'; }
    await new Promise((r) => setTimeout(r, 400)); return [n, big.querySelectorAll('[data-owt]').length];
  })()`);
  return [n === 0 && themed > 300, `${n} changes, ${themed} themed`];
});
await t('a page is not themed over and over while it loads', 'countload', async () => {
  await sleep(1500);
  const times = await ev('N') / 1500, bg = await cs('.k', 'backgroundColor');
  return [times >= 1 && times < 3.5 && bg !== 'rgb(246, 248, 250)', `each paragraph ${times.toFixed(1)} times, ${bg}`];
});
await t('a color that hangs on a label set while loading is right in the end', 'loadlabel', async () => {
  await sleep(1500);
  const [at, was, now] = [await ev('at'), await ev('was'), await cs('.k', 'backgroundColor')];
  await ev(`dispatchEvent(new Event('afterprint'))`); const right = await cs('.k', 'backgroundColor');
  return [at !== 'complete' && now === right && now !== was, `set while ${at}: ${was} -> ${now}, should be ${right}`];
});
await t('many small containers labelled at once while loading are redone once', 'manylabels', async () => {
  await sleep(1500);
  const [at, was, soon, now] = [await ev('at'), await ev('was'), await ev('soon'), await cs('.w p', 'backgroundColor')];
  await ev(`dispatchEvent(new Event('afterprint'))`); const right = await cs('.w p', 'backgroundColor');
  return [at !== 'complete' && soon < 1000 && now === right && now !== was, `set while ${at}: ${soon} changes, ${was} -> ${now}, should be ${right}`];
});
await t('a label set while loading that shows a background of the site is redone at once', 'rawlabels', async () => {
  await sleep(500);
  const [at, raw] = [await ev('at'), await ev('soon')];
  return [at !== 'complete' && raw === 0, `set while ${at}, ${raw} left after 250 ms`];
});
await t('a stylesheet that changes nothing on screen does not redo a page that has grown', 'grown', async () => {
  await sleep(1500);
  const [soon, bg] = [await ev('soon'), await cs('p', 'backgroundColor')];
  return [soon >= 1 && soon < 1.5 && bg !== 'rgb(246, 248, 250)', `each paragraph ${soon.toFixed(1)} times, ${bg}`];
});
await t('a stylesheet that shows a small background of the site redoes it at once', 'grownraw', async () => {
  await sleep(1500);
  const raw = await ev('raw');
  return [raw !== 'rgb(255, 251, 230)' && raw !== 'rgba(0, 0, 0, 0)', raw];
});
await t('a big section replaced by its copy, and focused, keeps the page themed', 'a5clone', async () => {
  const look = async () => `${await cs('body', 'backgroundColor')} ${await ev(`document.querySelectorAll('[data-owt]').length > 100`)}`, a = await look();
  await send('Page.bringToFront'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await ev(`(() => { const c = big.cloneNode(true); big.replaceWith(c); c.querySelector('input').focus(); })()`); await sleep(400);
  await ev(`document.documentElement.className = 'k'`); await sleep(1100); await ev(`document.documentElement.className = ''`); await sleep(1100); const b = await look();
  await send('Emulation.setFocusEmulationEnabled', { enabled: false });
  return [a === b && a.endsWith('true'), `${a} -> ${b}`];
});
await t('hovering a big section without a text color of its own', 'a5clear', async () => {
  const look = () => cs('#big', 'backgroundColor'), a = await look(); await move(...await mid('#big')); const b = await look(); await move(1100, 850); const c = await look();
  return [a === b && a === c, `${a} -> ${b} -> ${c}`];
});
await t('a theme file without a background is not asked for over and over', 'text', async () => {
  writeFileSync(join(ext, 'colors.toml'), 'accent = "#88c0d0"\n'); await sleep(400);
  const n = await worker(`new Promise((ok) => { let n = 0; const f = (m) => { if (m?.type === 'owt-init') n++; }; chrome.runtime.onMessage.addListener(f); setTimeout(() => { chrome.runtime.onMessage.removeListener(f); ok(n); }, 1500); })`);
  nord(); return [n === 0 && await cs('body', 'backgroundColor') === 'rgb(46, 52, 64)', `${n} times`];
});
await t('a page follows a theme switch that another one noticed first', 'text', async () => {
  const toml = readFileSync('/usr/share/omarchy/themes/catppuccin-latte/colors.toml', 'utf8');
  await ev(`(() => { window.seen = new Set(); const f = () => { seen.add(getComputedStyle(document.body).backgroundColor); requestAnimationFrame(f); }; f(); })()`);
  await sleep(300); const before = await ev('[...seen].join()');
  // The file still has Nord, so the page's own check soon puts that back.
  await worker(`chrome.storage.local.set({ toml: ${JSON.stringify(toml)} })`); await sleep(1200);
  const all = await ev('[...seen].join(" / ")'), now = await cs('body', 'backgroundColor');
  return [before === 'rgb(46, 52, 64)' && all.includes('rgb(239, 241, 245)') && now === before, `${all}, then ${now}`];
});
await t('a theme switch on a long page starts with what is on screen', 'longpage', async () => {
  await ev(`(() => { window.log = []; const at = (s) => getComputedStyle(document.querySelector(s)).backgroundColor, f = () => { const v = at('#top') + ' ' + at('#end'); if (log.at(-1) !== v) log.push(v); requestAnimationFrame(f); }; f(); })()`);
  await sleep(300); copyFileSync('/usr/share/omarchy/themes/catppuccin-latte/colors.toml', join(ext, 'colors.toml')); await sleep(2000);
  const log = await ev('log'), look = `[...document.querySelectorAll('body,body *')].map((e) => { const s = getComputedStyle(e); return s.color + s.backgroundColor; }).join()`, a = await ev(look);
  await ev(`dispatchEvent(new Event('afterprint'))`); const same = a === await ev(look); nord(); await sleep(1200);
  const [t0, e0] = log[0].split(/ (?=rgb)/), [t1, e1] = log[1]?.split(/ (?=rgb)/) || [], [t2, e2] = log.at(-1).split(/ (?=rgb)/);
  return [log.length === 3 && t1 !== t0 && e1 === e0 && e2 !== e0 && t2 === t1 && same, `${log.join(' | ')}, as after a full pass: ${same}`];
});
await t('printing right after a theme switch still uses the colors of the site', 'longpage', async () => {
  await ev(`(() => { const was = getComputedStyle(document.querySelector('#top')).backgroundColor; window.atPrint = ''; const f = () => { if (getComputedStyle(document.querySelector('#top')).backgroundColor === was) return setTimeout(f, 1); dispatchEvent(new Event('beforeprint')); setTimeout(() => { atPrint = getComputedStyle(document.querySelector('#top')).backgroundColor + ' ' + getComputedStyle(document.querySelector('#end')).backgroundColor; dispatchEvent(new Event('afterprint')); }, 500); }; f(); })()`);
  copyFileSync('/usr/share/omarchy/themes/catppuccin-latte/colors.toml', join(ext, 'colors.toml')); await sleep(1800);
  const p = await ev('atPrint'), now = await cs('#end', 'backgroundColor'); nord(); await sleep(1200);
  return [p === 'rgb(238, 238, 255) rgb(238, 238, 255)' && now === 'rgb(220, 224, 232)', `${p}, afterwards ${now}`];
});
await t('a long page is never drawn with its own background when its CSS arrives', 'heldpage', async () => {
  const seen = [];
  for (let i = 0; i < 4; i++) { if (i) await send('Page.reload'); await sleep(3300); seen.push(JSON.parse(await ev('JSON.stringify([RAW, DRAWN, END, WRITES])'))); }
  return [seen.every(([raw, drawn, end, writes]) => raw === 0 && drawn > 5 && end === 'rgb(59, 66, 82)' && writes < 20), `raw of drawn, below the screen, changes: ${seen.map((x) => x.join('/')).join(', ')}`];
});
await t('a form field named like a DOM method does not stop a theme switch', 'clobber', async () => {
  const was = await cs('#end', 'backgroundColor');
  copyFileSync('/usr/share/omarchy/themes/catppuccin-latte/colors.toml', join(ext, 'colors.toml')); await sleep(1800);
  const now = await cs('#end', 'backgroundColor'); nord(); await sleep(1800); const back = await cs('#end', 'backgroundColor');
  return [now === 'rgb(220, 224, 232)' && back === was, `${was} -> ${now} -> ${back}`];
});
await t('nothing is themed while the page is being printed', 'clobber', async () => {
  const v = await ev(`(async () => { dispatchEvent(new Event('beforeprint')); document.head.append(Object.assign(document.createElement('style'), { textContent: '#end{background:#fffbe6}' })); document.body.className = 'x'; document.body.prepend(Object.assign(document.createElement('p'), { textContent: 'new' })); await new Promise((r) => setTimeout(r, 1500)); const c = getComputedStyle(document.querySelector('#end')).backgroundColor + ' ' + document.querySelectorAll('[data-owt]').length; dispatchEvent(new Event('afterprint')); return c; })()`);
  const after = await cs('#end', 'backgroundColor');
  return [v === 'rgb(255, 251, 230) 0' && after !== 'rgb(255, 251, 230)', `${v}, afterwards ${after}`];
});
await t('pointing at a row does not recolor what the site leaves alone in it', 'chat', async () => {
  const look = async () => [await cs('#re', 'backgroundColor'), await cs('#row', 'color'), await cs('#p', 'fill'), await cs('#ic', 'color')].join(' '), bg = () => cs('#row', 'backgroundColor');
  const a = await look(), a0 = await bg(); await move(...await mid('#row')); const b = await look(), b0 = await bg(); await move(...await mid('#away')); const c = await look();
  return [a === b && a === c && a0 !== b0 && await bg() === a0, `${a} -> ${b} -> ${c}, the row ${a0} -> ${b0}`];
});
await t('the filled part of a bar stands out, and so does a small marker', 'chat', async () => {
  const a = (v) => +(v.match(/rgba\(216, 222, 233, ([\d.]+)\)/)?.[1] || 0), [track, fill, pill] = [await cs('#track', 'backgroundColor'), await cs('#fill', 'backgroundColor'), await cs('#pill', 'backgroundColor')];
  const not = [await cs('#hr', 'backgroundColor'), await cs('#pad', 'backgroundColor'), await cs('#trk', 'backgroundColor')];
  return [a(fill) > a(track) && a(track) > 0 && pill === 'rgb(216, 222, 233)' && !not.includes(pill), `track ${track}, filled ${fill}, marker ${pill}, line, box and slider ${not}`];
});
await t('a marker stays visible on a row that gets selected', 'picked', async () => {
  const was = await cs('#dot', 'backgroundColor'); await move(...await mid('#dot')); await ev(`row.classList.add('on')`); await sleep(500); await move(...await mid('#away')); await sleep(300);
  const [dot, row] = [await cs('#dot', 'backgroundColor'), await cs('#row', 'backgroundColor')];
  return [ctr(dot, row) >= 3, `${was} -> ${dot} on ${row}`];
});
await t('colors people picked (Discord roles) keep their hue', 'roles', async () => {
  const hue = (s) => { const [r, g, b] = s.match(/[\d.]+/g).map(Number), M = Math.max(r, g, b), d = M - Math.min(r, g, b); return d ? ((M === r ? (g - b) / d : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360 : -1; };
  const bg = await cs('body', 'backgroundColor'), want = { dev: 145, in: 145, old: 145, mod: 204, con: 6, don: 28 }, got = {}, bad = [];
  for (const [id, h] of Object.entries(want)) { const v = got[id] = await cs('#' + id, 'color'); if (Math.abs((hue(v) - h + 540) % 360 - 180) > 12 || ctr(v, bg) < 3) bad.push(id + ' ' + v); }
  if (got.dev === 'rgb(46, 204, 113)') bad.push('not toned');
  if (got.dev === got.old) bad.push('two greens became one');
  const [x, y] = await mid('#dev'); await move(x, y); await sleep(200);
  if (await cs('#dev', 'color') !== got.dev) bad.push('flips on hover');
  const [css, code] = [await cs('#css', 'color'), await cs('#code', 'color')];
  if (code !== RED || css !== 'rgb(136, 192, 208)') bad.push(`site colors: ${css} ${code}`);
  return [!bad.length, bad.join(', ') || JSON.stringify(got)];
});
await t('labels, tags and charts keep their hues', 'labels', async () => {
  const num = (s) => s.match(/[\d.]+/g).map(Number), hue = (s) => { const [r, g, b] = num(s), M = Math.max(r, g, b), d = M - Math.min(r, g, b); return d ? ((M === r ? (g - b) / d : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360 : -1; };
  const bad = [], near = (what, v, h) => { if (Math.abs((hue(v) - h + 540) % 360 - 180) > 14) bad.push(`${what} ${v}`); };
  const bg = (id) => cs('#' + id, 'backgroundColor');
  for (const [id, h] of [['g1', 169], ['g2', 181], ['s1', 90], ['s2', 160], ['s3', 147]]) near(id, await bg(id), h);
  const [warm, cool] = [num(await bg('p1')), num(await bg('p2'))]; if (warm[0] <= warm[2] || cool[0] >= cool[2] - 20) bad.push(`pale cells ${warm} / ${cool}`);
  for (const [id, h] of [['g1', 169], ['g2', 181]]) near(id + ' text', await cs('#' + id, 'color'), h);
  if (num(await bg('g1'))[3] !== 0.18) bad.push('label no longer see-through ' + await bg('g1'));
  for (const id of ['s1', 's2', 's3', 'p1', 'p2']) { const c = ctr(await cs('#' + id, 'color'), await bg(id)); if (c < 3) bad.push(`${id} text ${c.toFixed(1)}:1`); }
  near('swatch', await bg('sw'), 145); near('chart', await cs('#c1', 'fill'), 145); near('chart 2', await cs('#c2', 'fill'), 168);
  const stops = (await cs('#two', 'backgroundImage')).match(/rgba?\([^)]*\)/g); near('stop 1', stops[0], 145); near('stop 2', stops[1], 28);
  const palette = ['191, 97, 106', '213, 150, 122', '235, 203, 139', '163, 190, 140', '136, 192, 208', '129, 161, 193', '180, 142, 173'];
  for (const [id, v] of [['btn', await bg('btn')], ['go', await bg('go')], ['va', await bg('va')], ['ico', await cs('#ico', 'fill')]]) if (!palette.some((p) => v.includes(p))) bad.push(`${id} should follow the theme: ${v}`);
  if (hue(await bg('grey')) !== hue('rgb(59, 66, 82)')) bad.push('panel ' + await bg('grey'));
  return [!bad.length, bad.join(', ') || 'ok'];
});
await t('photos blended into a white tile stay visible, text over a banner readable', 'shop', async () => {
  await sleep(300);
  const bad = [], is = async (id, p, want, not) => { const v = await cs('#' + id, p); if ((v === want) === !!not) bad.push(`${id} ${p} ${v}`); };
  await is('prod', 'mixBlendMode', 'normal'); await is('wrap', 'mixBlendMode', 'normal'); await is('lay', 'backgroundColor', 'rgb(247, 247, 247)'); await is('lay', 'mixBlendMode', 'multiply'); await is('tile', 'backgroundColor', 'rgb(255, 255, 255)', true);
  await is('head', 'color', 'rgb(17, 17, 17)'); await is('scrim', 'backgroundColor', 'rgba(255, 255, 255, 0.3)'); await is('ic', 'fill', 'rgb(17, 17, 17)');
  if (ctr(await cs('#btn', 'color'), await cs('#btn', 'backgroundColor')) < 3) bad.push('button text');
  await is('btn', 'backgroundColor', 'rgb(255, 255, 255)', true);
  await is('plain', 'color', FG); await is('cap', 'color', FG);
  const [x, y] = await mid('#head'); await move(x, y); await sleep(200); await is('head', 'color', 'rgb(17, 17, 17)');
  return [!bad.length, bad.join(', ') || 'ok'];
});
await t('scrollbars a site draws itself keep their width', 'bars', async () => {
  await sleep(600); const v = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.s')].map((e) => [e.offsetWidth - e.clientWidth, getComputedStyle(e).scrollbarColor]).concat([getComputedStyle(a, '::-webkit-scrollbar-thumb').backgroundColor, getComputedStyle(d, '::-webkit-scrollbar-thumb').backgroundColor]))`));
  await ev(`dispatchEvent(new Event('beforeprint'))`); const off = await ev(`getComputedStyle(a, '::-webkit-scrollbar-thumb').backgroundColor`); await ev(`dispatchEvent(new Event('afterprint'))`);
  return [v[0][0] === 8 && v[0][1] === 'auto' && v[1][0] === 15 && v[1][1].startsWith('rgb(76, 86, 106)') && v[2][1].startsWith('rgb(255, 0, 0)') && v[3][0] === 8 && v[4] === 'rgb(76, 86, 106)' && v[5] === 'rgba(0, 0, 0, 0)' && off.startsWith('rgb(85, 85, 85)'), `${JSON.stringify(v)}, while printing ${off}`];
});
await t('a page with a scrollbar of its own keeps it, and plain ones inside are themed', 'barpage', async () => {
  await sleep(600); const v = JSON.parse(await ev(`JSON.stringify([innerWidth - document.documentElement.clientWidth, getComputedStyle(document.body, '::-webkit-scrollbar-thumb').backgroundColor, b.offsetWidth - b.clientWidth, getComputedStyle(b).scrollbarColor])`));
  return [v[0] === 8 && v[1] === 'rgb(76, 86, 106)' && v[2] === 15 && v[3] === 'rgb(76, 86, 106) rgb(46, 52, 64)', JSON.stringify(v)];
});
await t('a page that hides its scrollbar keeps it hidden', 'nobar', async () => {
  await sleep(600); const v = await ev(`innerWidth - document.documentElement.clientWidth`); return [v === 0, `${v} px`];
});
await t('a chip does not keep its old color on a row that gets selected', 'chiprow', async () => {
  const look = () => cs('#chip', 'backgroundColor'), a = await look(); await move(...await mid('#chip')); await ev(`row.classList.add('on')`); await sleep(500); await move(...await mid('#away')); await sleep(300); const b = await look();
  await ev(`row.replaceWith(row.cloneNode(true))`); await sleep(700); const fresh = await look();
  return [a !== b && b === fresh, `${a} -> ${b}, a new one ${fresh}`];
});
await t('a shape drawn on another stays readable when that one changes', 'plaque', async () => {
  const a = await cs('#w', 'fill'); await move(...await mid('#row')); const [w, g] = [await cs('#w', 'fill'), await cs('#g', 'fill')];
  return [ctr(w, g) >= 3, `${a} -> ${w} on ${g}`];
});
await t('a faint change on hover stays faint, and leaves the chips on it', 'mention', async () => {
  const a = (v) => +(v.match(/, ([\d.]+)\)$/)?.[1] ?? 1), look = async () => [await cs('#row', 'backgroundColor'), await cs('#chip', 'backgroundColor')];
  const [r0, c0] = await look(); await move(...await mid('#row')); const [r1, c1] = await look();
  return [r0 !== r1 && a(r1) - a(r0) < 0.12 && a(c1) > 0.05, `row ${r0} -> ${r1}, chip ${c0} -> ${c1}`];
});
await t('an emoji drawn as a background keeps its color', 'heart', async () => {
  await sleep(800); const [icon, emoji] = [await cs('#icon', 'backgroundImage'), await cs('#emoji', 'backgroundImage')];
  return [icon.includes('png') && emoji.includes('svg'), `icon ${icon.slice(0, 34)}, emoji ${emoji.slice(0, 34)}`];
});
await t('a theme with only the basic colors has no glaring mid tones', 'bars', async () => {
  writeFileSync(join(ext, 'colors.toml'), 'background = "#1a1b26"\nforeground = "#a9b1d6"\naccent = "#7aa2f7"\nred = "#f7768e"\n'); await sleep(2000);
  const c = (await cs('#b', 'scrollbarColor')).match(/rgb\([^)]*\)/g) || []; nord(); await sleep(1500);
  return [c.length === 2 && ctr(c[0], c[1]) > 1.3 && ctr(c[0], c[1]) < 4, `muted ${c[0]} on ${c[1]}`];
});
await t('emoji that are pictures keep their colors', 'flag', async () => {
  await sleep(800); const [logo, flag, tm] = [await cs('#logo', 'content'), await cs('#flag', 'content'), await cs('#tm', 'content')];
  return [/url\(/.test(logo) && /url\(/.test(tm) && flag === 'normal', `logo ${logo.slice(0, 20)}, flag ${flag}`];
});
await t('a theme that starts after the page has loaded is not still loading', 'sizzle', async () => {
  await worker(`chrome.storage.local.set({ disabled: ['${new URL(base).host}'] })`); await send('Page.reload'); await sleep(1200);
  const off = await cs('body', 'backgroundColor');
  await worker(`chrome.storage.local.set({ disabled: [] })`); await ev(`dispatchEvent(new Event('focus'))`); await sleep(1200);
  const on = await cs('body', 'backgroundColor');
  await ev(`document.head.append(Object.assign(document.createElement('style'), { textContent: '#big[data-mode=dark] p { background: #ffd }' })); 0`); await sleep(1200);
  await ev(`big.dataset.mode = 'dark'; 0`); await sleep(150); const soon = await cs('#big p', 'backgroundColor'); await sleep(1500); const later = await cs('#big p', 'backgroundColor');
  await ev(`dispatchEvent(new Event('afterprint'))`); const right = await cs('#big p', 'backgroundColor');
  const redone = await ev(`new Promise((ok) => { let n = 0; const o = new MutationObserver((r) => { n += r.length; }); o.observe(document.body, { attributes: true, attributeFilter: ['data-owt'] }); big.dataset.mode = 'x'; setTimeout(() => { o.disconnect(); ok(n); }, 1200); })`);
  return [off === 'rgb(255, 255, 255)' && on === 'rgb(46, 52, 64)' && soon === right && later === right && redone === 0, `${off} -> ${on}; ${soon}, later ${later}, should be ${right}; page itself redone ${redone} times`];
});
await t('a caption that comes later under a photo gets the theme, text on the photo stays', 'carousel', async () => {
  await sleep(1500); const alone = await cs('#car', 'color');
  await ev(`car.append(Object.assign(document.createElement('p'), { id: 'cap', textContent: 'caption' })); 0`); await sleep(500);
  const cap = await cs('#cap', 'color'), over = await cs('#over', 'color');
  return [alone === 'rgb(18, 18, 18)' && cap === 'rgb(216, 222, 233)' && over === 'rgb(255, 255, 255)', `box ${alone}, caption ${cap}, on the photo ${over}`];
});
await t('a long page is not themed twice, unless its colors changed', 'huge', async () => {
  await sleep(3500);
  const redone = await ev('redone'), all = await ev(`document.getElementsByTagName('*').length`);
  const look = () => ev(`['li','a','b','c','i','ul'].map((x) => { const s = getComputedStyle(document.getElementById(x)); return s.color + s.backgroundColor; }).join(' ') + getComputedStyle(big.querySelector('.in')).backgroundColor`);
  const plain = await look();
  await send('Page.navigate', { url: 'about:blank' }); await sleep(300); await send('Page.navigate', { url: base + 'huge#1' }); await sleep(6500);
  const got = await look(); await ev(`dispatchEvent(new Event('beforeprint')); dispatchEvent(new Event('afterprint'))`); await sleep(500); const right = await look();
  return [all > 10000 && redone < 1000 && got === right && got !== plain, `${redone} of ${all} redone; changed colors ${got === right ? 'right' : `${got} should be ${right}`}`];
});
await t('a long page whose own background only fills the screen later is not themed twice', 'streamed', async () => {
  await sleep(3500);
  const late = await ev('N'), all = await ev(`document.getElementsByTagName('*').length`), main = await cs('#main', 'backgroundColor');
  await ev(`dispatchEvent(new Event('beforeprint')); dispatchEvent(new Event('afterprint'))`); await sleep(500);
  const right = await cs('#main', 'backgroundColor');
  return [all > 10000 && late < 1000 && main === right && main !== 'rgb(255, 255, 255)', `${late} changes after load on ${all} elements; ${main}, should be ${right}`];
});
await t('the keyboard shortcut turns the theme off and on for the site', 'text', async () => {
  const press = async () => { await worker(`(async () => { const [tab] = (await chrome.tabs.query({})).filter((t) => t.url?.startsWith('${base}')); chrome.commands.onCommand.dispatch('toggle-site', tab); })()`); await sleep(1500); return cs('body', 'backgroundColor'); };
  const was = await cs('body', 'backgroundColor'), a = await press(), list = await worker(`chrome.storage.local.get('disabled').then((s) => s.disabled.join())`), b = await press();
  return [was === b && a !== was && list === new URL(base).host, `${was} -> ${a} (off for ${list}) -> ${b}`];
});
await t('a hidden tab lets go of what the page throws away', 'text', async () => {
  const nodes = async () => { await send('HeapProfiler.collectGarbage'); return (await send('Memory.getDOMCounters')).result.nodes; }, a = await nodes();
  const front = (await send('Target.createTarget', { url: 'about:blank' })).result.targetId; await sleep(500);
  const hidden = await ev(`document.visibilityState`);
  await ev(`(async () => { const d = document.body.appendChild(document.createElement('div')); for (let i = 0; i < 8; i++) { d.innerHTML = '<app-table>' + '<b>x</b>'.repeat(3000) + '</app-table>'; await new Promise((r) => setTimeout(r, 1100)); } d.remove(); })()`); await sleep(2500);
  const b = await nodes(); await send('Target.closeTarget', { targetId: front }); await send('Page.bringToFront');
  return [hidden === 'hidden' && b - a < 16000, `${hidden}, ${a} -> ${b} nodes`];
});

// Last, because it cuts the open tab off from the extension, as an update or turning it off does.
await t('an open tab stays themed after the extension is reloaded', 'latecss', async () => {
  const was = await cs('body', 'backgroundColor');
  // As its button on the extensions page does.
  const list = (await send('Target.createTarget', { url: 'chrome://extensions' })).result.targetId; await sleep(800);
  const x = connect(`ws://127.0.0.1:${port}/devtools/page/${list}`);
  const did = await x.ev(`(async () => { const e = (await chrome.developerPrivate.getExtensionsInfo({})).find((e) => /Web Theme/.test(e.name)); await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }); await chrome.developerPrivate.reload(e.id, { failQuietly: true }); return 'reloaded'; })()`);
  await sleep(1500); x.ws.close(); await send('Target.closeTarget', { targetId: list });
  // Another page wakes the worker, which then looks for pages it missed.
  const other = (await send('Target.createTarget', { url: base + 'text' })).result.targetId; await sleep(1500);
  await send('Target.closeTarget', { targetId: other }); await send('Page.bringToFront');
  await ev(`document.head.append(Object.assign(document.createElement('style'),{textContent:'.card{background:#fffbe6}'}));document.body.append(Object.assign(document.createElement('div'),{id:'nw',className:'card',textContent:'new'}))`);
  await sleep(1200);
  const v = [await cs('#lc', 'backgroundColor'), await cs('#nw', 'backgroundColor')];
  const writes = await ev(`new Promise((ok) => { let n = 0; const o = new MutationObserver((r) => { n += r.length; }); o.observe(document, { subtree: true, attributes: true }); setTimeout(() => { o.disconnect(); ok(n); }, 2000); })`);
  return [did === 'reloaded' && was !== 'rgb(255, 255, 255)' && v.every((c) => c !== 'rgb(255, 251, 230)' && c !== 'rgba(0, 0, 0, 0)') && writes < 20, `page ${was}, ${v.join(' / ')}, ${did}, ${writes} changes on an idle page`];
});

page.ws.close(); server.close();
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
