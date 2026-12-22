// Omarchy Web Theme: content script.
//
// For every element it reads the computed colors, works out each color's role
// (page background, raised surface, body text, dim text, accent, border) and
// swaps it for the matching color of the Omarchy palette, applied as inline
// !important styles. Reads and writes happen in separate passes so the page
// is only restyled once per batch.

(() => {
  if (window.__omarchyWebTheme) return;
  window.__omarchyWebTheme = true;

  // ---------- color math ----------

  const parseCache = new Map();
  let canvasCtx = null;

  function parse(str) {
    if (!str || str === 'transparent' || str === 'none' || str.startsWith('url(')) return null;
    let c = parseCache.get(str);
    if (c !== undefined) return c;
    const m = str.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/);
    if (m) {
      let a = m[4] === undefined ? 1 : parseFloat(m[4]);
      if (m[5]) a /= 100;
      c = { r: +m[1], g: +m[2], b: +m[3], a };
    } else {
      // oklch(), lab(), color(...) and friends: let the canvas convert them.
      // Start transparent so anything the canvas can't parse comes out as "no color".
      canvasCtx ||= Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
        .getContext('2d', { willReadFrequently: true });
      canvasCtx.clearRect(0, 0, 1, 1);
      canvasCtx.fillStyle = 'rgba(0, 0, 0, 0)';
      canvasCtx.fillStyle = str;
      canvasCtx.fillRect(0, 0, 1, 1);
      const d = canvasCtx.getImageData(0, 0, 1, 1).data;
      c = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    }
    if (c.a === 0) c = null;
    parseCache.set(str, c);
    return c;
  }

  const hex = (h) => {
    const n = parseInt(h.replace('#', ''), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  };
  const css = (c, a = c.a) =>
    a >= 1 ? `rgb(${c.r}, ${c.g}, ${c.b})` : `rgba(${c.r}, ${c.g}, ${c.b}, ${+a.toFixed(3)})`;

  function lum(c) {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  // Perceived lightness L* (0..100)
  const lstar = (c) => {
    const y = lum(c);
    return y <= 216 / 24389 ? y * (24389 / 27) : Math.cbrt(y) * 116 - 16;
  };
  const contrast = (a, b) => {
    const x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  function hsl(c) {
    const r = c.r / 255, g = c.g / 255, b = c.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    if (d === 0) return { h: 0, s: 0, l };
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s, l };
  }
  // A color counts as an accent if it is clearly colorful, not grey-ish.
  // minChroma is higher for backgrounds: sites tint dark surfaces with
  // content-derived colors (YouTube's ambient mode), and a navy panel is
  // still a panel, not an accent.
  const isChromatic = (c, minChroma = 0.12) => {
    const { s, l } = hsl(c);
    return s > 0.25 && l > 0.12 && l < 0.92 && s * (1 - Math.abs(2 * l - 1)) > minChroma;
  };
  // Blend a translucent color over its backdrop.
  const over = (c, bg) =>
    c.a >= 1 ? c : {
      r: Math.round(c.r * c.a + bg.r * (1 - c.a)),
      g: Math.round(c.g * c.a + bg.g * (1 - c.a)),
      b: Math.round(c.b * c.a + bg.b * (1 - c.a)),
      a: 1,
    };
  const mix = (a, b, t) => ({
    r: Math.round(a.r + (b.r - a.r) * t), g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t), a: 1,
  });
  const same = (a, b) => a.r === b.r && a.g === b.g && a.b === b.b;

  // ---------- palette ----------

  let P = null;

  // Returns null for an empty or half-written colors.toml, so a bad file
  // never paints the page grey-on-grey.
  function buildPalette(toml) {
    const v = {};
    for (const m of (toml || '').matchAll(/^\s*([a-z_]+)\s*=\s*"(#[0-9a-fA-F]{6})"/gm)) v[m[1]] = m[2];
    if (!v.background || !v.foreground) return null;
    const pick = (...keys) => hex(v[keys.find((k) => v[k])] || v.foreground);
    const p = {
      bg: pick('background'),
      raised: pick('lighter_background', 'selection'),
      sunken: pick('dark_background', 'background'),
      selection: pick('selection', 'lighter_background'),
      muted: pick('muted', 'selection'),
      fg: pick('foreground'),
      fg2: pick('light_foreground', 'foreground'),
      fg3: pick('dark_foreground', 'muted'),
      accent: pick('accent', 'blue'),
    };
    // Some themes' light_foreground is the stronger of the two: strong text
    // should get whichever stands out more.
    if (contrast(p.fg2, p.bg) > contrast(p.fg, p.bg)) [p.fg, p.fg2] = [p.fg2, p.fg];
    // Some themes' raised color is (nearly) the background itself; cards
    // would disappear.
    if (Math.abs(lstar(p.raised) - lstar(p.bg)) < 2) p.raised = mix(p.bg, p.selection, 0.35);
    p.hues = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'magenta']
      .filter((k) => v[k])
      .map((k) => ({ c: hex(v[k]), h: hsl(hex(v[k])).h }));
    p.textChoices = [p.fg, p.fg2, p.bg, p.sunken];
    return p;
  }

  // ---------- role mapping ----------

  let base = null; // the page's original main background
  let baseL = 100;
  let seeThrough = false; // an iframe that paints no background: its parent shows through

  function nearestHue(c) {
    const h = hsl(c).h;
    let best = P.accent, bd = 999;
    for (const x of P.hues) {
      const d = Math.min(Math.abs(x.h - h), 360 - Math.abs(x.h - h));
      if (d < bd) { bd = d; best = x.c; }
    }
    return best;
  }

  // Background: grey surfaces step up the palette's surface ladder by how far
  // they sit from the page background; colorful ones become the nearest hue.
  // neutral: ignore hue (see-through tint layers are surfaces, not accents).
  const BG_CHROMA = 0.25;
  function mapBg(c, neutral = false) {
    if (!neutral && isChromatic(c, BG_CHROMA)) return nearestHue(c);
    const d = Math.abs(lstar(c) - baseL);
    if (d < 1) return P.bg;
    if (d < 12) return P.raised;
    if (d < 30) return P.selection;
    return P.muted;
  }

  // One rung up the surface ladder, so a card inside a card stays visible.
  function stepUp(c) {
    const ladder = [P.bg, P.raised, P.selection, P.muted];
    const i = ladder.findIndex((x) => same(x, c));
    return i >= 0 && i < ladder.length - 1 ? ladder[i + 1] : mix(c, P.fg, 0.15);
  }

  // Text: keep the original hierarchy (strong / secondary / dim). If a level
  // isn't readable on the new background, step up to the next stronger level
  // rather than jumping to the strongest, so dim never outshines secondary.
  function mapFg(c, origBg, newBg) {
    const flat = over(c, origBg);
    let ladder;
    if (isChromatic(flat)) {
      // A hue too faint to read here is strengthened toward the text color.
      const hue = nearestHue(flat);
      ladder = [0, 0.2, 0.4, 0.6].map((t) => mix(hue, P.fg, t));
    }
    else {
      const cr = contrast(flat, origBg);
      ladder = cr >= 7 ? [P.fg] : cr >= 4 ? [P.fg2, P.fg] : [P.fg3, P.fg2, P.fg];
    }
    for (const x of ladder) if (contrast(x, newBg) >= 3) return x;
    return P.textChoices.reduce((a, b) => (contrast(b, newBg) > contrast(a, newBg) ? b : a));
  }

  function mapBorder(c, origBg, newBg) {
    const flat = over(c, origBg);
    if (isChromatic(flat)) return nearestHue(flat);
    const d = Math.abs(lstar(flat) - lstar(origBg));
    if (d < 1) return newBg; // invisible by design (same as its background): keep it invisible
    return d < 20 ? P.selection : P.muted;
  }

  const COLOR_TOKEN = /(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)/g;
  // See-through stops are glows/shades, not accents (same rule as backgrounds).
  const mapStop = (c) => mapBg(c, c.a < TRANSLUCENT);
  const mapGradient = (str) =>
    str.replace(COLOR_TOKEN, (tok) => {
      const c = parse(tok);
      return c ? css(mapStop(c), c.a) : tok;
    });

  // Zero-blur shadows are outlines (rings); blurred light ones are glows.
  const mapShadow = (str, eff) =>
    str.replace(/((?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)) (\S+) (\S+) (\S+)/g, (all, col, x, y, blur) => {
      const c = parse(col);
      if (!c) return all;
      const out = parseFloat(blur) === 0 ? css(mapBorder(c, eff.orig, eff.mapped), Math.max(c.a, 0.6))
        : lstar(c) > 50 && !isChromatic(c) ? css(P.sunken, c.a) : col;
      return `${out} ${x} ${y} ${blur}`;
    });

  function average(cs) {
    const n = cs.length;
    const sum = (k) => Math.round(cs.reduce((s, c) => s + c[k], 0) / n);
    return { r: sum('r'), g: sum('g'), b: sum('b'), a: 1 };
  }

  // ---------- applying ----------

  const applied = new WeakMap(); // el -> [[prop, original inline value, original priority, value we wrote]]
  const effBg = new WeakMap();   // el -> {orig, mapped}: what's painted behind its text
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD', 'TITLE', 'NOSCRIPT', 'TEMPLATE',
    'IMG', 'VIDEO', 'CANVAS', 'PICTURE', 'SOURCE', 'IFRAME', 'OBJECT', 'EMBED', 'BR', 'WBR']);
  const SVG_SHAPES = new Set(['path', 'circle', 'rect', 'ellipse', 'polygon', 'polyline', 'line', 'text', 'tspan', 'use', 'g', 'svg']);
  const BORDERS = ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];

  // Inherited colors. When only part of the page is redone, an element
  // whose text color is inherited reads the color WE gave its parent, not
  // the site's. So for each element, remember the value it currently hands
  // down to its children (`shown`: our override once written, the plain
  // computed value while it's being redone) and the site's own value, so a
  // child can see through any number of overridden ancestors.
  const shown = new WeakMap(); // el -> {prop: value its children inherit right now}
  const siteVals = new WeakMap(); // el -> {prop: site's own computed value}

  function siteValue(el, prop, computed) {
    const p = up(el);
    if (p && shown.get(p)?.[prop] === computed) return siteVals.get(p)?.[prop] ?? computed;
    return computed;
  }

  // Called while planning, before anything is written for this pass.
  function noteSite(el, prop, site, computed) {
    let v = siteVals.get(el);
    if (!v) siteVals.set(el, (v = {}));
    v[prop] = site;
    let s = shown.get(el);
    if (!s) shown.set(el, (s = {}));
    s[prop] = computed;
  }

  function clear(el) {
    // Sheet-styled elements: dropping the marker attribute reveals the site's
    // own colors for just this element. (Toggling the whole generated sheet
    // instead restyles every element on the page, twice per pass.)
    if (el.hasAttribute('data-owt')) el.removeAttribute('data-owt');
    const props = applied.get(el);
    if (!props) return;
    for (const [p, v, prio, ours] of props) {
      // If the site has since written its own value, leave that alone.
      if (el.style.getPropertyValue(p) !== ours) continue;
      if (v) el.style.setProperty(p, v, prio);
      else el.style.removeProperty(p);
    }
    if (el.getAttribute('style') === '') el.removeAttribute('style');
    applied.delete(el);
  }

  // Parent across shadow DOM boundaries.
  const up = (n) => n.parentElement || n.parentNode?.host || null;

  function parentEff(el) {
    for (let p = up(el); p; p = up(p)) {
      const e = effBg.get(p);
      if (e) return e;
    }
    return { orig: base, mapped: P.bg };
  }

  // Hover/focus: if the site changed a color but it maps to the same palette
  // color as at rest, nudge it toward the foreground so the change shows.
  let stateMode = false;
  const restColors = new WeakMap(); // el -> {bg: [orig, mapped], fg: [orig, mapped]}

  function stateful(el, key, orig, mapped) {
    let rest = restColors.get(el);
    if (!stateMode) {
      // Don't record a hovered/focused color as the resting one.
      if (hoveredSet.has(el) || el === focused) return mapped;
      if (!rest) restColors.set(el, (rest = {}));
      rest[key] = [orig, mapped];
      return mapped;
    }
    const r = rest?.[key];
    if (r && r[0] !== orig && same(r[1], mapped)) {
      // Text that's already the foreground has nowhere brighter to go.
      return mix(mapped, same(mapped, P.fg) ? P.accent : P.fg, 0.2);
    }
    return mapped;
  }

  // A translucent white/black (or palette fg) layer that turns `from` into
  // roughly `to`. The layer color is always further out than `to`, so the
  // alpha stays in (0, 1].
  function tint(from, to) {
    const dl = lstar(to) - lstar(from);
    if (Math.abs(dl) < 0.5) return { ...to, a: 0 };
    const lt = lstar(to);
    // The palette's foreground if it lies in the right direction, else white/black.
    const options = dl > 0
      ? [P.fg, hex('#ffffff')].filter((x) => lstar(x) > lt)
      : [P.fg, hex('#000000')].filter((x) => lstar(x) < lt);
    const t = options[0];
    if (!t) return { ...to, a: 1 };
    const a = dl / (lstar(t) - lstar(from));
    return { ...t, a: +Math.min(1, Math.max(0.04, a)).toFixed(3) };
  }

  function mapSurface(flat, parent, neutral = false) {
    const mapped = mapBg(flat, neutral);
    // Visibly different from what's behind it but landed on the same color:
    // step up so the chip/card doesn't vanish into its parent.
    if (same(mapped, parent.mapped) && Math.abs(lstar(flat) - lstar(parent.orig)) >= 1) return stepUp(mapped);
    return mapped;
  }

  // Faint translucent layers (chips, selected rows, hover shades) are
  // re-expressed as a tint over the new backdrop; keeping the site's 5%
  // alpha would make them vanish.
  const surfaceOut = (mapped, alpha, flat, parentMapped) =>
    alpha < 0.35 && !isChromatic(flat, BG_CHROMA) ? tint(parentMapped, mapped) : { ...mapped, a: alpha };

  // Half-transparent layers are treated as plain surfaces, whatever their hue:
  // sites tint them with colors pulled from thumbnails/video (YouTube hover
  // cards, menu buttons), which shouldn't light up as palette accents.
  const TRANSLUCENT = 0.6;

  // Canvas pixels can't be recolored. Ambient glows (YouTube's ambient mode)
  // are a tiny bitmap stretched many times over and filled with the site's
  // own background color around the glow, which shows up as a black block
  // on a themed page. Blending them away doesn't work reliably (sites
  // isolate them in their own layers), so hide them. Real canvases (games,
  // charts, maps, editors) are drawn near their own resolution and are left
  // alone.
  function planCanvas(el, out) {
    const r = el.getBoundingClientRect();
    const stretched = el.width > 0 && el.height > 0 && r.width / el.width > 4 && r.height / el.height > 4;
    if (!stretched || getComputedStyle(el).pointerEvents !== 'none') return;
    out.push([el, [['visibility', 'hidden']], []]);
  }

  // Small, see-through, single-tone images (logos, icons) that would vanish
  // into the themed background are inverted. Images from other servers can't
  // be read, so they stay as they are.
  const inkCache = new Map(); // src -> average color of the opaque pixels, or null
  function ink(img) {
    const key = img.currentSrc;
    if (inkCache.has(key)) return inkCache.get(key);
    let res = null;
    try {
      const c = new OffscreenCanvas(32, 32).getContext('2d', { willReadFrequently: true });
      c.drawImage(img, 0, 0, 32, 32);
      const d = c.getImageData(0, 0, 32, 32).data;
      let n = 0, clearPx = 0, lo = 100, hi = 0;
      const sum = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 25) { clearPx++; continue; }
        if (d[i + 3] < 200) continue;
        n++;
        for (let k = 0; k < 3; k++) sum[k] += d[i + k];
        const l = lstar({ r: d[i], g: d[i + 1], b: d[i + 2] });
        lo = Math.min(lo, l); hi = Math.max(hi, l);
      }
      if (n && clearPx > 100 && hi - lo < 35) res = { r: sum[0] / n, g: sum[1] / n, b: sum[2] / n, a: 1 };
    } catch {} // tainted: not ours to read
    inkCache.set(key, res);
    return res;
  }
  function planImage(el, out) {
    if (getComputedStyle(el).filter !== 'none') return; // the site adjusts it itself
    if (!el.complete || !el.naturalWidth || el.width > 400 || el.height > 200) return;
    const c = ink(el), bg = parentEff(el);
    if (!c || isChromatic(c) || contrast(c, bg.mapped) >= 2.5 || contrast(c, bg.orig) < 3) return;
    out.push([el, [['filter', 'invert(1)']], []]);
  }

  // Read phase: decide what to write, without touching the DOM.
  function plan(el, out) {
    if (el.tagName === 'IMG') return planImage(el, out);
    if (el.tagName === 'CANVAS') return planCanvas(el, out);
    if (SKIP.has(el.tagName)) return;
    const cs = getComputedStyle(el);
    const writes = [];
    const parent = parentEff(el);
    let eff = parent;

    if (el instanceof SVGElement) {
      if (SVG_SHAPES.has(el.localName)) {
        const siteColor = siteValue(el, 'color', cs.color);
        noteSite(el, 'color', siteColor, cs.color);
        for (const prop of ['fill', 'stroke']) {
          // currentColor resolves to whatever color we gave an ancestor.
          const site = cs[prop] === cs.color ? siteColor : siteValue(el, prop, cs[prop]);
          noteSite(el, prop, site, cs[prop]);
          const c = parse(site);
          if (!c) continue;
          // Colored icon parts (logos, status dots) keep their hue; the
          // readability check is for text, and would grey them out.
          const flat = over(c, parent.orig);
          const color = isChromatic(flat) ? nearestHue(flat) : mapFg(c, parent.orig, parent.mapped);
          writes.push([prop, css(color, c.a)]);
        }
      }
      if (writes.length) out.push([el, writes, []]);
      return;
    }

    const isRoot = el === document.documentElement || el === document.body;
    const bg = parse(cs.backgroundColor);
    if (isRoot) {
      // Paint the one the site paints: coloring both would make <body> cover
      // z-index:-1 layers.
      const other = parse(getComputedStyle(el === document.body ? document.documentElement : document.body || el).backgroundColor);
      if (bg || (el !== document.body && !other && !seeThrough)) writes.push(['background-color', css(P.bg, 1)]);
      eff = { orig: base, mapped: P.bg };
    } else if (bg) {
      const flat = over(bg, parent.orig);
      const mapped = stateful(el, 'bg', cs.backgroundColor, mapSurface(flat, parent, bg.a < TRANSLUCENT));
      const o = surfaceOut(mapped, bg.a, flat, parent.mapped);
      writes.push(['background-color', css(o)]);
      eff = { orig: flat, mapped: over(o, parent.mapped) };
    }
    if (cs.backgroundImage.includes('gradient')) {
      writes.push(['background-image', mapGradient(cs.backgroundImage)]);
      // Text sits on the gradient, so judge it against the gradient's
      // average color (white on a blue-purple button), not the page.
      const stops = [...cs.backgroundImage.matchAll(COLOR_TOKEN)].map((m) => parse(m[0])).filter(Boolean);
      if (stops.length) {
        eff = {
          orig: average(stops.map((c) => over(c, eff.orig))),
          mapped: average(stops.map((c) => over({ ...mapStop(c), a: c.a }, eff.mapped))),
        };
      }
    } else if (cs.backgroundImage.includes('url(')) {
      // A photo or picture behind text: it isn't recolored, so text the site
      // made readable against the picture (white on a dark hero) has to keep
      // its own color. Marked here, decided per element below.
      eff = { ...eff, image: true };
    }
    effBg.set(el, eff);

    // ::before / ::after can't take inline styles; they get generated rules,
    // which can't reach into shadow roots, so skip elements in those.
    const siteColor = siteValue(el, 'color', cs.color);
    noteSite(el, 'color', siteColor, cs.color);
    const pseudo = [];
    if (el.localName === 'input' || el.localName === 'textarea') {
      const c = el.placeholder && parse(getComputedStyle(el, '::placeholder').color);
      if (c) pseudo.push(['::placeholder', [['color', css(mapFg(c, eff.orig, eff.mapped), 1)]]]);
    }
    {
      for (const ps of ['::before', '::after']) {
        const pc = getComputedStyle(el, ps);
        if (pc.content === 'none' || pc.content === 'normal') continue;
        const w = [];
        // A badge/tooltip with its own background: its text and borders
        // are judged against that background, not the element's.
        let peff = eff;
        const pbg = parse(pc.backgroundColor);
        if (pbg) {
          const flat = over(pbg, eff.orig);
          const o = surfaceOut(mapSurface(flat, eff, pbg.a < TRANSLUCENT), pbg.a, flat, eff.mapped);
          w.push(['background-color', css(o)]);
          peff = { orig: flat, mapped: over(o, eff.mapped) };
        }
        if (pc.backgroundImage.includes('gradient')) w.push(['background-image', mapGradient(pc.backgroundImage)]);
        // Inherited pseudo text only needs its own color on its own background.
        const pColor = pc.color === cs.color ? siteColor : pc.color;
        const pfg = parse(pColor);
        if (pfg && (pbg || pc.color !== cs.color)) w.push(['color', css(mapFg(pfg, peff.orig, peff.mapped), 1)]);
        for (const prop of BORDERS) {
          if (pc[prop.replace('-color', '-width')] === '0px') continue;
          const c = parse(pc[prop]);
          if (c) w.push([prop, css(mapBorder(c, peff.orig, peff.mapped), 1)]);
        }
        if (w.length) pseudo.push([ps, w]);
      }
    }

    const fg = parse(siteColor);
    // On a picture, text the site made unreadable against the solid colors
    // underneath must be readable against the picture itself: keep it.
    const onPicture = fg && eff.image && contrast(over(fg, eff.orig), eff.orig) < 3;
    if (onPicture) writes.push(['color', siteColor]);
    else if (fg) writes.push(['color', css(stateful(el, 'fg', siteColor, mapFg(fg, eff.orig, eff.mapped)), 1)]);

    for (const prop of BORDERS) {
      if (cs[prop.replace('-color', '-width')] === '0px') continue;
      const c = parse(cs[prop] === cs.color ? siteColor : cs[prop]);
      if (c) writes.push([prop, css(mapBorder(c, eff.orig, eff.mapped), 1)]);
    }
    if (cs.boxShadow !== 'none') writes.push(['box-shadow', mapShadow(cs.boxShadow, eff)]);
    const caret = parse(cs.caretColor);
    if (caret) writes.push(['caret-color', css(P.fg, 1)]);
    if (el === document.documentElement) {
      writes.push(['scrollbar-color', `${css(P.muted, 1)} ${css(P.bg, 1)}`]);
    }
    if (writes.length || pseudo.length) out.push([el, writes, pseudo]);
  }

  // Generated rules, applied through a data-owt attribute on the element.
  // Used for ::before/::after (which can't take inline styles) and for
  // custom elements: component frameworks track their own inline styles, and
  // an extra inline `color` on YouTube's ytd-* elements breaks its renderer
  // (the watch page never finishes loading).
  // Elements with identical colors share one rule (the id is per rule body,
  // not per element): a rule per element meant ~2,400 attribute rules on
  // YouTube and 800 ms of style recalculation per scroll.
  let pseudoStyle = null;
  let shadowSheet = null; // the same rules, adopted by every shadow root
  function adopt(root) {
    shadowSheet ||= new CSSStyleSheet();
    if (!root.adoptedStyleSheets.includes(shadowSheet)) root.adoptedStyleSheets.push(shadowSheet);
  }
  const pseudoRules = new Map(); // id -> rule text
  const ruleIds = new Map();     // rule body -> id
  let pseudoDirty = false;
  let nextId = 0;

  const viaSheet = (el) => el.localName.includes('-') && el.getRootNode() === document;

  function writeRules(el, writes, pseudo) {
    const current = el.getAttribute('data-owt');
    if (!writes.length && !pseudo.length) {
      if (current !== null) el.removeAttribute('data-owt');
      return;
    }
    const decl = (w) => w.map(([p, v]) => `${p}: ${v} !important;`).join(' ');
    const body = (writes.length ? `{ ${decl(writes)} }` : '') + pseudo.map(([ps, w]) => `${ps} { ${decl(w)} }`).join('');
    let id = ruleIds.get(body);
    // :not(#_#_#_) matches everything but lifts specificity to (3,1,0), so a
    // site's own `my-box.dark { color: #000 !important }` doesn't win.
    const sel = (ps = '') => `[data-owt="${id}"]:not(#_#_#_)${ps}`;
    if (!id) {
      id = String(++nextId);
      ruleIds.set(body, id);
      pseudoRules.set(id, [
        ...(writes.length ? [`${sel()} { ${decl(writes)} }`] : []),
        ...pseudo.map(([ps, w]) => `${sel(ps)} { ${decl(w)} }`),
      ].join('\n'));
      pseudoDirty = true;
    }
    if (current !== id) el.setAttribute('data-owt', id);
  }

  // Only rewrites the stylesheet when a rule actually changed.
  function flushPseudo() {
    if (!pseudoDirty) return;
    pseudoDirty = false;
    if (!pseudoStyle?.isConnected) {
      pseudoStyle = document.createElement('style');
      (document.head || document.documentElement).appendChild(pseudoStyle);
    }
    const text = [...pseudoRules.values()].join('\n');
    pseudoStyle.textContent = text;
    shadowSheet?.replaceSync(text);
  }

  // Elements under root (including open shadow roots), parents first.
  // Inside a rich-text editor only the editor itself is styled; its text
  // inherits from it. Styles written on the content would be saved with the
  // user's document (mail, posts, wiki pages), and editors like ProseMirror
  // redraw nodes whose attributes change, which we'd restyle, forever.
  const shadowOf = (n) => n.shadowRoot || (SHADOW_HOST.test(n.localName) && chrome.dom?.openOrClosedShadowRoot(n)) || null;
  const SHADOW_HOST = /-|^(article|aside|blockquote|body|div|footer|h[1-6]|header|main|nav|p|section|span)$/;
  const inEditor = (n) => n.isContentEditable && up(n)?.isContentEditable;

  function collect(root, els, seen) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let n = root.nodeType === 1 ? root : walker.nextNode(); n; n = walker.nextNode()) {
      if (seen.has(n)) continue;
      seen.add(n);
      if (inEditor(n)) { editorsDirty = true; if (n.style) clear(n); } // may have been themed before it became editable
      else if (n.style?.setProperty) els.push(n); // some XML-namespace elements have no style
      if (n.isContentEditable && !inEditor(n)) { editors.add(n); editorsDirty = true; }
      const sr = shadowOf(n);
      if (sr) {
        adopt(sr);
        watchRoot(sr);
        collect(sr, els, seen);
      }
    }
  }

  // Text the site or user colored inside an editor is repainted with the CSS
  // Custom Highlight API: it changes how ranges are drawn, not the content.
  const editors = new Set();
  let editorsDirty = false;
  let highlightStyle = null;
  let highlightNames = [];
  function paintEditors() {
    highlightNames.forEach((n) => CSS.highlights.delete(n));
    highlightNames = [];
    const groups = new Map(); // css -> ranges
    for (const ed of editors) {
      if (!ed.isConnected || !ed.isContentEditable) { editors.delete(ed); continue; }
      if (ed.getRootNode() !== document) continue;
      const own = getComputedStyle(ed).color, eff = effBg.get(ed) || parentEff(ed);
      const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
      const memo = new Map();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.data.trim()) continue;
        const el = n.parentElement;
        let rule = memo.get(el);
        if (rule === undefined) {
          let bg = null;
          for (let p = el; p && p !== ed && !bg; p = p.parentElement) bg = parse(getComputedStyle(p).backgroundColor);
          const col = getComputedStyle(el).color;
          rule = '';
          if (bg || col !== own) {
            const flat = bg ? over(bg, eff.orig) : eff.orig;
            const mapped = bg ? mapSurface(flat, eff) : eff.mapped;
            const fg = col === own ? siteVals.get(ed)?.color || col : col;
            rule = `color: ${css(mapFg(parse(fg) || P.fg, flat, mapped), 1)};${bg ? ` background-color: ${css(mapped, 1)};` : ''}`;
          }
          memo.set(el, rule);
        }
        if (!rule) continue;
        const range = new Range();
        range.selectNode(n);
        if (!groups.has(rule)) groups.set(rule, []);
        groups.get(rule).push(range);
      }
    }
    if (!groups.size && !highlightStyle) return;
    let text = '';
    for (const [rule, ranges] of groups) {
      const name = `owt-${highlightNames.length}`;
      highlightNames.push(name);
      CSS.highlights.set(name, new Highlight(...ranges));
      text += `::highlight(${name}) { ${rule} }\n`;
    }
    if (!highlightStyle?.isConnected) {
      highlightStyle = document.createElement('style');
      (document.head || document.documentElement).appendChild(highlightStyle);
    }
    if (highlightStyle.textContent !== text) highlightStyle.textContent = text;
  }

  // Returns a function that gives the transitions back.
  function pauseTransitions(els) {
    const paused = [];
    for (const el of els) {
      // Only elements that animate need it (one inline write each).
      if (viaSheet(el) || !/[1-9]/.test(getComputedStyle(el).transitionDuration)) continue;
      paused.push([el, el.style.getPropertyValue('transition'), el.style.getPropertyPriority('transition')]);
    }
    for (const [el] of paused) el.style.setProperty('transition', 'none', 'important');
    return () => {
      if (!paused.length) return;
      void document.documentElement.offsetWidth; // settle styles before transitions return
      for (const [el, v, prio] of paused) {
        if (v) el.style.setProperty('transition', v, prio);
        else el.style.removeProperty('transition');
        if (el.getAttribute('style') === '') el.removeAttribute('style');
      }
    };
  }

  // roots: redo whole subtrees. singles: redo just those elements.
  // still: this is a hover/focus change (state colors are compared to rest).
  // full: the whole page, re-detecting the page's base color first.
  // Transitions are paused during every pass: clearing our color would
  // otherwise start the site's own transition, and the color read back
  // would be a step of that animation instead of the site's real color.
  function processRoots(roots, { singles = [], still = false, full = false } = {}) {
    const els = [];
    const seen = new Set();
    for (const r of roots) if (r.isConnected) collect(r, els, seen);
    for (const s of singles) {
      if (inEditor(s)) editorsDirty = true;
      if (s.isConnected && !seen.has(s) && s.style?.setProperty && !inEditor(s)) {
        seen.add(s);
        els.push(s);
      }
    }
    const resume = pauseTransitions(els);
    els.forEach(clear);
    // Read the site's own colors: our early cover must be off while reading.
    if (earlySheet) earlySheet.disabled = true;
    if (full) {
      detectBase();
      if (pseudoRules.size) {
        // Rules are rebuilt from scratch (drops ones no element uses any more).
        pseudoRules.clear();
        ruleIds.clear();
        pseudoDirty = true;
      }
    }
    const out = [];
    stateMode = still;
    for (const el of els) plan(el, out);
    stateMode = false;
    for (const [el, writes, pseudo] of out) {
      const s = shown.get(el) || {};
      for (const [p, v] of writes) if (p === 'color' || p === 'fill' || p === 'stroke') s[p] = v;
      shown.set(el, s);
      if (viaSheet(el)) {
        writeRules(el, writes, pseudo);
        continue;
      }
      writeRules(el, [], pseudo);
      const saved = writes.map(([p]) => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
      for (const [p, v] of writes) el.style.setProperty(p, v, 'important');
      saved.forEach((s) => s.push(el.style.getPropertyValue(s[0]))); // as the browser normalized it
      applied.set(el, saved);
    }
    // The early cover's job is done once <html>/<body> carry our colors.
    if (earlySheet) {
      earlySheet.ownerNode?.remove();
      earlySheet = null;
    }
    flushPseudo();
    // Hovering doesn't change an editor's text, so don't rescan it for that.
    if (editors.size && editorsDirty && !still) paintEditors();
    if (!still) editorsDirty = false;
    resume();
    observer?.takeRecords(); // drop the mutations we just caused
  }

  // ---------- hover / focus ----------
  // Our inline !important colors beat the site's :hover and :focus rules, so
  // when the pointer or focus moves, redo the elements whose state changed:
  // clearing our overrides lets the browser report the real hover colors.

  // Rules where a change on one element recolors another (`.on ~ .panel`,
  // `.box:has(.on)`), read from the site's stylesheets. Stylesheets from
  // another domain can't be read, so those changes are missed.
  let relatedRules = null;
  function readRelated() {
    const out = new Set();
    const visit = (rules) => {
      for (const r of rules) {
        if (r.selectorText && !r.selectorText.includes('&')) {
          for (const part of r.selectorText.split(/,(?![^(]*\))/)) {
            const sel = part.replace(/::[\w-]+(\([^)]*\))?/g, '').trim();
            if (/[+~](?!=)|:has\(/.test(sel.replace(/:nth-[\w-]+\([^)]*\)/g, ''))) out.add(sel);
          }
        }
        if (r.cssRules?.length) visit(r.cssRules);
      }
    };
    for (const s of [...document.styleSheets, ...document.adoptedStyleSheets]) {
      if (s === pseudoStyle?.sheet) continue;
      try { visit(s.cssRules); } catch {} // another domain's
    }
    return [...out];
  }
  // Sites change classes and attributes in bursts: look the rules up once
  // per burst (on YouTube, doing it every time added ~20% to page load).
  let relatedPending = new Map(); // element -> changed class/attribute tokens
  let relatedTimer = 0;
  function noteRelated(el, tokens) {
    relatedPending.set(el, [...new Set([...(relatedPending.get(el) || []), ...tokens])]);
    relatedTimer ||= setTimeout(() => {
      const changes = [...relatedPending];
      relatedPending = new Map();
      relatedTimer = 0;
      redoRelated(changes);
    }, 100);
  }
  function redoRelated(changes) {
    relatedRules ||= readRelated();
    if (!relatedRules.length) return;
    const tokens = [...new Set(changes.flatMap(([, t]) => t))];
    const hit = relatedRules.filter((sel) => tokens.some((t) => sel.includes(t)));
    if (!hit.length) return;
    // Elements that match now...
    try { for (const el of document.querySelectorAll(hit.join(','))) schedule(el, 'single'); } catch {}
    // ...and ones that may have stopped matching: later siblings, ancestors.
    const ancestors = new Set();
    for (const [el, own] of changes) {
      const rules = hit.filter((sel) => own.some((t) => sel.includes(t)));
      if (rules.some((s) => /[+~]/.test(s))) {
        let n = el.nextElementSibling;
        for (let i = 0; n && i < 100; i++, n = n.nextElementSibling) {
          schedule(n, n.getElementsByTagName('*').length <= HOVER_SUBTREE_MAX ? 'tree' : 'single');
        }
      }
      if (rules.some((s) => s.includes(':has('))) for (const a of chain(up(el))) ancestors.add(a);
    }
    for (const a of ancestors) schedule(a, 'single');
  }

  const HOVER_SUBTREE_MAX = 400;
  let hovered = []; // the pointer's element and its ancestors
  let hoveredSet = new Set();
  let focused = null;
  let stateFrame = 0;
  let stateTrees = new Set();
  let stateSingles = new Set();

  function chain(el) {
    const out = [];
    for (let n = el; n && n.nodeType === 1; n = up(n)) out.push(n);
    return out;
  }

  function stateRoot(el) {
    // Small subtrees get redone whole (rules like .row:hover .title);
    // big containers only redo themselves.
    let count = 0;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT);
    for (let n = el; n && count <= HOVER_SUBTREE_MAX; n = walker.nextNode()) {
      count += 1 + (shadowOf(n)?.querySelectorAll('*').length || 0); // shadow content is redone too
    }
    (count <= HOVER_SUBTREE_MAX ? stateTrees : stateSingles).add(el);
    stateFrame ||= requestAnimationFrame(flushState);
  }

  function flushState() {
    stateFrame = 0;
    const trees = [...stateTrees].filter((r) => {
      for (let p = up(r); p; p = up(p)) if (stateTrees.has(p)) return false;
      return true;
    });
    const singles = [...stateSingles];
    stateTrees = new Set();
    stateSingles = new Set();
    processRoots(trees, { singles, still: true });
  }

  function setHovered(next) {
    if (next[0] === hovered[0]) return;
    const nextSet = new Set(next);
    const changed = [...next.filter((n) => !hoveredSet.has(n)), ...hovered.filter((n) => !nextSet.has(n))];
    hovered = next;
    hoveredSet = nextSet;
    changed.forEach(stateRoot);
  }

  const onPointer = (e) => setHovered(chain(e.composedPath()[0]));
  // Pointer left the window: there's no mouseover for "nothing".
  const onPointerOut = (e) => { if (!e.relatedTarget) setHovered([]); };

  function onFocus(e) {
    const el = e.type === 'focusin' ? e.composedPath()[0] : null;
    const prev = focused;
    focused = el;
    if (prev?.isConnected) stateRoot(prev);
    if (el) stateRoot(el);
  }

  // Checking a box or picking a radio changes :checked styles (toggle
  // switches) without any attribute changing. Redo around the control.
  const onChange = (e) => {
    const t = e.composedPath()[0];
    if (t?.nodeType === 1) stateRoot(up(t) || t);
  };

  // :active applies to the pressed element and its ancestors. Focus moves
  // during the press too, so redo the same elements on release or the
  // pressed color sticks (also when released somewhere else).
  let pressed = [];
  const onPress = (e) => {
    const was = pressed;
    pressed = e.type === 'pointerdown' ? chain(e.composedPath()[0]) : [];
    new Set([...was, ...pressed]).forEach((el) => el.isConnected && stateRoot(el));
  };

  // Copying takes computed colors along: show the site's own ones while the
  // browser fills the clipboard.
  function onCopy() {
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return;
    let root = sel.getRangeAt(0).commonAncestorContainer;
    if (root.nodeType !== 1) root = root.parentElement;
    if (!root) return;
    const els = [];
    collect(root, els, new Set());
    const all = [...els.filter((e) => sel.containsNode(e, true)), ...chain(root)];
    const resume = pauseTransitions(all);
    all.forEach(clear);
    resume();
    observer?.takeRecords();
    setTimeout(() => processRoots(all.length > 2000 ? [document.documentElement] : [], { singles: all }));
  }

  function watchStates() {
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'dragend']) document.addEventListener(type, onPress, { capture: true, passive: true });
    document.addEventListener('copy', onCopy, true);
    document.addEventListener('cut', onCopy, true);
    document.addEventListener('dragstart', onCopy, true);
    document.addEventListener('mouseover', onPointer, { capture: true, passive: true });
    document.addEventListener('mouseout', onPointerOut, { capture: true, passive: true });
    document.addEventListener('focusin', onFocus, true);
    document.addEventListener('focusout', onFocus, true);
    document.addEventListener('change', onChange, true);
  }

  // ---------- base color ----------

  // The page's base is the background that actually covers the whole
  // screen, not necessarily <body>'s (Facebook paints a full-screen white
  // layer over a grey body). Only surfaces covering (nearly) the entire
  // viewport count: a video theater box or hero banner can cover most of it
  // without being the page. Topmost such surface wins. Only called with all
  // our overrides cleared.
  function dominantBg() {
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return null;
    const votes = new Map();
    for (const fx of [0.15, 0.5, 0.85]) for (const fy of [0.2, 0.5, 0.8]) {
      for (const el of document.elementsFromPoint(w * fx, h * fy)) {
        const r = el.getBoundingClientRect();
        if (r.width < w * 0.95 || r.height < h * 0.95) continue;
        const c = parse(getComputedStyle(el).backgroundColor);
        // Only (nearly) opaque surfaces: a modal's 60% black scrim covers the
        // whole screen too, but isn't the page.
        if (!c || c.a < 0.95) continue;
        const key = css(c, 1);
        votes.set(key, (votes.get(key) || 0) + 1);
        break;
      }
    }
    let best = null, n = 0;
    for (const [k, v] of votes) if (v > n) { best = k; n = v; }
    return best && parse(best);
  }

  function detectBase() {
    const b = document.body && parse(getComputedStyle(document.body).backgroundColor);
    const hs = getComputedStyle(document.documentElement);
    const h = parse(hs.backgroundColor);
    // Nothing painted: the browser's canvas shows, which is dark on color-scheme: dark pages.
    const canvas = /dark/.test(hs.colorScheme) && !/light/.test(hs.colorScheme) ? hex('#121212') : hex('#ffffff');
    seeThrough = window !== top && !b && !h;
    base = dominantBg()
      || (b && b.a > 0.5 ? over(b, h || canvas) : h && h.a > 0.5 ? h : canvas);
    baseL = lstar(base);
  }

  function fullPass() {
    if (!document.documentElement) return;
    processRoots([document.documentElement], { full: true });
  }

  // ---------- watching for changes ----------

  let observer = null;
  let pendingFull = false;
  let pendingTrees = new Set();
  let pendingSingles = new Set();
  let timer = 0;

  function schedule(el, kind = 'tree') {
    if (kind === 'full') pendingFull = true;
    else (kind === 'single' ? pendingSingles : pendingTrees).add(el);
    if (!timer) timer = setTimeout(flush, 30);
  }
  // New elements are themed before the next frame is drawn, so they never
  // show their own colors. (Hidden tabs draw no frames: the timer covers them.)
  let frame = 0;
  function scheduleNew(el) {
    schedule(el);
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      if (!timer || pendingFull) return;
      clearTimeout(timer);
      flush();
    });
  }

  // Full passes are expensive on big pages; a site animating a color variable
  // on <html> could otherwise trigger one every 30 ms.
  const FULL_PASS_GAP = 400;
  let lastFull = 0;

  function flush() {
    timer = 0;
    const wait = lastFull + FULL_PASS_GAP - performance.now();
    if (pendingFull && wait > 0) {
      timer = setTimeout(flush, wait);
      return;
    }
    const trees = pendingTrees, singles = pendingSingles, full = pendingFull;
    pendingTrees = new Set();
    pendingSingles = new Set();
    pendingFull = false;
    if (full) {
      lastFull = performance.now();
      return fullPass();
    }
    // Drop roots already covered by an ancestor in the same batch.
    const list = [...trees].filter((r) => {
      for (let p = up(r); p; p = up(p)) if (trees.has(p)) return false;
      return true;
    });
    processRoots(list, { singles: [...singles] });
  }

  const watchedRoots = new WeakSet();
  function watchRoot(root) {
    if (!observer || watchedRoots.has(root)) return;
    watchedRoots.add(root);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeOldValue: true });
    // Moving between two elements in the same shadow root never reaches the
    // document as mouseover/mouseout (both retarget to the host), so listen
    // inside the shadow root too.
    if (root instanceof ShadowRoot) {
      root.addEventListener('mouseover', onPointer, { capture: true, passive: true });
      root.addEventListener('mouseout', onPointerOut, { capture: true, passive: true });
      root.addEventListener('change', onChange, true); // change doesn't leave a shadow root
    }
  }

  // Sites switch states with plain attributes too (YouTube: theater,
  // is-expanded, hovered), so watch them all except ones that never affect
  // colors and change constantly.
  const IGNORED_ATTRS = /^(aria-(?!selected|current|pressed|expanded|checked|disabled|invalid|sort)|data-owt$|tabindex$|title$|alt$|value$|src$|srcset$|href$|d$|transform$|points$|x$|y$|width$|height$|viewBox$|currentTime$)/;
  // On SVG, only these attributes can change a color.
  const SVG_COLOR_ATTRS = new Set(['class', 'style', 'fill', 'stroke', 'color', 'stop-color', 'flood-color']);
  // Properties that can carry a color (not background-position, border-width...).
  const COLOR_PROP = /^(color|background|background-color|background-image|border(-(top|right|bottom|left|block|inline)(-start|-end)?)?(-color)?|outline(-color)?|fill|stroke|box-shadow|text-shadow|caret-color|accent-color|text-decoration(-color)?|stop-color|flood-color)$/;
  const COLORISH = /#|rgb|hsl|lab|lch|color|var\(/;

  // Animation libraries rewrite inline transform/opacity every frame; only
  // react when a color-related declaration actually changed (including our
  // own overrides being wiped, or a CSS variable that holds a color).
  // Returns 'var' for a color variable (can recolor the whole page), true for
  // a color property, false when nothing color-related changed.
  function styleChangeMatters(oldStyle, newStyle) {
    const parse = (s) => {
      const m = new Map();
      for (const part of (s || '').split(';')) {
        const i = part.indexOf(':');
        if (i > 0) m.set(part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim());
      }
      return m;
    };
    const a = parse(oldStyle), b = parse(newStyle);
    let result = false;
    for (const k of new Set([...a.keys(), ...b.keys()])) {
      if (a.get(k) === b.get(k)) continue;
      if (k.startsWith('--')) {
        if (COLORISH.test((a.get(k) || '') + (b.get(k) || ''))) return 'var';
      } else if (COLOR_PROP.test(k)) {
        result = true;
      }
    }
    return result;
  }

  function classDiff(a, b) {
    const x = new Set((a || '').split(/\s+/)), y = new Set((b || '').split(/\s+/));
    return [...x, ...y].filter((k) => k && x.has(k) !== y.has(k)).map((k) => '.' + CSS.escape(k));
  }

  function watch() {
    let cssTimer = 0;
    const cssChanged = () => {
      relatedRules = null;
      clearTimeout(cssTimer);
      cssTimer = setTimeout(() => schedule(null, 'full'), 500);
    };
    // While the page loads, new CSS is about to be shown for the first time.
    const onSheetLoad = (link) => link.addEventListener('load', () => {
      relatedRules = null;
      if (document.readyState === 'loading') fullPass(); else cssChanged();
    }, { once: true });
    observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'childList') {
          // New CSS (a lazy-loaded stylesheet, CSS-in-JS adding rules) can
          // recolor anything already on the page. Sites load these in bursts
          // while scrolling, so wait for a quiet moment and redo once.
          if (r.target.localName === 'style') {
            if (r.target !== pseudoStyle && r.target !== highlightStyle) cssChanged();
            continue;
          }
          for (const n of r.addedNodes) {
            if (n.nodeType !== 1) {
              if (r.target.isContentEditable) schedule(r.target, 'single'); // new text in an editor
              continue;
            }
            if (n.localName === 'style') {
              if (n !== pseudoStyle && n !== highlightStyle && n.sheet !== earlySheet) cssChanged();
            } else if (n.localName === 'link' && /\bstylesheet\b/i.test(n.rel)) {
              onSheetLoad(n);
            } else scheduleNew(n);
          }
          continue;
        }
        const t = r.target;
        const name = r.attributeName;
        if (IGNORED_ATTRS.test(name)) continue;
        if (SKIP.has(t.tagName)) continue; // images, video etc. are never recolored
        if (t instanceof SVGElement && !SVG_COLOR_ATTRS.has(name)) continue;
        const styleChange = name === 'style' ? styleChangeMatters(r.oldValue, t.getAttribute('style')) : null;
        if (styleChange === false) continue;
        if (t === document.documentElement || t === document.body) {
          // A class/attribute flip on <html>/<body> is usually the site's own
          // theme switch, and so is a color variable changing there. Plain
          // style writes (scroll-linked colors, scroll locks) are frequent,
          // so those only redo the element itself.
          schedule(t, name === 'style' && styleChange !== 'var' ? 'single' : 'full');
        } else {
          schedule(t);
          if (name !== 'style') {
            const tokens = name === 'class' ? classDiff(r.oldValue, t.getAttribute('class')) : [`[${name}`];
            // Elements still being set up get their first pass anyway.
            if (tokens.length && effBg.has(t)) noteRelated(t, tokens);
          }
        }
      }
    });
    watchRoot(document.documentElement);
    // Stylesheets already requested before we started watching.
    for (const l of document.querySelectorAll('link[rel~="stylesheet" i]')) if (!l.sheet) onSheetLoad(l);
    document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') schedule(e.target, 'single'); }, true);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => schedule(null, 'full'));
  }

  // ---------- startup ----------

  let earlySheet = null;
  let lastToml = '';

  function paintEarly() {
    // Cover the page with the theme background before the first paint so
    // there's no white flash while the DOM loads. Removed after the first pass.
    if (!document.documentElement) return;
    const style = document.createElement('style');
    style.textContent = `html, body { ${window === top ? `background-color: ${css(P.bg, 1)} !important; ` : ''}color: ${css(P.fg, 1)} !important; }`;
    (document.head || document.documentElement).appendChild(style);
    earlySheet = style.sheet;
  }

  // In an iframe, follow the on/off setting of the site in the address bar.
  function topHost() {
    const anc = location.ancestorOrigins;
    if (anc && anc.length) {
      try { return new URL(anc[anc.length - 1]).host; } catch {}
    }
    return location.host;
  }

  function init(reply) {
    if (!reply || !reply.enabled) return;
    P = buildPalette(reply.toml);
    if (!P) return;
    lastToml = reply.toml;
    paintEarly();
    // Theme from the start: elements get their colors as the page streams in.
    watch(); fullPass(); watchStates();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fullPass, { once: true });
    // Late stylesheets and fonts can change colors after DOMContentLoaded.
    window.addEventListener('load', () => schedule(null, 'full'), { once: true });
    // Print the site as it is: themed colors print as pale grey on white
    // (browsers drop backgrounds when printing).
    window.addEventListener('beforeprint', () => {
      const els = [];
      collect(document.documentElement, els, new Set());
      els.forEach(clear);
      observer?.takeRecords();
    });
    window.addEventListener('afterprint', fullPass);
    // Pick up an Omarchy theme switch when the tab is looked at again.
    const refresh = () => {
      if (document.hidden) return;
      // After the extension is reloaded or updated, this old copy of the
      // script can no longer reach it; the tab picks up the new one on reload.
      if (!chrome.runtime?.id) {
        document.removeEventListener('visibilitychange', refresh);
        window.removeEventListener('focus', refresh);
        return;
      }
      chrome.runtime.sendMessage({ type: 'owt-init', host: topHost() }, (r) => {
        if (chrome.runtime.lastError || !r || !r.enabled || r.toml === lastToml) return;
        const next = buildPalette(r.toml);
        if (!next) return;
        lastToml = r.toml;
        P = next;
        fullPass();
      });
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
  }

  // Only HTML pages: standalone SVG/XML documents are images, leave them be.
  if (!(document instanceof HTMLDocument)) return;
  // The worker may have to start up first; the last palette it saved is
  // available sooner. The worker's answer then corrects it if it's stale.
  let started = false;
  const begin = (reply) => { if (!started && reply?.toml) { started = true; init(reply); } };
  chrome.storage.local.get(['toml', 'disabled'], (s) => begin({ toml: s.toml, enabled: !(s.disabled || []).includes(topHost()) }));
  chrome.runtime.sendMessage({ type: 'owt-init', host: topHost() }, (reply) => {
    if (chrome.runtime.lastError) return;
    if (!started) return begin(reply);
    if (!P || !reply?.enabled || reply.toml === lastToml) return;
    const next = buildPalette(reply.toml);
    if (next) { lastToml = reply.toml; P = next; fullPass(); }
  });
})();
