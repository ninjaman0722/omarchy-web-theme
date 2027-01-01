// Web Theme for Omarchy: content script.
//
// For every element it reads the computed colors, works out each color's role
// (page background, raised surface, body text, dim text, accent, border) and
// swaps it for the matching color of the Omarchy palette, applied through
// generated !important rules (see RULE_CAP).
// Reads and writes happen in separate passes so the page
// is only restyled once per batch.

(() => {
  if (window.__omarchyWebTheme) return;
  window.__omarchyWebTheme = true;
  // Firefox runs a new copy in open tabs after an update. It can't see that mark,
  // but it has to drop the old copy's rules.
  const old = document.adoptedStyleSheets.filter((s) => s.cssRules[0]?.name === 'owt');
  // In Chromium the old copy keeps working until the tab is reloaded, and two would
  // undo each other's colors forever.
  if (old.length && chrome.dom) return;
  if (old.length) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => !old.includes(s));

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
    if (parseCache.size >= 5000) parseCache.clear(); // a page can animate through any number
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
  const chroma = (c) => (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)) / 255;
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
    const v = themeColors(toml); // palette-2.js
    if (!v) return null;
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
    if (contrast(p.fg3, p.bg) > contrast(p.fg2, p.bg)) p.fg3 = p.fg2;
    // Text has to stay readable on surfaces. Many themes' selection color is
    // meant for dark text on a bright bar instead.
    const surface = (c) => contrast(c, p.fg) >= 3 && Math.abs(lstar(c) - lstar(p.bg)) < 40;
    if (!surface(p.selection)) p.selection = mix(p.bg, p.fg, 0.2);
    if (!surface(p.raised)) p.raised = mix(p.bg, p.fg, 0.08);
    if (!v.muted && !surface(p.muted)) p.muted = mix(p.bg, p.fg, 0.3); // a theme may set only the basic colors
    // Some themes' raised color is (nearly) the background itself; cards
    // would disappear.
    if (Math.abs(lstar(p.raised) - lstar(p.bg)) < 2) p.raised = mix(p.bg, p.selection, 0.35);
    p.hues = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'magenta']
      .filter((k) => v[k])
      .map((k) => ({ c: hex(v[k]), h: hsl(hex(v[k])).h }));
    p.vivid = Math.max(0.2, ...p.hues.map((x) => chroma(x.c)));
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
    const next = i >= 0 && ladder[i + 1];
    return next && Math.abs(lstar(next) - lstar(c)) >= 2 ? next : mix(c, P.fg, 0.15);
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
    const best = (l) => l.reduce((a, b) => (contrast(b, newBg) > contrast(a, newBg) ? b : a));
    const x = best(P.textChoices);
    return contrast(x, newBg) >= 3 ? x : best([x, hex('#ffffff'), hex('#000000')]);
  }

  // A color someone picked (a Discord role, a GitHub label, a line in a chart):
  // two of them must not become one, or green turn cyan because that's nearer in
  // this theme. It keeps its hue, is at most as vivid as the theme's own colors,
  // and stands out from what's behind it (enough: the contrast to reach).
  function tone(c, newBg, enough) {
    const y = lum(c), v = Math.round(255 * (y <= 0.0031308 ? y * 12.92 : 1.055 * y ** (1 / 2.4) - 0.055));
    const toned = mix(c, { r: v, g: v, b: v }, Math.max(0, 1 - P.vivid / chroma(c)));
    const end = hex(lstar(newBg) > 50 ? '#000000' : '#ffffff');
    return [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((t) => mix(toned, end, t)).find((x) => contrast(x, newBg) >= enough);
  }
  const mapPicked = (c, origBg, newBg) => {
    const flat = over(c, origBg);
    return tone(flat, newBg, Math.min(3.5, Math.max(3, contrast(flat, origBg)))) || tone(flat, newBg, 3) || mapFg(c, origBg, newBg);
  };
  const tonePicked = (c, origBg, newBg) => tone(c, newBg, Math.min(1.5, contrast(c, origBg))) || c;

  // Those are written on the element itself, as a color or as a variable its
  // stylesheet uses (GitHub: --label-r:215). A site's design is in its stylesheets.
  // Not in code: syntax colors are written there too, and belong to the theme.
  const PICKED_VAR = /(?:^|[;\s])--[\w-]+:\s*(?:#[0-9a-f]{3}|rgba?\(\s*\d|hsla?\(\s*\d|oklch\(\s*[\d.])|(?:^|[;\s])--[\w-]+-r:\s*\d/i;
  function picksOwn(el, prop, computed) {
    const style = el.getAttribute('style');
    if (!style || el === document.documentElement || el === document.body) return false;
    const c = parse(el.style[prop]);
    if ((c ? css(c) !== css(parse(computed) || {}) : !PICKED_VAR.test(style)) || el.closest('pre,code')) return false;
    // A button with a color of its own is the site's design. One without text can be a swatch.
    if (c && (el.localName === 'input' || (el.localName === 'button' && el.textContent.trim()))) return false;
    return c ? 'color' : 'variable';
  }
  // Scripts also write tints there that say nothing (YouTube's, from thumbnails),
  // and pale panels. In a table a pale color does say something.
  function picksLayer(el, c, computed) {
    const how = picksOwn(el, 'backgroundColor', computed);
    return how === 'variable' || (!!how && c.a >= TRANSLUCENT && (!signal(c, true) || !!el.closest('td,th')));
  }
  const picked = new WeakSet(); // elements with such a text color, also an inherited one
  function isPicked(el, siteColor) {
    const c = parse(siteColor), p = up(el);
    const yes = c && isChromatic(c) && (siteVals.get(p)?.color === siteColor && !(el.hasAttribute('style') && el.style.color) ? picked.has(p) : picksOwn(el, 'color', siteColor));
    picked[yes ? 'add' : 'delete'](el);
    return yes;
  }

  function mapBorder(c, origBg, newBg) {
    const flat = over(c, origBg);
    if (isChromatic(flat)) return nearestHue(flat);
    const d = Math.abs(lstar(flat) - lstar(origBg));
    if (d < 1) return newBg; // invisible by design (same as its background): keep it invisible
    const out = d < 20 ? P.selection : P.muted;
    return same(out, newBg) ? mix(newBg, P.fg, 0.15) : out;
  }

  const COLOR_TOKEN = /(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)/g;
  // See-through stops are glows/shades, not accents (same rule as backgrounds).
  const mapStop = (c) => mapBg(c, c.a < TRANSLUCENT);
  const mapGradient = (str, map = mapStop) =>
    str.replace(COLOR_TOKEN, (tok) => {
      const c = parse(tok);
      return c ? css(map(c), c.a) : tok;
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
    'VIDEO', 'PICTURE', 'SOURCE', 'IFRAME', 'OBJECT', 'EMBED', 'BR', 'WBR']);
  const SVG_SHAPES = new Set(['path', 'circle', 'rect', 'ellipse', 'polygon', 'polyline', 'line', 'text', 'tspan', 'use', 'g', 'svg']);
  const BORDERS = [['border-top-color', 'borderTopWidth', 'borderTopColor'], ['border-right-color', 'borderRightWidth', 'borderRightColor'], ['border-bottom-color', 'borderBottomWidth', 'borderBottomColor'], ['border-left-color', 'borderLeftWidth', 'borderLeftColor']];

  // Inherited colors. When only part of the page is redone, an element
  // whose text color is inherited reads the color WE gave its parent, not
  // the site's. So for each element, remember the value it currently hands
  // down to its children (`shown`: our override once written, the plain
  // computed value while it's being redone) and the site's own value, so a
  // child can see through any number of overridden ancestors.
  const shown = new WeakMap(); // el -> {prop: value its children inherit right now}
  const siteVals = new WeakMap(); // el -> {prop: site's own computed value}
  const siteBorders = new WeakMap(); // el -> {prop: the site's own border color, parsed}
  const siteBg = new WeakMap();   // el -> the site's own background, parsed

  function siteValue(el, prop, computed) {
    let p = el.assignedSlot || up(el); // slotted into a component, it inherits from there
    while (p && shown.has(p) && !(prop in shown.get(p))) p = p.assignedSlot || up(p); // see passesOn
    if (p && shown.get(p)?.[prop] === computed) return siteVals.get(p)?.[prop] ?? computed;
    return computed;
  }

  // Most icons get no text color of their own: once the elements around them
  // are written, they hand down the color those got, not the one read just now.
  function passesOn(el) {
    const s = shown.get(el), v = siteVals.get(el), from = siteVals.get(el.assignedSlot || up(el));
    if (s && v && from) for (const prop of ['color', 'fill', 'stroke']) if (prop in s && s[prop] === v[prop] && v[prop] === from[prop]) delete s[prop];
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

  // The same for `background-color: inherit` and borders, which rarely are: if
  // it's exactly what we gave the parent, it's the parent's own color.
  const given = new WeakMap(); // el -> {prop: [what we wrote, the site's own], ...}
  function inherited(el, prop, c) {
    const g = c && given.get(el.assignedSlot || up(el))?.[prop];
    return g && same(g[0], c) && Math.abs(g[0].a - c.a) < 0.01 ? g[1] : c;
  }

  function clear(el) {
    // Sheet-styled elements: dropping the marker attribute reveals the site's
    // own colors for just this element. (Toggling the whole generated sheet
    // instead restyles every element on the page, twice per pass.)
    el.removeAttribute('data-owt');
    given.delete(el);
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

  // Hovering or focusing: taking the text color off a big container and putting
  // it back would restyle everything in it, twice. So it keeps the colors that
  // are inherited, and counts as still having the site's text color from before.
  const held = new Set();
  function hold(el) {
    const own = rules.get(el.getAttribute('data-owt'))?.find((r) => r.includes('#_) {'));
    if (!own?.includes(' color: ') || !siteVals.get(el)?.color || applied.has(el) || el instanceof SVGElement || el.getElementsByTagName('*').length <= HOVER_SUBTREE_MAX) return clear(el);
    held.add(el);
    writeRules(el, [...own.matchAll(/ ((?:caret-)?color): (.*?) !important;/g)].map((m) => [m[1], m[2]]), []);
  }

  // Parent across shadow DOM boundaries.
  // Asked through the prototype: a form's fields hide its own properties, so
  // one named parentElement would send us round in circles.
  const parentOf = Object.getOwnPropertyDescriptor(Node.prototype, 'parentNode').get;
  const up = (n) => { const p = parentOf.call(n); return p?.nodeType === 1 ? p : p?.host || null; };

  // Those not inside another one of the set.
  const outermost = (set) => [...set].filter((el) => {
    for (let p = up(el); p; p = up(p)) if (set.has(p)) return false;
    return true;
  });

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
      if (hovered.has(el) || el === focused) return mapped;
      if (!rest) restColors.set(el, (rest = {}));
      rest[key] = [orig, mapped];
      return mapped;
    }
    const r = rest?.[key];
    if (r && r[0] !== orig && same(r[1], mapped)) {
      // Text that's already the foreground has nowhere brighter to go.
      if (key === 'fg') return mix(mapped, same(mapped, P.fg) ? P.accent : P.fg, 0.2);
      // About as much as the site changed it: a faint change that turned into a
      // strong one would flash, and swallow the chips on a row.
      const [was, now] = [r[0], orig].map((c) => { const x = parse(c); return x ? lstar(over(x, base)) : lstar(base); });
      return mix(mapped, P.fg, Math.min(0.2, Math.max(0.05, Math.abs(now - was) / 50)));
    }
    return mapped;
  }

  // And if it didn't change it, neither do we. What's behind it may be another
  // color now, and judged against that it could flip: all the reactions under a
  // Discord message did whenever the pointer crossed it.
  function steady(el, key, orig, out, fits, behind) {
    let rest = restColors.get(el);
    if (!stateMode) {
      if (hovered.has(el) || el === focused) return out;
      if (!rest) restColors.set(el, (rest = {}));
      rest[key] = [orig, out, P, behind];
      return out;
    }
    const r = rest?.[key];
    if (r && r[2] !== P && !hovered.has(el) && el !== focused) rest[key] = [orig, out, P, behind]; // the theme changed meanwhile
    return r && r[0] === orig && r[2] === P && fits(r[1], r[3]) ? r[1] : out;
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
    if (same(flat, parent.orig)) return parent.mapped; // not meant to be seen
    const mapped = mapBg(flat, neutral);
    // Visibly different from what's behind it but landed on the same color:
    // step up so the chip/card doesn't vanish into its parent.
    if (same(mapped, parent.mapped) && Math.abs(lstar(flat) - lstar(parent.orig)) >= 1) return stepUp(mapped);
    // One that stands out more than what it's on keeps doing so, or a poll's
    // filled part turns darker than the empty one.
    if (!isChromatic(mapped, BG_CHROMA) && !isChromatic(parent.orig, BG_CHROMA) && !parent.image) {
      const ahead = (c, b, from) => Math.abs(lstar(c) - lstar(from)) - Math.abs(lstar(b) - lstar(from));
      if (ahead(flat, parent.orig, base) >= 1 && ahead(mapped, parent.mapped, P.bg) < 1) {
        const more = mix(parent.mapped, P.fg, 0.12);
        return contrast(P.fg, more) >= 3.5 ? more : parent.mapped;
      }
    }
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

  // Except red and green, see-through or pale: those say removed/added (diffs)
  // or failed/passed. Returns how strongly to tint, or 0.
  // Colors someone picked always say something.
  function signal(c, own) {
    const { h, l } = hsl(c), d = chroma(c);
    if (!own && !(h < 12 || h > 345 || (h > 100 && h < 160))) return 0;
    if (c.a < TRANSLUCENT ? d < 0.3 : c.a < 1 || l < 0.78 || d < 0.05) return 0;
    return Math.min(0.4, Math.max(own ? 0.18 : 0.15, c.a < 1 ? c.a : d * (own ? 2.5 : 1.5)));
  }

  // What to write for a background, given what's behind it.
  function mapLayer(c, parent, state = (x) => x, own = false) {
    const flat = over(c, parent.orig), t = signal(c, own);
    if (own && (t || (c.a >= TRANSLUCENT && isChromatic(flat, BG_CHROMA)))) {
      if (!t) return { ...state(tonePicked(flat, parent.orig, parent.mapped)), a: c.a };
      // A pale one is a faint layer of its full color.
      const low = Math.min(c.r, c.g, c.b), full = (x) => Math.round((x - low) / chroma(c));
      const hue = state(tone(chroma(c) < 0.3 ? { r: full(c.r), g: full(c.g), b: full(c.b), a: 1 } : { ...c, a: 1 }, parent.mapped, 1.5) || c);
      return c.a < 1 ? { ...hue, a: t } : mix(parent.mapped, hue, t);
    }
    if (!t) return surfaceOut(state(mapSurface(flat, parent, c.a < TRANSLUCENT)), c.a, flat, parent.mapped);
    const hue = state(nearestHue(c));
    return c.a < 1 ? { ...hue, a: t } : mix(parent.mapped, hue, t);
  }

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

  // ---------- icons that are images ----------
  // Small see-through images in one tone (icons), or with one dark or light
  // tone besides their colors (logos with lettering), are repainted.
  // An <img> we may read is read as it is, without any request. Backgrounds
  // from the page's own server are only read from the browser's cache: some
  // images may be asked for once (captchas), and a redirect could lead to
  // another server.
  // Reading one from another server takes a new request that names this site,
  // so that only happens if the user turned it on (crossIcons, in the
  // popup). No request carries the page's address.
  const ICON_MAX = 1024;           // pixels of the image file, per side
  const ICON_AREA = 512 * 1024;    // and in all
  const PAINT_MAX = 768;           // pixels per side of a repainted copy
  const ICONS = 300;               // images looked at per page
  const PARTS = 200;               // icons looked at in one shared file
  const LOADING = 6;               // at the same time
  const ICON_BYTES = 32 * 1024 ** 2; // kept: images and repainted copies, as files and decoded
  const FILE_MAX = 256 * 1024;     // bytes, of an image file
  const URL_MAX = 64 * 1024;       // characters, of a data: URL: the page's, or ours (each color rule has its own copy)
  // Past any of these limits an image keeps its own colors.
  const icons = new Map();    // url (or 'img ' + url) -> { img, ink, mixed, painted, waiting }
  const refused = new Set();  // servers that don't let us read their images
  const queue = [];           // loads waiting for their turn
  let loading = 0;
  let iconBytes = 0, fileBytes = 0; // in all, and the files' part
  let crossIcons = false;
  let noDataImages = false;   // the page's security policy forbids them

  function icon(url, el, shown = false) { // shown: as el's own picture, not its background
    if (url.length > URL_MAX) return null;
    const data = url.startsWith('data:');
    if (!data && !URL.canParse(url, location.href)) return null;
    const host = data ? '' : new URL(url, location.href).origin;
    const cross = !data && host !== location.origin;
    const direct = shown && (!cross || el.crossOrigin !== null);
    if (cross && !crossIcons && !direct) return null;
    const key = direct ? 'img ' + url : url;
    let e = icons.get(key);
    if (!e) {
      if ((!direct && refused.has(host)) || icons.size >= ICONS || !(data ? url.startsWith('data:image/') : /\.(png|svg|gif|webp)([?#]|$)/i.test(url))) return null;
      icons.set(key, e = { waiting: new Set(), painted: new Map(), parts: new Map(), svg: /^data:image\/svg|\.svg([?#]|$)/i.test(url) });
      let tries = 0;
      const finish = () => {
        const { waiting } = e;
        e.waiting = null;
        loading--;
        if (e.ink || e.img) waiting.forEach((n) => n.isConnected && schedule(n));
        loadNext();
      };
      const load = direct ? () => {
        setTimeout(() => {
          const img = [...e.waiting].find((n) => n.currentSrc === url && n.complete && n.naturalWidth);
          if (img) measure(e, img, false); else icons.delete(key); // it shows something else by now
          finish();
        });
        return true;
      } : () => {
        // Turned off, or refused, while waiting: try again if that changes.
        if (cross && (!crossIcons || refused.has(host))) { icons.delete(url); return false; }
        const img = new Image();
        const stop = new AbortController();
        let over = false;
        const done = (ok, err) => {
          if (over) return;
          over = true;
          clearTimeout(timer);
          if (!ok && !data && !cross && ++tries < 4) {
            // Not in the cache: the page may still be loading it itself.
            loading--;
            setTimeout(() => { queue.push(load); loadNext(); }, 250 * 4 ** tries);
            return loadNext();
          }
          if (ok) measure(e, img, true);
          else if (cross && err?.name === 'TypeError') refused.add(host); // not a missing or big file
          finish();
        };
        const timer = setTimeout(() => { done(false); stop.abort(); img.src = ''; }, 10000);
        img.onload = () => done(true);
        img.onerror = () => done(false);
        if (data) img.src = url;
        else readImage(url, cross, stop.signal).then((src) => { if (!over) img.src = src; }).catch((err) => done(false, err));
        return true;
      };
      queue.push(load);
      loadNext();
    }
    e.waiting?.add(el);
    return e.ink || e.img ? e : null;
  }

  // An image file as a data: URL, so that showing it makes no request.
  async function readImage(url, cross, signal) {
    const r = await fetch(url, {
      signal, referrerPolicy: 'no-referrer', cache: 'force-cache',
      ...(cross ? { mode: 'cors', credentials: 'omit' } : { mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'only-if-cached' }),
    });
    if (!r.ok || +r.headers.get('content-length') > FILE_MAX) { r.body?.cancel(); throw Error('no image'); }
    // The stated size can be missing or wrong.
    const parts = [];
    let bytes = 0;
    const reader = r.body.getReader(); // Firefox has no for-await here
    for (let part; !(part = await reader.read()).done;) {
      bytes += part.value.length;
      if (bytes > FILE_MAX) { reader.cancel(); throw Error('too large'); }
      parts.push(part.value);
    }
    const blob = new Blob(parts, { type: r.headers.get('content-type') || '' });
    return new Promise((ok, no) => {
      const f = new FileReader();
      f.onload = () => ok(f.result);
      f.onerror = no;
      f.readAsDataURL(blob);
    });
  }

  function loadNext() {
    while (loading < LOADING && queue.length) if (queue.shift()()) loading++;
  }

  // Forgets an image's repainted copies.
  function dropPainted(e) {
    for (const x of [e, ...e.parts.values()]) {
      for (const v of x?.painted.values() || []) iconBytes -= v?.cost || 0;
      x?.painted.clear();
    }
  }

  function measure(e, img, keep) {
    const { naturalWidth: w, naturalHeight: h } = img, cost = w * h * 4 + img.src.length;
    if (!w || !h || w > ICON_MAX || h > ICON_MAX || w * h > ICON_AREA 
      || (keep && (iconBytes + cost > ICON_BYTES || fileBytes + cost > ICON_BYTES * 0.75))) return; // leaves room for the copies
    try {
      const seeThrough = judge(e, img);
      if (!keep || !seeThrough) return; // the page's own element is drawn from
      e.img = img; // also without a tone: it can hold several icons, see cutOut
      iconBytes += cost;
      fileBytes += cost;
    } catch {} // not ours to read
  }

  // An SVG without a size of its own says it's 300 wide or 150 high. Firefox then
  // draws it in the middle of 300x150, and all of that would be squeezed in.
  function drawWhole(x, e, img, w, h) {
    const { naturalWidth: nw, naturalHeight: nh } = img;
    // Without a size and not wider than 2:1, Firefox reports 300 wide, but draws
    // it at 150 high and stretches that: take the drawing's own strip.
    if (!chrome.dom && e.svg && nw === 300 && nh > 150 && sizeless(img.src)) {
      const sw = 150 * nw / nh;
      return x.drawImage(img, (300 - sw) / 2, 0, sw, 150, 0, 0, w, h);
    }
    if (e.svg && (nw === 300 && nh < 150 || nh === 150 && nw < 300)) {
      const c = new OffscreenCanvas(300, 150).getContext('2d', { willReadFrequently: true });
      c.drawImage(img, 0, 0);
      const outside = nh < 150 ? [0, nh, 300, 150 - nh] : [nw, 0, 300 - nw, 150];
      if (c.getImageData(...outside).data.some((v, i) => i % 4 === 3 && v)) return x.drawImage(img, (300 - nw) / 2, (150 - nh) / 2, nw, nh, 0, 0, w, h);
    }
    x.drawImage(img, 0, 0, w, h);
  }

  function sizeless(src) {
    try {
      const [head, body] = src.split(/,(.*)/s);
      const text = head.endsWith(';base64') ? atob(body) : decodeURIComponent(body);
      const svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
      return ['width', 'height'].every((a) => !/^\s*[\d.]+(px)?\s*$/.test(svg.getAttribute(a) || ''));
    } catch { return false; } // the page's own <img>, not a data: URL
  }

  // Sets e.ink, the tone to repaint, if this part of an image is an icon or
  // logo. Returns false if it's (nearly) without see-through parts.
  function judge(e, img, part) {
    const [left, top, w, h] = part || [0, 0, img.naturalWidth, img.naturalHeight];
    // Looked at in a small copy, but not so small that thin letters fade.
    const s = Math.min(160, Math.max(32, w, h)) / Math.max(w, h);
    const sw = Math.ceil(w * s), sh = Math.ceil(h * s);
    const x = new OffscreenCanvas(sw, sh).getContext('2d', { willReadFrequently: true });
    // A 2x <img> gives its size in CSS pixels, but is cut in its file's pixels.
    if (part) x.drawImage(img, left, top, w, h, 0, 0, sw, sh);
    else drawWhole(x, e, img, sw, sh);
    const d = x.getImageData(0, 0, sw, sh).data;
    let clearPx = 0;
    const all = [], grey = [], faint = [];
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 25) clearPx++;
      if (d[i + 3] < 50) continue; // too clear to tell its color
      const p = { r: d[i], g: d[i + 1], b: d[i + 2], a: 1 };
      if (d[i + 3] < 200) { faint.push(p); continue; }
      all.push(p);
      if (!isChromatic(p)) grey.push(p);
    }
    // Give or take a few pixels where two colors blend.
    const oneTone = (ps) => {
      const l = ps.map(lstar).sort((a, b) => a - b), cut = Math.floor(l.length * 0.03);
      return l.length > 0 && l[l.length - 1 - cut] - l[cut] < 35;
    };
    // Black next to navy is close in tone, but still lettering and a color.
    const share = grey.length / all.length;
    e.mixed = !oneTone(all) || (share > 0.2 && share < 0.8);
    const seeThrough = clearPx > sw * sh * 0.1;
    // Round photos are see-through in the corners only (21%).
    if (!seeThrough || (e.mixed && clearPx <= sw * sh * 0.25)) return seeThrough;
    if (e.mixed && !(share > 0.2 && oneTone(grey))) return true;
    const ink = average(e.mixed ? grey : all);
    // Red and blue can be equally dark, and still are two colors.
    const hue = hsl(ink).h, off = (p) => { const d = Math.abs(hsl(p).h - hue); return Math.min(d, 360 - d) > 40; };
    if (!e.mixed && share < 0.8 && all.filter((p) => isChromatic(p) && off(p)).length > all.length * 0.1) return true;
    if (e.mixed || share >= 0.8 || isChromatic(ink)) e.ink = ink; // navy and red aren't grey
    // Thin icons are only faint in the small copy, but can have another color.
    const seen = [...all, ...faint];
    e.plain = !e.mixed && oneTone(seen) && (seen.every((p) => !isChromatic(p)) || seen.every((p) => isChromatic(p) && !off(p)));
    return true;
  }

  // Many icons in one file: the part of the image an element shows, as
  // [x, y, width, height] in the image's own pixels. Null if it shows all of
  // it, or if that can't be told.
  function shownPart(cs, img, density) {
    const { naturalWidth: nw, naturalHeight: nh } = img;
    const size = oneValue(cs.backgroundSize), [bw, bh] = size.split(' '), px = (v) => (/^-?[\d.]+px$/.test(v) ? parseFloat(v) : NaN);
    let w = nw / density, h = nh / density;
    if (size !== 'auto' && size !== 'auto auto') {
      const sw = px(bw), sh = px(bh);
      w = sw || (sh * nw) / nh; h = sh || (sw * nh) / nw;
    }
    // The box the image is placed in: without borders, with padding.
    const box = ['width', 'height'].map((side, i) => {
      const [a, b] = i ? ['top', 'bottom'] : ['left', 'right'], n = (p) => parseFloat(cs[p]) || 0;
      return n(side) + (cs.boxSizing === 'border-box' ? -n(`border-${a}-width`) - n(`border-${b}-width`) : n(`padding-${a}`) + n(`padding-${b}`));
    });
    const at = oneValue(cs.backgroundPosition).split(' ').map((v, i) => (/^[\d.]+%$/.test(v) ? (box[i] - [w, h][i]) * parseFloat(v) / 100 : px(v)));
    const x = Math.max(0, -at[0]), y = Math.max(0, -at[1]);
    const pw = Math.min(w, box[0] - at[0]) - x, ph = Math.min(h, box[1] - at[1]) - y;
    if (at.length !== 2 || !(pw >= 1 && ph >= 1) || (pw > w - 1 && ph > h - 1)) return null;
    const part = [x * nw / w, y * nh / h, pw * nw / w, ph * nh / h].map(Math.round);
    return part[2] && part[3] ? part : null;
  }

  // That part as an icon of its own, or null if it isn't one. Its repainted
  // copy is the whole file with only this part changed, so that nothing goes
  // missing if the page then shows another part of it.
  function cutOut(e, part) {
    const key = part.join();
    if (!e.parts.has(key)) {
      if (e.parts.size >= PARTS) return null;
      const p = { part, img: e.img, svg: e.svg, painted: new Map() };
      judge(p, e.img, part);
      e.parts.set(key, p.ink ? p : null);
    }
    return e.parts.get(key);
  }

  // The icon in another color, as a CSS image, or null if there's no room left.
  // SVGs are drawn larger, to stay sharp, and big files smaller. An <img> gives
  // its size in CSS pixels, so its file can have more.
  function repaint(e, color, density = 1, img = e.img) {
    const key = css(color, 1);
    if (!e.painted.has(key)) {
      let n = e.part ? (e.svg ? Math.min(3, Math.ceil(devicePixelRatio)) : 1)
        : Math.min(e.svg ? 3 : e.img ? 1 : Math.ceil(devicePixelRatio), PAINT_MAX / Math.max(img.naturalWidth, img.naturalHeight)), url;
      // On screen, each copy is a whole image again.
      const decoded = () => img.naturalWidth * img.naturalHeight * n * n * 4;
      if (iconBytes + decoded() > ICON_BYTES) return null;
      try {
        url = draw(e, img, color, n);
        if (url.length > URL_MAX && (!e.part || n > 1)) url = draw(e, img, color, n = e.part ? 1 : n / 2);
      } catch { return null; } // not ours to read after all
      const fits = url.length <= URL_MAX, cost = url.length + decoded();
      if (fits && iconBytes + cost > ICON_BYTES) return null;
      e.painted.set(key, fits ? { url, n, cost } : null);
      if (fits) iconBytes += cost;
    }
    const p = e.painted.get(key);
    if (!p) return null;
    return p.n * density === 1 ? p.url : `image-set(${p.url} ${p.n * density}x)`;
  }

  function draw(e, img, color, k) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = cv.getContext('2d');
    drawWhole(x, e, img, cv.width, cv.height);
    const [left, top, w, h] = e.part ? e.part.map((v) => Math.round(v * k)) : [0, 0, cv.width, cv.height];
    if (e.mixed) {
      const id = x.getImageData(left, top, w, h), d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] && !isChromatic({ r: d[i], g: d[i + 1], b: d[i + 2] })) { d[i] = color.r; d[i + 1] = color.g; d[i + 2] = color.b; }
      }
      x.putImageData(id, left, top);
    } else {
      x.globalCompositeOperation = 'source-atop';
      x.fillStyle = css(color, 1);
      x.fillRect(left, top, w, h);
    }
    return `url("${cv.toDataURL()}")`;
  }

  // The color an icon should get, or null to leave it alone.
  function iconColor(ink, bg) {
    if (bg.image || contrast(ink, bg.orig) < 1.5) return null; // on a picture we may not know about
    if (isChromatic(ink) && contrast(ink, bg.mapped) >= 2.5) return null;
    return mapFg(ink, bg.orig, bg.mapped);
  }

  // Elements to look at again when the window's size changes.
  const resizeSeen = new WeakSet(), resizeRefs = [];
  function redoOnResize(el) {
    if (resizeSeen.has(el)) return;
    resizeSeen.add(el);
    if (resizeRefs.length >= 2000) for (const ref of resizeRefs.splice(0, 1000)) resizeSeen.delete(ref.deref()); // the oldest
    resizeRefs.push(new WeakRef(el));
  }
  let resizeTimer = 0;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      for (const ref of resizeRefs.splice(0)) {
        const el = ref.deref();
        if (!el) continue;
        resizeSeen.delete(el); // it signs up again if it still needs to
        if (el.isConnected) schedule(el);
      }
    }, 200);
  }

  const smallBox = (w, h) => w > 0 && w <= 240 && h <= 80;
  const size = (cs) => [parseFloat(cs.width) || 0, parseFloat(cs.height) || 0];
  const boxSize = (cs) => cs.boxSizing === 'border-box' ? size(cs) : [['Left', 'Right'], ['Top', 'Bottom']].map((sides, i) => sides.reduce((n, k) => n + (parseFloat(cs['padding' + k]) || 0), size(cs)[i]));
  const MASKED = (cs) => /url\(/.test(cs.maskImage) && smallBox(...size(cs));

  // A small window onto a huge picture with all of a site's icons (Google Docs):
  // the element is as big as the picture, and its parent cuts off the rest.
  const smallWindow = (el, cs) => [cs, up(el) && getComputedStyle(up(el))].some((c) => {
    const [w, h] = c ? size(c) : [0, 0];
    return w > 0 && h > 0 && w <= 28 && h <= 28 && /hidden|clip/.test(c.overflow);
  });
  // Dark on light becomes light on dark, or the other way around.
  const flips = (bg) => !bg.image && (lstar(bg.orig) > 50) !== (lstar(bg.mapped) > 50);

  // Some browsers repeat a value for each layer of a background.
  const oneValue = (v) => { const all = v.split(', '); return all.every((x) => x === all[0]) ? all[0] : v; };

  // An element's background image, without the see-through gradient some sites
  // put over it (an old trick to keep SVGs from browsers that can't show them).
  function picture(cs) {
    const m = cs.backgroundImage.match(/^linear-gradient\((?:rgba\(0, 0, 0, 0\)(?:, )?)+\), ((?:url|image-set)\(.*)$/);
    return m && ![cs.backgroundPosition, cs.backgroundSize, cs.backgroundRepeat].some((v) => oneValue(v).includes(',')) ? m[1] : cs.backgroundImage;
  }

  // A replacement for an element's background-image if that is an icon.
  function planIcon(cs, el, bg) {
    const image = picture(cs);
    if (noDataImages || !image.includes('url(')) return null;
    if (['data-name', 'aria-label', 'title'].some((a) => EMOJI.test(el.getAttribute(a) || ''))) return null;
    const m = [...image.matchAll(/url\("([^"]+)"\)(?:\s+([\d.]+)(?:dppx|x))?/g)];
    const set = image.startsWith('image-set(');
    if (!m.length || (m.length > 1 && !set) || image.includes('gradient')) return null;
    // image-set: the one the browser shows on this screen.
    const byDensity = m.map((x) => [x[1], +(x[2] || 1)]).sort((a, b) => a[1] - b[1]);
    const [url, density] = byDensity.find((x) => x[1] >= devicePixelRatio) || byDensity.at(-1);
    const [w, h] = size(cs);
    if (!url.startsWith('data:')) {
      if (!smallBox(w, h)) return null; // don't fetch photos twice
      // The browser hasn't loaded it yet. A narrower window may show it.
      if (!el.checkVisibility()) { redoOnResize(el); return null; }
    }
    const e = icon(url, el);
    if (!e) return null;
    // Repeated images are patterns, unless there's only room for one.
    if (!/no-repeat/.test(cs.backgroundRepeat) && (w > e.img.naturalWidth * 1.5 || h > e.img.naturalHeight * 1.5)) return null;
    // A repainted copy has a size of its own, so one without can't stand in
    // where the background's size is left to the image.
    if (e.svg && /^auto/.test(oneValue(cs.backgroundSize)) && sizeless(e.img.src)) return null;
    const part = shownPart(cs, e.img, density);
    // All in one color: repaint the whole file, so that an animation going
    // through its icons never shows an old color.
    const shown = part && !(e.plain && e.ink) ? cutOut(e, part) : e;
    const color = shown?.ink && iconColor(shown.ink, bg);
    const copy = color && repaint(shown, color, density);
    return copy && ['background-image', copy];
  }

  const EMOJI = /^(?=.*(?:\p{Regional_Indicator}|\p{Emoji_Presentation}|\ufe0f))(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\s)+$/u;
  // Shops blend white photo backgrounds into a white tile. On one we made dark,
  // the whole photo turns black (and the other way around on a light theme).
  // The blending can be on the photo, on a box around it, or on an empty layer
  // over it: that last one has to keep its color.
  const badBlend = (cs, bg) => cs.mixBlendMode !== 'normal' && flips(bg)
    && (lstar(bg.mapped) > 50 ? /screen|lighten|color-dodge/ : /multiply|darken|color-burn/).test(cs.mixBlendMode);

  // Text over a photo or video that's an element of its own (a banner). It isn't
  // recolored, so everything see-through on top of it keeps its colors as well.
  // Found through the box around both, which is no bigger than the picture.
  const photoIn = new WeakMap(); // box -> its picture
  const fitsPhoto = (box, pic) => box.width <= pic.width + 8 && box.height <= pic.height + 8;
  function notePhoto(el) {
    const r = boxOf.call(el);
    if (r.width < 150 || r.height < 80) return null;
    const cs = getComputedStyle(el);
    // Other images may have see-through parts that the page's color shows through.
    if (el.localName === 'img' && cs.objectFit !== 'cover' && !/\.(jpe?g|avif)\b/i.test(el.currentSrc || el.src)) return null;
    if (cs.visibility !== 'visible' || cs.opacity < 0.5 || cs.mixBlendMode !== 'normal') return null;
    let box = null;
    for (let p = up(el), i = 0; p && i < 12 && p !== document.body && p !== document.documentElement; p = up(p), i++) {
      const b = boxOf.call(p);
      if (!fitsPhoto(b, r)) break;
      if (b.width && b.height) box = p;
    }
    if (!box?.textContent.trim() || photoIn.get(box) === el) return null;
    photoIn.set(box, el);
    return box;
  }
  // Asked each time: a caption that comes later makes the box bigger than its picture.
  const hasPhoto = (el) => { const p = photoIn.get(el); return !!p?.isConnected && el.contains(p) && fitsPhoto(boxOf.call(el), boxOf.call(p)); };
  // One that gets its size or address later.
  let photosLoaded = new Set();
  function onPhotoLoad({ target: el }) {
    if (el.localName !== 'img' && el.localName !== 'video') return;
    if (!photosLoaded.size) requestAnimationFrame(() => {
      const els = photosLoaded;
      photosLoaded = new Set();
      if (!off && chrome.runtime?.id) for (const x of els) { const box = x.isConnected && notePhoto(x); if (box) schedule(box); }
    });
    photosLoaded.add(el);
  }

  function planImage(el, out) {
    const cs = getComputedStyle(el), bg = parentEff(el);
    if (badBlend(cs, bg)) return out.push([el, [['mix-blend-mode', 'normal']], []]);
    if (bg.photo) return;
    const back = planIcon(cs, el, bg); // a blank image with an icon behind it
    if (back) return out.push([el, [back], []]);
    if (cs.filter !== 'none') return; // the site adjusts it itself
    if (!el.complete || !el.naturalWidth || el.width > 400 || el.height > 200) return;
    if (el.naturalWidth > ICON_MAX || el.naturalHeight > ICON_MAX || el.naturalWidth * el.naturalHeight > ICON_AREA) return;
    const e = icon(el.currentSrc, el, true);
    if (!e?.ink || contrast(e.ink, bg.mapped) >= 2.5 || contrast(e.ink, bg.orig) < 3) return;
    if (!e.mixed) {
      if (!isChromatic(e.ink)) out.push([el, [['filter', 'invert(1)']], []]);
    } else if (!noDataImages && !EMOJI.test(el.alt)) { // a flag isn't a logo with lettering
      // An SVG without a size of its own reports 300 or 150, but is shown as big
      // as there's room for. A copy has a size, so give it that one.
      const sizeless = e.svg && el.width && (el.naturalWidth === 300 || el.naturalHeight === 150);
      if (sizeless) redoOnResize(el);
      const img = e.img || el;
      const image = repaint(e, mapFg(e.ink, bg.orig, bg.mapped), img.naturalWidth / (sizeless ? el.width : el.naturalWidth), img);
      if (image) out.push([el, [['content', image]], []]);
    }
  }

  // Page-colored shapes in an icon that also has other solid shapes are its
  // backing or a cut-out (the white triangle on a red play button): they take
  // the new page color. On their own (a white heart on a photo) they're the icon.
  const solidShape = new WeakMap(); // svg or symbol -> its first solid shape and that one's colors
  const undecided = new Map();      // svg -> page-colored writes seen before a solid shape, in this pass

  function covers(a, b) {
    noteSize(b);
    const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
    return y.width > 0 && x.left <= y.left && x.top <= y.top && x.right >= y.right && x.bottom >= y.bottom;
  }

  // A chart, map or picture, not an icon: its colors tell things apart.
  function isDrawing(el) {
    noteSize(el);
    const r = (el.ownerSVGElement || el).getBoundingClientRect();
    return r.width >= 160 && r.height >= 100;
  }

  // The color of the sheet behind a dialog. If it's fading in, the final one.
  function backdropColor(el) {
    const now = getComputedStyle(el, '::backdrop').backgroundColor;
    for (const { effect } of el.getAnimations({ subtree: true })) {
      if (effect?.target !== el || effect.pseudoElement !== '::backdrop') continue;
      const c = parse(effect.getKeyframes().findLast((k) => k.backgroundColor)?.backgroundColor || '');
      if (c) return c;
    }
    return parse(now);
  }

  // Background, borders and shadow of an element or its ::before/::after, added
  // to `writes`. Returns what's then behind its text. own: parses a color of it.
  function planBox(el, cs, bg, behind, own, writes, state, empty = () => !el.firstElementChild && !el.textContent.trim(), box = () => { const r = boxOf.call(el); return [r.width, r.height]; }) {
    const small = () => { noteSize(el); const [a, b] = box().sort((x, y) => x - y); return a >= 3 && a <= 10 && b <= 48; };
    let eff = behind, sites = null;
    if (behind.photo && !(bg?.a >= TRANSLUCENT)) return behind;
    if (badBlend(cs, behind)) {
      if (bg && empty()) return behind;
      writes.push(['mix-blend-mode', 'normal']);
    }
    // A small bar or dot with nothing in it (unread, online) is a sign, not a surface.
    const mark = bg && el.localName !== 'hr' && !isChromatic(bg) && contrast(over(bg, eff.orig), eff.orig) >= 7 && small() && empty();
    if (bg && (MASKED(cs) || (cs.maskImage.includes('url(') && smallWindow(el, cs)))) {
      // An icon cut out of its background color.
      writes.push(['background-color', css(mapFg(bg, eff.orig, eff.mapped), bg.a)]);
    } else if (bg) {
      let o = mark ? mapFg(bg, eff.orig, eff.mapped) : mapLayer(bg, eff, state, picksLayer(el, bg, cs.backgroundColor));
      if (state && !mark && bg.a < 1) o = steady(el, 'layer', cs.backgroundColor, o, (_, was) => Math.abs(lstar(was) - lstar(eff.mapped)) < 12, eff.mapped);
      writes.push(['background-color', css(o)]);
      eff = { orig: over(bg, eff.orig), mapped: over(o, eff.mapped) };
    }
    const image = cs.backgroundImage === 'none' ? '' : picture(cs);
    if (image.includes('gradient')) {
      const mine = picksOwn(el, 'backgroundImage', ''), before = eff; // a role in two colors
      const map = (c) => (mine && c.a >= TRANSLUCENT && isChromatic(c) ? (cs.webkitBackgroundClip === 'text' ? mapPicked : tonePicked)({ ...c, a: 1 }, before.orig, before.mapped) : mapStop(c));
      writes.push(['background-image', mapGradient(cs.backgroundImage, map)]);
      // Text sits on the gradient, so judge it against the gradient's
      // average color (white on a blue-purple button), not the page.
      const stops = [...cs.backgroundImage.matchAll(COLOR_TOKEN)].map((m) => parse(m[0])).filter(Boolean);
      if (stops.length) {
        eff = {
          orig: average(stops.map((c) => over(c, eff.orig))),
          mapped: average(stops.map((c) => over({ ...map(c), a: c.a }, eff.mapped))),
        };
      }
    } else if (image.includes('url(')) {
      // A photo or picture behind text: it isn't recolored, so text the site
      // made readable against the picture (white on a dark hero) has to keep
      // its own color. Marked here, decided per element in plan.
      const w = planIcon(cs, el, eff);
      if (w) writes.push(w); else eff = { ...eff, image: true };
    }
    if (cs.borderWidth !== '0px') for (const [prop, wProp, cProp] of BORDERS) {
      let c = cs[wProp] !== '0px' && own(cs[cProp]);
      if (c && state) c = inherited(el, prop, c);
      if (c && isChromatic({ ...c, a: 1 }) && picksOwn(el, prop, cs[cProp])) writes.push([prop, css(over({ ...tonePicked({ ...c, a: 1 }, eff.orig, eff.mapped), a: c.a }, eff.mapped), 1)]);
      else if (c) writes.push([prop, css(mapBorder(c, eff.orig, eff.mapped), 1)]);
      if (c && state) (sites ||= {})[prop] = c;
    }
    if (cs.boxShadow !== 'none') writes.push(['box-shadow', mapShadow(cs.boxShadow, eff)]);
    if (sites) siteBorders.set(el, sites);
    return eff;
  }

  // Read phase: decide what to write, without touching the DOM.
  function plan(el, out) {
    if (el.tagName === 'IMG') return planImage(el, out);
    if (el.tagName === 'CANVAS') return planCanvas(el, out);
    if (SKIP.has(el.tagName)) return;
    const cs = getComputedStyle(el);
    const writes = [];
    const parent = parentEff(el);

    if (el instanceof SVGElement) {
      if (SVG_SHAPES.has(el.localName)) {
        // Colors inside a mask are transparency, not paint.
        if (el.closest('mask,clipPath')) return;
        const siteColor = siteValue(el, 'color', cs.color);
        noteSite(el, 'color', siteColor, cs.color);
        if (parent.photo) return;
        // An icon with its own text color. An inherited one follows its parent.
        if (/^(svg|use|g)$/.test(el.localName) && siteColor !== siteVals.get(up(el))?.color) {
          const c = parse(siteColor);
          if (c) writes.push(['color', css(steady(el, 'text', siteColor, mapFg(c, parent.orig, parent.mapped), (x) => contrast(x, parent.mapped) >= 3), 1)]);
        }
        const inDefs = el.closest('defs,symbol');
        const svg = el.closest('symbol') || el.ownerSVGElement || el;
        for (const prop of ['fill', 'stroke']) {
          // currentColor resolves to whatever color we gave an ancestor.
          const isCurrent = cs[prop] === cs.color;
          const site = isCurrent ? siteColor : siteValue(el, prop, cs[prop]);
          noteSite(el, prop, site, cs[prop]);
          const c = parse(site);
          if (!c) continue;
          // Shapes copied by <use> take currentColor and inherited colors from
          // the place they're used, so only colors of their own are mapped.
          const own = el.getAttribute(prop) || el.style[prop];
          if (inDefs && (own ? own.toLowerCase() === 'currentcolor' : isCurrent || cs[prop] === getComputedStyle(up(el))[prop])) continue;
          // Colored icon parts (logos, status dots) keep their hue; the
          // readability check is for text, and would grey them out.
          const flat = over(c, parent.orig);
          const pageColored = contrast(flat, parent.orig) < 1.3;
          let color = isChromatic(flat) ? (own && isDrawing(el) ? tonePicked(flat, parent.orig, parent.mapped) : nearestHue(flat)) : mapFg(c, parent.orig, parent.mapped), against = parent.mapped;
          const solid = solidShape.get(svg);
          const first = !solid?.el.isConnected || solid.el === el;
          // Drawn on top of another shape (a dark page's white play triangle):
          // it has to be readable on that one.
          if (!first && !isChromatic(flat) && contrast(color, solid.mapped) < 2.5 && contrast(flat, solid.orig) >= 2.5 && covers(solid.el, el)) {
            color = mapFg(c, solid.orig, solid.mapped);
            against = solid.mapped;
          }
          if (!pageColored) color = steady(el, prop, site, color, (x) => isChromatic(flat) || contrast(x, against) >= 3);
          const write = [prop, css(color, c.a)];
          writes.push(write);
          if (c.a <= 0.5 || /^(g|svg|use)$/.test(el.localName)) continue;
          if (pageColored) {
            const asPage = () => { write[1] = css(parent.mapped, c.a); };
            if (solid?.el.isConnected) asPage();
            else if (undecided.has(svg)) undecided.get(svg).push(asPage);
            else undecided.set(svg, [asPage]);
          } else {
            if (first) solidShape.set(svg, { el, orig: flat, mapped: color });
            undecided.get(svg)?.forEach((asPage) => asPage());
            undecided.delete(svg);
          }
        }
      }
      if (writes.length) out.push([el, writes, []]);
      return;
    }

    const isRoot = el === document.documentElement || el === document.body;
    const csColor = cs.color;
    const siteColor = held.has(el) ? siteVals.get(el).color : siteValue(el, 'color', csColor);
    noteSite(el, 'color', siteColor, csColor);
    // currentColor resolves to whatever color we gave an ancestor.
    const own = (raw) => parse(raw === csColor ? siteColor : raw);
    let bg = inherited(el, 'background-color', own(cs.backgroundColor)), behind = parent;
    siteBg.set(el, bg);
    if (isRoot) {
      // Paint the one the site paints: coloring both would make <body> cover
      // z-index:-1 layers.
      const other = parse(getComputedStyle(el === document.body ? document.documentElement : document.body || el).backgroundColor);
      if (bg || (el !== document.body && !other && !seeThrough)) writes.push(['background-color', css(P.bg, 1)]);
      bg = null;
      behind = { orig: base, mapped: P.bg };
    }
    let eff = planBox(el, cs, bg, behind, own, writes, (x) => stateful(el, 'bg', cs.backgroundColor, x));
    if (hasPhoto(el)) eff = { ...eff, image: true, photo: el };
    effBg.set(el, eff);

    const pseudo = [];
    if (el.localName === 'input' || el.localName === 'textarea') {
      const c = el.placeholder && parse(getComputedStyle(el, '::placeholder').color);
      if (c && !eff.photo) pseudo.push(['::placeholder', [['color', css(mapFg(c, eff.orig, eff.mapped), 1)]]]);
    }
    // The sheet over the page behind a dialog. Dark ones work on any theme.
    if ((el.popover || el.localName === 'dialog') && el.matches(':popover-open, :modal')) {
      const c = backdropColor(el);
      if (c && lstar(c) > 50) pseudo.push(['::backdrop', [['background-color', css(P.bg, c.a)]]]);
    }
    for (const ps of ['::before', '::after']) {
      const pc = getComputedStyle(el, ps);
      if (pc.content === 'none' || pc.content === 'normal') continue;
      // A badge/tooltip with its own background: its text is judged against
      // that, not the element's.
      const w = [], peff = planBox(el, pc, own(pc.backgroundColor), eff, own, w, undefined, () => /^"\s*"$/.test(pc.content), () => boxSize(pc));
      // Such a picture is too big to repaint, so the icon is flipped as it is.
      // On the element: in Google Docs, a filter on ::before isn't drawn.
      if (pc.content.startsWith('url(') && cs.filter === 'none' && pc.filter === 'none' && flips(peff)
        && !el.firstElementChild && !el.textContent.trim() && smallWindow(el, cs)) writes.push(['filter', 'invert(1) hue-rotate(180deg)']);
      // Inherited pseudo text only needs its own color on its own background.
      const pfg = own(pc.color);
      if (pfg && !peff.photo && (peff.orig !== eff.orig || pc.color !== csColor)) w.push(['color', css(mapFg(pfg, peff.orig, peff.mapped), 1)]);
      if (w.length) pseudo.push([ps, w]);
    }

    const fg = parse(siteColor);
    // On a picture, text the site made unreadable against the solid colors
    // underneath must be readable against the picture itself: keep it.
    const onPicture = fg && (eff.photo || (eff.image && contrast(over(fg, eff.orig), eff.orig) < 3));
    if (onPicture) writes.push(['color', siteColor]);
    else if (fg) writes.push(['color', css(steady(el, 'text', siteColor, stateful(el, 'fg', siteColor, (isPicked(el, siteColor) ? mapPicked : mapFg)(fg, eff.orig, eff.mapped)), (x) => contrast(x, eff.mapped) >= 3), 1)]);

    // Focus rings. The browser's own ring (auto) is visible on any color.
    const os = cs.outlineStyle;
    if (os !== 'none' && os !== 'auto' && cs.outlineWidth !== '0px') {
      const c = own(cs.outlineColor);
      // It's drawn outside the element. Strong rings stay strong, faint ones faint.
      const map = c && contrast(over(c, parent.orig), parent.orig) >= 3 ? mapFg : mapBorder;
      if (c) writes.push(['outline-color', css(map(c, parent.orig, parent.mapped), 1)]);
    }
    // Inherited from an ancestor we gave one, it says nothing about this element.
    const caret = parse(cs.caretColor === css(P.fg, 1) ? siteColor : cs.caretColor);
    if (caret) writes.push(['caret-color', css(P.fg, 1)]);
    planBars(el, cs, eff, writes, pseudo);
    if (writes.length || pseudo.length) out.push([el, writes, pseudo]);
  }

  // Colors are applied through generated rules and a data-owt attribute, not
  // as inline styles: pages read, copy and save their own elements, and would
  // take inline theme colors along. Inline writes also destroy the site's own
  // `background: var(--x)`, and break component frameworks that track their
  // inline styles (YouTube's watch page never finished loading).
  // Elements with identical colors share one rule (the id is per rule body,
  // not per element): a rule per element meant ~2,400 attribute rules on
  // YouTube and 800 ms of style recalculation per scroll. Real pages need
  // 30-90; past RULE_CAP the rest goes inline.
  // The rules sit in a cascade layer, because layered !important beats the
  // site's unlayered !important. A site's own layers come first and win, so
  // elements they force a color on get inline colors (see beatsUs). Declaring
  // our layer first takes a <style> in the page, and that makes React 18
  // rebuild the page and code using styleSheets[0] hit our sheet.
  const RULE_CAP = 500;
  const RULES_KEPT = 200;
  // Some elements can only have rules. When too many have piled up, a full pass
  // drops the unused ones; a page that really uses that many gets more room.
  let ruleMax = 2000;
  const rules = new Map();   // id -> rule texts
  const ruleIds = new Map(); // rule body -> id
  const pauseRules = new Map(); // transition list -> id, see pauseTransitions
  let sheet = null;          // adopted by the document and every shadow root
  let highlightSheet = null; // see paintEditors
  const editorRoots = new WeakSet([document]); // that need it
  let sheetDirty = false;
  let nextId = 0;

  function adopt(root) {
    if (!sheet) { sheet = new CSSStyleSheet(); setRules([]); }
    for (const s of [sheet, editorRoots.has(root) && highlightSheet]) {
      if (s && !root.adoptedStyleSheets.includes(s)) root.adoptedStyleSheets.push(s);
    }
  }
  // One layer block, extended in place: a new block per rule makes the browser
  // restyle the whole page each time.
  // The scrollbar has its own rule, which stays during a pass: Chromium lays out
  // the whole page again each time scrollbar-color is taken off or put back.
  let scrollbar = '';
  const setRules = (texts) => sheet.replaceSync(`@layer owt { :root:not(#_#_#_) { ${scrollbar} } ${chrome.dom ? 'body { scrollbar-color: auto; }' : ''} ${texts.join('\n')} }`);
  function setScrollbar(text) {
    if (scrollbar === text) return;
    scrollbar = text;
    sheet.cssRules[0].cssRules[0].style.cssText = text;
  }
  // In Chromium, any scrollbar-color switches off the scrollbars a site draws
  // itself (::-webkit-scrollbar) and brings back the wide ones, which moves
  // everything next to them. So there, only the page gets it from its root, and
  // the rest is decided per element (planBars).
  const drawsBars = (el) => {
    if (!el || getComputedStyle(el).scrollbarWidth !== 'auto') return false;
    const bar = getComputedStyle(el, '::-webkit-scrollbar');
    return bar.width !== 'auto' || bar.display === 'none';
  };
  const barColors = () => `${css(P.muted, 1)} ${css(P.bg, 1)}`;
  function planBars(el, cs, eff, writes, pseudo) {
    const isPage = el === document.documentElement || el === document.body;
    if (!chrome.dom || !(isPage || /auto|scroll/.test(cs.overflowX + cs.overflowY))) return;
    if (!drawsBars(el)) {
      if (!isPage && (cs.scrollbarColor === 'auto' || cs.scrollbarColor === barColors())) writes.push(['scrollbar-color', barColors()]);
      return;
    }
    if (cs.scrollbarColor !== 'auto' && cs.scrollbarColor !== barColors()) return; // the site's own, which wins
    if (el !== document.documentElement) writes.push(['scrollbar-color', 'auto']);
    for (const part of ['', '-track', '-track-piece', '-corner', '-thumb']) {
      const ps = '::-webkit-scrollbar' + part;
      if (parse(getComputedStyle(el, ps).backgroundColor)) pseudo.push([ps, [['background-color', css(part === '-thumb' ? P.muted : eff.mapped, 1)]]]);
    }
  }
  const addRule = (text) => { if (!sheetDirty) sheet.cssRules[0].insertRule(text, sheet.cssRules[0].cssRules.length); };
  // :not(#_#_#_) matches everything but lifts specificity to (3,1,0).
  const PAUSE = (id, list) => `[data-owt-nt="${id}"]:not(#_#_#_) { transition-property: ${list} !important; }`;

  // Chrome compares the inline styles around an editor with the computed ones
  // when lines are joined, and writes the difference into the text.
  const aroundEditor = new WeakSet();

  // Selectors that set a color with !important inside a cascade layer.
  let beatsUs = new WeakMap(); // document or shadow root -> those, as one selector
  const sheetsOf = (root) => [...root.styleSheets, ...root.adoptedStyleSheets].filter((s) => s !== sheet);
  const selectorsOf = (r) => r.selectorText.includes('&') ? [] : r.selectorText.split(/,(?![^(]*\))/).map((sel) => sel.replace(/::[\w-]+(\([^)]*\))?/g, '').trim() || '*');
  // What `read` finds in each stylesheet. Files are read once. Scripts add rules
  // to the page's own <style>s, also inside a layer where it doesn't show in the
  // count, so those are read again.
  function fromSheets(root, cache, read) { // cache: stylesheet -> [rule count, what was found]
    return sheetsOf(root).flatMap((s) => {
      try {
        const { length } = s.cssRules;
        if (!s.href || cache.get(s)?.[0] !== length) cache.set(s, [length, read(s.cssRules)]);
        return [cache.get(s)[1]];
      } catch { return []; } // another domain's
    });
  }
  const layeredIn = new WeakMap(), relatedIn = new WeakMap(); // caches for fromSheets
  const readLayered = (root) => fromSheets(root, layeredIn, (rules) => {
    const out = new Set();
    const visit = (rules, layered) => {
      for (const r of rules) {
        if (layered && r.selectorText && r.style.cssText.includes('!important') && [...r.style].some((p) => COLOR_PROP.test(p) && r.style.getPropertyPriority(p))) {
          for (const sel of selectorsOf(r)) out.add(sel);
        }
        // Style rules outside layers are the bulk of any site's CSS.
        if (layered || !(r instanceof CSSStyleRule)) { if (r.cssRules?.length) visit(r.cssRules, layered || r instanceof CSSLayerBlockRule); }
      }
    };
    visit(rules, false);
    return usable(out);
  }).flat();
  function usable(sels) {
    return [...sels].filter((sel) => { try { document.documentElement.matches(sel); return true; } catch { return false; } });
  }

  // How an element gets its colors: 'rule', 'rule if there is room' or inline.
  // Called while reading: isContentEditable is slow between writes.
  const COLOR_VAR = /(^|;)\s*(background|border[\w-]*|outline)\s*:[^;]*var\(/i;
  function styleMode(el) {
    const style = el.getAttribute('style') || '';
    if (COLOR_VAR.test(style)) return 'rule'; // writing inline would destroy it
    // Joining lines writes a background that comes from a rule into the text.
    if (el.isContentEditable) return 'inline';
    // An inline !important beats any rule.
    if (/!\s*important/.test(style)) return 'inline';
    if (el.localName.includes('-')) return 'rule';
    if (style && aroundEditor.has(el)) return 'inline';
    const root = el.getRootNode();
    if (!root.styleSheets) return 'room';
    if (!beatsUs.has(root)) beatsUs.set(root, readLayered(root).join(','));
    const sel = beatsUs.get(root);
    return sel && el.matches(sel) ? 'inline' : 'room';
  }

  // Returns false if that takes a new rule and there's no room for one.
  function writeRules(el, writes, pseudo, capped = false) {
    if (!writes.length && !pseudo.length) return true;
    const parts = [...(writes.length ? [['', writes]] : []), ...pseudo]
      .map(([ps, w]) => [ps, w.map(([p, v]) => `${p}: ${v} !important;`).join(' ')]);
    const body = parts.map(([ps, d]) => `${ps} { ${d} }`).join('');
    let id = ruleIds.get(body);
    if (!id) {
      if (capped && ruleIds.size >= RULE_CAP) return false;
      id = String(++nextId);
      ruleIds.set(body, id);
      const texts = parts.map(([ps, d]) => `[data-owt="${id}"]:not(#_#_#_)${ps} { ${d} }`);
      rules.set(id, texts);
      texts.forEach(addRule);
      if (ruleIds.size > ruleMax) schedule(null, 'full');
    }
    el.setAttribute('data-owt', id);
    return true;
  }

  function flushRules() {
    if (!sheetDirty) return;
    sheetDirty = false;
    setRules([...[...pauseRules].map(([list, id]) => PAUSE(id, list)), ...[...rules.values()].flat()]);
  }

  // Elements under root (including open shadow roots), parents first.
  // Inside a rich-text editor only the editor itself is styled; its text
  // inherits from it. Styles written on the content would be saved with the
  // user's document (mail, posts, wiki pages), and editors like ProseMirror
  // redraw nodes whose attributes change, which we'd restyle, forever.
  // Once the extension is turned off or updated, chrome.dom throws in open tabs.
  const shadowOf = (n) => n.shadowRoot || (SHADOW_HOST.test(n.localName)
    && (n.openOrClosedShadowRoot /* Firefox */ || (chrome.runtime?.id && chrome.dom?.openOrClosedShadowRoot(n)))) || null;
  const SHADOW_HOST = /-|^(article|aside|blockquote|body|div|footer|h[1-6]|header|main|nav|p|section|span)$/;
  function inEditor(n) {
    if (up(n)?.isContentEditable) return true;
    // Also non-editable parts of the document being edited (mentions, figures).
    if (editors.size) for (let p = up(n); p; p = up(p)) if (editors.has(p) && p.isContentEditable) return true;
    return false;
  }

  // Components whose script hasn't run. It gives them a shadow root without any mutation.
  const undefinedYet = new Set();
  function collect(root, els, seen) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let n = root.nodeType === 1 ? root : walker.nextNode(); n; n = walker.nextNode()) {
      if (seen.has(n)) continue;
      seen.add(n);
      if (inEditor(n)) { editorsDirty = true; if (n.style) clear(n); } // may have been themed before it became editable
      else if (n.style?.setProperty) els.push(n); // some XML-namespace elements have no style
      if (n.isContentEditable && !inEditor(n)) {
        // Those with a style of their own must switch to inline colors.
        if (!editors.has(n)) for (const a of chain(up(n))) {
          if (aroundEditor.has(a)) continue;
          aroundEditor.add(a);
          if (a.hasAttribute('data-owt') && a.hasAttribute('style')) schedule(a, 'single');
        }
        editors.add(n); editorsDirty = true;
      }
      const sr = shadowOf(n);
      if (!sr && n.localName.includes('-') && undefinedYet.size < 1000 && !n.matches(':defined')) undefinedYet.add(n);
      if (sr) {
        adopt(sr);
        watchRoot(sr);
        if (root.nodeType === 1 && root === document.documentElement || !cssAt.has(sr)) cssAt.set(sr, cssNow(sr));
        collect(sr, els, seen);
      }
    }
  }

  // Text the site or user colored inside an editor is repainted with the CSS
  // Custom Highlight API: it changes how ranges are drawn, not the content.
  const editors = new Set();
  let editorsDirty = false;
  let highlightNames = [];
  function paintEditors() {
    highlightNames.forEach((n) => CSS.highlights.delete(n));
    highlightNames = [];
    const groups = new Map(); // css -> ranges
    const roots = new Set([document]);
    for (const ed of editors) {
      if (!ed.isConnected || !ed.isContentEditable) { editors.delete(ed); continue; }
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
            const mapped = bg ? over(mapLayer(bg, eff), eff.mapped) : eff.mapped;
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
        roots.add(ed.getRootNode());
      }
    }
    if (!groups.size && !highlightSheet) return;
    let text = '';
    for (const [rule, ranges] of groups) {
      const name = `owt-${highlightNames.length}`;
      highlightNames.push(name);
      CSS.highlights.set(name, new Highlight(...ranges));
      text += `::highlight(${name}) { ${rule} }\n`;
    }
    highlightSheet ||= new CSSStyleSheet();
    highlightSheet.replaceSync(`@media screen { ${text} }`); // print in the site's colors
    for (const root of roots) { editorRoots.add(root); adopt(root); }
  }

  // Stops color transitions while colors are taken off and put back. The
  // site's other transitions must keep running: cancelling a fade-out means
  // its transitionend never comes, and a dialog waiting for it never closes.
  // Returns a function that gives the color transitions back.
  const NOT_COLORS = 'opacity, visibility, display, overlay, content-visibility, transform, translate, scale, rotate, perspective, offset-distance, '
    + 'width, height, min-width, min-height, max-width, max-height, block-size, inline-size, inset, top, right, bottom, left, margin, padding, gap, flex, '
    + 'grid-template-columns, grid-template-rows, font-size, font-weight, line-height, letter-spacing, border-width, border-radius, outline-width, outline-offset, '
    + 'clip-path, backdrop-filter, stroke-width, stroke-dasharray, stroke-dashoffset, background-position, background-size, object-position, z-index, d, r';
  function pauseTransitions(els) {
    onMutations(observer.takeRecords()); // we may be inside a script of the page that just changed something
    const paused = [];
    for (const el of els) {
      const cs = getComputedStyle(el);
      if (cs.transitionDuration === '0s' || !/[1-9]/.test(cs.transitionDuration)) continue;
      const img = el.tagName === 'IMG'; // logos are inverted with a filter
      const site = cs.transitionProperty;
      // Same length and order, because durations go by position.
      const list = /(^|, )all(,|$)/.test(site) ? NOT_COLORS + (img ? '' : ', filter')
        : site.split(', ').map((p) => (COLOR_PROP.test(p) || (img && p === 'filter') ? '--owt' : p)).join(', ');
      if (list !== site) paused.push([el, list]);
    }
    if (!paused.length) return () => {};
    for (const [el, list] of paused) {
      let id = pauseRules.get(list);
      if (!id) {
        if (pauseRules.size >= RULE_CAP) continue;
        id = String(pauseRules.size + 1);
        pauseRules.set(list, id);
        addRule(PAUSE(id, list));
      }
      el.setAttribute('data-owt-nt', id);
    }
    return () => {
      void document.documentElement.offsetWidth; // settle styles before transitions return
      for (const [el] of paused) el.removeAttribute('data-owt-nt');
    };
  }

  // roots: redo whole subtrees. singles: redo just those elements.
  // still: this is a hover/focus change (state colors are compared to rest).
  // full: the whole page, re-detecting the page's base color first.
  // Transitions are paused during every pass: clearing our color would
  // otherwise start the site's own transition, and the color read back
  // would be a step of that animation instead of the site's real color.
  let off = false; // turned off for this site while the page was open
  let printing = false;
  function processRoots(roots, { singles = [], still = false, full = false } = {}) {
    if (off || printing) return;
    const start = performance.now();
    adopt(document); // the page may have replaced its stylesheet list
    if (full) setScrollbar(chrome.dom && (drawsBars(document.documentElement) || (getComputedStyle(document.documentElement).scrollbarWidth === 'auto' && drawsBars(document.body))) ? '' : `scrollbar-color: ${barColors()} !important;`);
    const els = [];
    const seen = new Set();
    // Outer ones first: what's inside is judged against the background around it.
    const jobs = [...roots.map((el) => [el, true]), ...singles.map((el) => [el, false])];
    if (roots.length && singles.length) {
      const depth = new Map(jobs.map(([el]) => [el, chain(el).length]));
      jobs.sort(([a], [b]) => depth.get(a) - depth.get(b));
    }
    for (const [s, tree] of jobs) {
      if (tree) { if (s.isConnected) collect(s, els, seen); continue; }
      if (inEditor(s)) editorsDirty = true;
      if (s.isConnected && !seen.has(s) && s.style?.setProperty && !inEditor(s)) {
        seen.add(s);
        els.push(s);
      }
    }
    if (!full) for (const [el] of jobs) { const box = el.isConnected && parentEff(el).photo; if (box && !hasPhoto(box)) schedule(box); }
    const fresh = full ? 1 : els.filter((el) => !shown.has(el)).length / (els.length || 1);
    const resume = pauseTransitions(els);
    els.forEach(still ? hold : clear);
    if (full) {
      detectBase();
      // Rules no element uses any more are only dropped once there are many: after
      // replaceSync, Chromium lays out all text on the page again.
      if (ruleIds.size > RULES_KEPT) {
        rules.clear();
        ruleIds.clear();
        sheetDirty = true;
      }
    }
    if (!still) for (const el of els) if (el.localName === 'img' || el.localName === 'video') { const box = notePhoto(el); if (box && !seen.has(box)) schedule(box); }
    const out = [];
    if (!still) for (const el of els) if (shown.has(el)) delete shown.get(el)['background-color'];
    stateMode = still;
    const before = still ? [] : singles.map((el) => [el, siteVals.get(el)?.color]);
    for (const el of els) plan(el, out);
    // What's in a container that was redone by itself may inherit its text color.
    for (const [el, was] of before) if (was && was !== siteVals.get(el)?.color && el.firstElementChild) schedule(el);
    undecided.clear();
    held.clear();
    stateMode = false;
    const modes = out.map(([el]) => styleMode(el));
    for (const [i, [el, writes, pseudo]] of out.entries()) {
      const s = shown.get(el) || {};
      for (const [p, v] of writes) if (p === 'color' || p === 'fill' || p === 'stroke' || p === 'background-color') s[p] = v;
      shown.set(el, s);
      let g = null;
      for (const [p, v] of writes) {
        const site = p === 'background-color' ? siteBg.get(el) : p.startsWith('border-') && siteBorders.get(el)?.[p];
        if (site) (g ||= {})[p] = [parse(v) || { ...site, a: 0 }, site];
      }
      if (g) given.set(el, g);
      if (modes[i] !== 'inline' && writeRules(el, writes, pseudo, modes[i] === 'room')) continue;
      writeRules(el, [], pseudo);
      const saved = writes.map(([p]) => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
      for (const [p, v] of writes) el.style.setProperty(p, v, 'important');
      saved.forEach((s) => s.push(el.style.getPropertyValue(s[0]))); // as the browser normalized it
      applied.set(el, saved);
    }
    for (const el of els) passesOn(el);
    flushRules();
    if (full) ruleMax = Math.max(2000, ruleIds.size * 2);
    // Hovering doesn't change an editor's text, so don't rescan it for that.
    if (editors.size && editorsDirty && !still) paintEditors();
    if (!still) editorsDirty = false;
    resume();
    observer?.takeRecords(); // drop the mutations we just caused
    spent = (full ? 0 : spent) + (performance.now() - start) * fresh;
    gap = Math.min(2000, Math.max(FULL_PASS_GAP, spent * 5));
  }

  // ---------- hover / focus ----------
  // Our !important colors beat the site's :hover and :focus rules, so when the
  // pointer or focus moves, redo the elements whose state changed: clearing
  // our overrides lets the browser report the real hover colors.

  // Rules where a change on one element recolors another (`.on ~ .panel`,
  // `.box:has(.on)`), read from the site's stylesheets. Stylesheets from
  // another domain can't be read, so those changes are missed.
  let relatedRules = null;
  let hoverRules = new WeakMap(); // document or shadow root -> its rules, see hoverParts
  const forgetRules = () => { relatedRules = null; hoverRules = new WeakMap(); beatsUs = new WeakMap(); };
  function readRelated(from = document) {
    let out, hover;
    const visit = (rules) => {
      for (const r of rules) {
        if (r.selectorText) {
          for (const sel of selectorsOf(r)) {
            const related = /[+~](?!=)|:has\(/.test(sel.replace(/:nth-[\w-]+\([^)]*\)/g, ''));
            // `.list:hover .title`: [what is hovered, what that recolors]
            const inside = sel.match(/^(.*:hover[^\s>+~]*)[\s>+~]+[^\s>+~]/);
            if (!related && !inside) continue;
            if (![...r.style].some((p) => COLOR_PROP.test(p) || COLORISH.test(r.style.getPropertyValue(p)))) continue;
            if (related) out.add(sel);
            if (inside) hover.set(sel, [inside[1], sel].map((x) => x.replaceAll(':not(:hover)', ':is(*)').replaceAll(':hover', ':is(*)')));
          }
        }
        if (r.cssRules?.length) visit(r.cssRules);
      }
    };
    const found = fromSheets(from, relatedIn, (rules) => {
      out = new Set(); hover = new Map();
      visit(rules);
      return [out, hover];
    });
    if (from === document) relatedRules = [...new Set(found.flatMap(([a]) => [...a]))];
    hoverRules.set(from, [...new Map(found.flatMap(([, b]) => [...b])).values()].filter((pair) => usable(pair).length === 2));
  }

  // What the site recolors inside a container when that is hovered, or no
  // longer is. For containers too big to redo as a whole.
  function hoverParts(el) {
    const root = el.getRootNode();
    if (!hoverRules.has(root)) readRelated(root);
    const parts = new Set();
    for (const [box, sel] of hoverRules.get(root)) {
      if (el.matches(box)) for (const n of el.querySelectorAll(sel)) parts.add(n);
    }
    let count = 0;
    for (const n of parts) if ((count += 1 + n.getElementsByTagName('*').length) > HOVER_PARTS_MAX) return [];
    return parts;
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
    if (!relatedRules) readRelated();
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
  const HOVER_PARTS_MAX = 1500;
  let hovered = new Set(); // the pointer's element and its ancestors
  let focused = null;
  let stateFrame = 0;
  let stateTrees = new Set();
  let stateSingles = new Set();

  function chain(el) {
    const out = [];
    for (let n = el?.nodeType === 3 ? el.parentElement : el; n?.nodeType === 1; n = up(n)) out.push(n);
    return out;
  }

  function stateRoot(el) {
    // Small subtrees get redone whole (rules like .row:hover .title);
    // big containers redo themselves and what the site's rules recolor in them.
    let count = 1 + el.getElementsByTagName('*').length;
    // Shadow content is redone too. Looking for it is slow, so only if it matters.
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT);
    for (let n = el; n && count <= HOVER_SUBTREE_MAX; n = walker.nextNode()) {
      count += shadowOf(n)?.querySelectorAll('*').length || 0;
    }
    (count <= HOVER_SUBTREE_MAX ? stateTrees : stateSingles).add(el);
    if (count > HOVER_SUBTREE_MAX) for (const n of hoverParts(el)) stateTrees.add(n);
    stateFrame ||= requestAnimationFrame(flushState);
  }

  function flushState() {
    stateFrame = 0;
    const trees = outermost(stateTrees);
    const singles = [...stateSingles];
    stateTrees = new Set();
    stateSingles = new Set();
    processRoots(trees, { singles, still: true });
  }

  function setHovered(next) {
    const was = hovered;
    hovered = new Set(next);
    for (const n of hovered.symmetricDifference(was)) if (n.isConnected) stateRoot(n);
  }

  const onPointer = (e) => setHovered(chain(e.composedPath()[0]));
  // Pointer left the window: there's no mouseover for "nothing".
  const onPointerOut = (e) => { if (!e.relatedTarget) setHovered([]); };

  function onFocus(e) {
    if (e.type === 'focusout' && e.relatedTarget) return; // focusin follows
    const prev = focused;
    focused = e.type === 'focusin' ? e.composedPath()[0] : null;
    if (prev?.isConnected) stateRoot(prev);
    if (focused) stateRoot(focused);
    // The boxes around them, for :focus-within.
    for (const n of new Set(chain(prev)).symmetricDifference(new Set(chain(focused)))) if (n.isConnected) stateSingles.add(n);
    if (stateSingles.size) stateFrame ||= requestAnimationFrame(flushState);
  }

  // Checking a box or picking a radio changes :checked styles (toggle
  // switches) without any attribute changing. Redo around the control.
  const onChange = (e) => {
    const t = e.composedPath()[0];
    if (t?.nodeType !== 1) return;
    // Picking a radio button unpicks another one, which gets no event.
    const same = t.type === 'radio' && t.name
      ? t.getRootNode().querySelectorAll(`input[type=radio][name="${CSS.escape(t.name)}"]`) : [];
    for (const n of new Set([t, ...same])) stateRoot(up(n) || n);
  };

  // A form's reset unchecks boxes and empties fields, just after this event.
  const onReset = ({ target }) => setTimeout(() => { if (target.isConnected) schedule(target); });

  // Typing can turn a field valid, invalid or non-empty, which sites color.
  const fieldState = new WeakMap();
  const stateOf = (t) => `${t.validity?.valid} ${t.matches(':placeholder-shown')} ${t.matches(':user-invalid')}`;
  const onType = (e) => {
    const t = e.composedPath()[0];
    if (!/^(input|textarea)$/.test(t?.localName)) return;
    const now = stateOf(t);
    if (fieldState.get(t) === now) return;
    fieldState.set(t, now);
    for (const n of new Set([up(t) || t, t.form || t])) stateRoot(n);
  };

  // Popovers open and close (:popover-open) without any attribute changing.
  // This event comes just before, so they're redone before they're drawn.
  const onToggle = (e) => {
    if (!e.target.popover) return;
    stateTrees.add(e.target); // whatever its size: it was never seen in this state
    stateFrame ||= requestAnimationFrame(flushState);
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

  // Shows the site's own colors until the browser has done its default action.
  function bare(els) {
    if (off) return;
    const resume = pauseTransitions(els);
    els.forEach(clear);
    resume();
    observer?.takeRecords();
    // Back before the next frame is drawn, or the page flashes. (Hidden tabs
    // draw no frames: the timer covers them.)
    let timer = 0;
    const back = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      processRoots(els.length > 2000 ? [document.documentElement] : [], { singles: els });
    };
    const frame = requestAnimationFrame(back);
    timer = setTimeout(back, 200);
  }

  // Copying takes computed colors along.
  function onCopy(e) {
    const target = e.composedPath()[0];
    const root = target.getRootNode?.();
    const sel = getSelection();
    const els = [];
    if (root instanceof ShadowRoot) {
      // Selections inside a shadow root aren't visible from out here.
      collect(root.host, els, new Set());
      return bare([...chain(up(root.host)).reverse(), ...els]);
    }
    let top = null;
    if (sel.rangeCount && !sel.isCollapsed) {
      top = sel.getRangeAt(0).commonAncestorContainer;
      if (top.nodeType !== 1) top = top.parentElement;
      if (top) collect(top, els, new Set());
    }
    // Inside a component, what counts is whether the component is selected.
    const inPage = (n) => { for (let h; (h = n.getRootNode().host);) n = h; return n; };
    const all = new Set([...chain(top).reverse(), ...els.filter((n) => sel.containsNode(inPage(n), true))]);
    // Slotted content inherits from the slot's side.
    for (const n of [...all]) if (n.assignedSlot) for (const a of chain(n.assignedSlot)) all.add(a);
    if (all.size) bare([...all]);
  }

  // A drag's HTML is already filled in, with our colors, when dragstart fires.
  // Dragged text goes without colors, except that text moved inside an editor
  // keeps the ones its author gave it.
  function onDragStart(e) {
    const html = e.dataTransfer?.getData('text/html');
    if (!html) return;
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    const from = chain(e.composedPath()[0]);
    const ours = from.some((n) => n.isContentEditable)
      && new Set(from.filter((n) => !inEditor(n)).flatMap((n) => { const cs = getComputedStyle(n); return [cs.color, cs.backgroundColor, cs.caretColor]; }));
    for (const el of body.querySelectorAll('[style], [data-owt]')) {
      el.removeAttribute('data-owt');
      for (const p of [...el.style]) if (COLOR_PROP.test(p) && (!ours || ours.has(el.style.getPropertyValue(p)))) el.style.removeProperty(p);
      if (el.style.getPropertyPriority('filter') && /^invert\(1\)( hue-rotate\(180deg\))?$/.test(el.style.filter)) el.style.removeProperty('filter'); // ours, on logos and icons
      if (el.localName === 'img' && el.style.content.includes('data:')) el.style.removeProperty('content');
      if (el.getAttribute('style') === '') el.removeAttribute('style');
    }
    if (!off) (e.dataTransfer.wrappedJSObject || e.dataTransfer).setData('text/html', body.innerHTML);
  }

  // The browser compares pasted or dropped text with the colors around it, and
  // writes the difference into the text.
  const onPaste = (e) => bareAround(e.composedPath()[0]);
  function bareAround(el) {
    const els = chain(el).reverse(), ed = els.find((n) => n.isContentEditable);
    if (!ed) return;
    if (!editors.has(ed)) processRoots([ed]); // designMode was turned on after it was themed
    bare(els.filter((n) => !inEditor(n)));
  }
  // It does the same when lines are joined or replaced: Backspace at the start
  // of a line, Delete at its end, typing over a selection.
  function onInput(e) {
    const [r] = e.getTargetRanges();
    // Ctrl+Shift+Backspace at the start of a line joins too, but reports an empty range.
    if (r && (r.startContainer !== r.endContainer || (r.collapsed && e.inputType.startsWith('delete')))) onPaste(e);
  }

  // Nor does any event come before an edit by the site's own button or
  // shortcut. So: presses outside the editor, and Ctrl with anything but
  // moving around.
  function onCommand(e) {
    const n = getSelection().anchorNode, el = n?.nodeType === 3 ? n.parentElement : n;
    if (!el?.isContentEditable) return;
    if (e.type === 'keydown') {
      if (!(e.ctrlKey || e.metaKey) || /^(Control|Meta|Shift|Alt|Arrow|Home|End|Page|Tab)/.test(e.key)) return;
    } else if (chain(el).findLast((x) => x.isContentEditable).contains(e.composedPath()[0])) return;
    bareAround(el);
  }

  // Firefox on Linux fills the middle-click clipboard with a selection's HTML as
  // it's made, without any event. So take inline colors off first: the mouseup
  // comes just before a selection is copied, the keydown before keys make one.
  function onSelect(e) {
    let top = document.documentElement;
    if (e.type === 'mouseup') {
      const sel = getSelection();
      if (!sel.rangeCount || sel.isCollapsed) return;
      top = sel.getRangeAt(0).commonAncestorContainer;
      if (top.nodeType !== 1) top = top.parentElement;
    } else if (!((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') && !(e.shiftKey && /^(Arrow|Home|End|Page)/.test(e.key))) return;
    if (!top) return;
    const els = [...chain(top), ...top.querySelectorAll('[style]')].filter((n) => applied.has(n));
    if (els.length) bare(els);
  }

  function watchStates() {
    if (!chrome.dom) for (const type of ['mouseup', 'keydown']) document.addEventListener(type, onSelect, true);
    listen(document);
    for (const type of ['pointerdown', 'click', 'keydown']) document.addEventListener(type, onCommand, true);
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'dragend']) document.addEventListener(type, onPress, { capture: true, passive: true });
    for (const type of ['load', 'loadedmetadata']) document.addEventListener(type, onPhotoLoad, true); // they don't bubble
    document.addEventListener('copy', onCopy, true);
    document.addEventListener('cut', onCopy, true);
    document.addEventListener('dragstart', onDragStart, true);
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('drop', onPaste, true);
    document.addEventListener('focusin', onFocus, true);
    document.addEventListener('focusout', onFocus, true);
    document.addEventListener('input', onType, true);
    window.addEventListener('resize', onResize);
  }

  // ---------- base color ----------

  // The page's base is the background that actually covers the whole
  // screen, not necessarily <body>'s (Facebook paints a full-screen white
  // layer over a grey body). Only surfaces covering (nearly) the entire
  // viewport count: a video theater box or hero banner can cover most of it
  // without being the page. Topmost such surface wins.
  function dominantBg(bgOf) {
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return null;
    const votes = new Map();
    for (const fx of [0.15, 0.5, 0.85]) for (const fy of [0.2, 0.5, 0.8]) {
      for (const el of document.elementsFromPoint(w * fx, h * fy)) {
        const r = el.getBoundingClientRect();
        if (r.width < w * 0.95 || r.height < h * 0.95) continue;
        const c = bgOf(el);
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

  // bgOf: reads an element's own background. As it is, that needs all our overrides cleared.
  function findBase(bgOf = (el) => parse(getComputedStyle(el).backgroundColor)) {
    const b = document.body && bgOf(document.body);
    const hs = getComputedStyle(document.documentElement);
    const h = bgOf(document.documentElement);
    // Nothing painted: the browser's canvas shows, which is dark on color-scheme: dark pages.
    const canvas = /dark/.test(hs.colorScheme) && !/light/.test(hs.colorScheme) ? hex('#121212') : hex('#ffffff');
    return [dominantBg(bgOf) || (b && b.a > 0.5 ? over(b, h || canvas) : h && h.a > 0.5 ? h : canvas), window !== top && !b && !h];
  }
  function detectBase() {
    [base, seeThrough] = findBase();
    baseL = lstar(base);
  }
  // The same, from what's themed already.
  function baseIsRight() {
    const [b, through] = findBase((el) => (siteBg.has(el) ? siteBg.get(el) : parse(getComputedStyle(el).backgroundColor)));
    return same(b, base) && through === seeThrough;
  }

  // ---------- is another full pass needed? ----------
  // Elements are themed as they arrive, so once a page has loaded, doing it all
  // again mostly gives the same colors, and takes as long as everything before.
  // These say if it could be different. When in doubt, it's done.

  // The page's stylesheets, as far as we can tell them apart.
  let unreadLoads = 0; // of files we can't read, which may have been listed before they were complete
  const countRules = (rules) => { let n = rules.length; for (const r of rules) if (r instanceof CSSImportRule) { try { n += r.styleSheet ? countRules(r.styleSheet.cssRules) : 0.5; } catch {} } return n; };
  const cssKey = (s) => { let n = -1; try { n = countRules(s.cssRules); } catch {} return `${n} ${s.disabled} ${s.media.mediaText}`; };
  const cssNow = (root) => new Map([[null, unreadLoads], ...sheetsOf(root).map((s) => [s, cssKey(s)])]);
  const cssAt = new WeakMap(); // document or shadow root -> its stylesheets, as they were when all in it was last themed
  const sameCss = (root) => { const a = cssAt.get(root), b = cssNow(root); return !!a && a.size === b.size && [...b].every(([k, v]) => a.get(k) === v); };

  // A small stylesheet that has just come (Wikipedia has them between its
  // paragraphs): redoes what it applies to of what's themed already, so that it
  // needs no full pass. Not if it does anything that reaches further than that.
  const NO_COLOR = /^(-webkit-|-moz-)?(width|height|(min|max)-.*|margin.*|padding.*|display|float|clear|font.*|text-(align.*|indent|transform|overflow|wrap.*)|list-style.*|line-height|letter-spacing|white-space.*|word-.*|overflow-wrap|hyphens|vertical-align|position|top|right|bottom|left|inset.*|flex.*|grid.*|gap|row-gap|column.*|align-.*|justify-.*|place-.*|order|break-.*|page-break-.*|cursor|box-sizing|table-layout|border-(spacing|collapse)|border-.*radius|border-radius|user-select|pointer-events|direction)$/;
  function absorb(sheet) {
    const at = cssAt.get(document);
    if (!at || !sheet) return;
    const sels = new Set();
    const read = (rules) => [...rules].every((r) => {
      if (r instanceof CSSMediaRule || r instanceof CSSSupportsRule) return read(r.cssRules);
      if (r instanceof CSSFontFaceRule) return true;
      if (!(r instanceof CSSStyleRule) || r.cssRules.length || r.selectorText.includes('&')) return false;
      if ([...r.style].some((p) => !NO_COLOR.test(p))) for (const sel of selectorsOf(r)) sels.add(sel);
      return sels.size <= 200;
    });
    try { if (!read(sheet.cssRules)) return; } catch { return; }
    const hit = new Set();
    let count = 0;
    try {
      if (sels.size) for (const el of document.querySelectorAll([...sels].join(','))) if (shown.has(el)) hit.add(el);
    } catch { return; } // a selector this browser can't look up
    for (const el of outermost(hit)) if ((count += 1 + el.getElementsByTagName('*').length) > 500) return;
    for (const el of hit) schedule(el);
    at.set(sheet, cssKey(sheet));
  }

  // Colors that can turn out different although no stylesheet changed:
  let mustFull = false;        // something was put off until the next full pass
  const EDGES_MAX = 1000;
  const edges = new Set();     // themed before something was added next to or in them (:last-child, :empty)
  const measured = new Set();  // judged by their size, which can change while the page loads
  const noteSize = (el) => { if (pageLoading && measured.size <= EDGES_MAX) measured.add(el); };

  const look = (el) => `${el.getAttribute('data-owt')} ${applied.has(el) ? el.getAttribute('style') : ''}`;
  function settled() {
    // On shorter pages, looking takes about as long as doing it (measured up to 9,000).
    if (document.getElementsByTagName('*').length < 10000) return false;
    if (mustFull || !cssAt.has(document) || edges.size > EDGES_MAX || measured.size > EDGES_MAX || !sameCss(document)) return false;
    const roots = [document];
    for (const ref of shadowRefs) { const r = ref.deref(); if (r?.host.isConnected) { if (!sameCss(r)) return false; roots.push(r); } }
    if (!baseIsRight()) return false;
    // Scripts can also change rules in place. So look again at one element of each kind.
    const kinds = new Map();
    let all = 0;
    for (const r of roots) for (const el of r.querySelectorAll('*')) {
      all++;
      if (!shown.has(el)) continue;
      const p = up(el), k = `${el.localName} ${el.getAttribute('class')} ${look(el)} ${p?.localName} ${p?.getAttribute('class')}`;
      if (!kinds.has(k)) kinds.set(k, el);
    }
    if (kinds.size > all / 3) return false; // hardly less work
    const check = new Set([...kinds.values(), ...measured]), was = new Map([...check].map((el) => [el, look(el)]));
    const trees = [], singles = [...check];
    for (const el of edges) if (el.isConnected) (el.getElementsByTagName('*').length <= HOVER_SUBTREE_MAX ? trees : singles).push(el);
    edges.clear(); measured.clear();
    processRoots(outermost(new Set(trees)), { singles: [...new Set(singles)] });
    // Those of a kind that did change are redone, unless that's much of the page.
    const changed = [...was].filter(([el, before]) => el.isConnected && look(el) !== before);
    if (!changed.length) return true;
    const which = new Set(changed.map(([el, before]) => `${el.localName} ${el.getAttribute('class')} ${before}`)), redo = new Set(changed.map(([el]) => el));
    for (const r of roots) for (const el of r.querySelectorAll('*')) if (which.has(`${el.localName} ${el.getAttribute('class')} ${look(el)}`)) redo.add(el);
    let count = 0;
    for (const el of outermost(redo)) if ((count += 1 + el.getElementsByTagName('*').length) > 500) return false;
    for (const el of redo) schedule(el);
    return true;
  }

  // A full pass once what was just done is on screen, unless another one, or
  // printing, comes first.
  let nextFrame = 0, nextTimer = 0;
  function cancelNext() { cancelAnimationFrame(nextFrame); clearTimeout(nextTimer); }
  function nextFull(pass) {
    cancelNext();
    nextFrame = requestAnimationFrame(() => { nextTimer = setTimeout(pass); });
  }

  let sheetFrame = 0;
  function fullPass() {
    if (!document.documentElement) return;
    cancelNext();
    cancelAnimationFrame(sheetFrame); sheetFrame = 0;
    // Everything waiting for its turn is part of this pass.
    const was = drawn;
    drawn = true; // so that Firefox doesn't theme it separately first
    onMutations(observer.takeRecords());
    drawn = was;
    clearTimeout(timer); timer = 0;
    pendingTrees = new Set(); pendingSingles = new Set(); pendingFull = false;
    edges.clear(); measured.clear();
    cssAt.set(document, cssNow(document));
    processRoots([document.documentElement], { full: true });
    lastFull = performance.now();
    mustFull = false;
  }
  // The surfaces on screen that show the site's own background, for example
  // because its CSS has only just arrived.
  const leftAlone = new WeakSet(); // still their own after a full pass
  function unthemed() {
    const found = [];
    for (const fx of [0.15, 0.5, 0.85]) for (const fy of [0.2, 0.5, 0.8]) {
      const el = document.elementsFromPoint(innerWidth * fx, innerHeight * fy).find((e) => parse(getComputedStyle(e).backgroundColor)?.a > 0.5);
      if (el && !shown.get(el)?.['background-color'] && !leftAlone.has(el)) found.push(el);
    }
    return found;
  }
  // Asked through the prototype, as in `up`.
  const boxOf = Element.prototype.getBoundingClientRect;
  function onScreen(el) {
    const r = boxOf.call(el);
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  }
  // What's on screen, with everything around it, and then the whole page: a long
  // one shows its new colors sooner that way.
  function onScreenFirst(pass) {
    const all = [], first = new Set();
    collect(document.documentElement, all, new Set());
    for (const el of all) if (onScreen(el)) for (let n = el; n && !first.has(n); n = up(n)) first.add(n);
    if (!first.size) return pass();
    processRoots([], { singles: all.filter((el) => first.has(el)) });
    nextFull(pass);
  }
  // A full pass now if anyone would see the difference. Says if it did one.
  function fullIfSeen() {
    if (off || document.hidden || !unthemed().length) return false;
    const pass = () => { fullPass(); unthemed().forEach((el) => leftAlone.add(el)); };
    // Firefox may have drawn the new CSS already, and would keep that picture up
    // during a long pass. So there, what's on screen goes first.
    if (!chrome.dom && document.getElementsByTagName('*').length > 1500) onScreenFirst(pass);
    else pass();
    return true;
  }
  // Does something in it, however small, show a background of the site's own?
  const showsRaw = (root) => [...root.getElementsByTagName('*')].some((el) => {
    if (shown.get(el)?.['background-color'] || !(el instanceof HTMLElement) || SKIP.has(el.tagName) || /^(IMG|CANVAS)$/.test(el.tagName)) return false;
    if (!(parse(getComputedStyle(el).backgroundColor)?.a > 0.5)) return false;
    return onScreen(el);
  });
  // For changes that rarely recolor what's inside: that waits for the full pass,
  // unless the next frame shows it can't.
  const waiting = new Set();
  function redoLater(el) {
    schedule(el, 'single');
    mustFull = true;
    fullWhenQuiet(500);
    if (document.hidden) return; // no next frame there
    if (!waiting.size) requestAnimationFrame(() => {
      for (const n of waiting) if (n.isConnected && showsRaw(n)) schedule(n);
      waiting.clear();
    });
    waiting.add(el);
  }
  // At once if the page is still small, so that no old color shows.
  function fullSoon() {
    if (fullIfSeen()) return;
    if (gap <= FULL_PASS_GAP || lastFull + gap <= performance.now() || showsRaw(document)) fullPass();
    else schedule(null, 'full');
  }

  // ---------- watching for changes ----------

  let observer = null, onMutations;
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
  // Firefox can draw a page once before it runs any frame callback, and a big
  // page's first pass would then keep that picture up. So there, until the first
  // callback, new elements are themed as soon as they arrive.
  let frame = 0, drawn = !!chrome.dom;
  function scheduleNew(el) {
    schedule(el);
    if (drawn) frame ||= requestAnimationFrame(themeNew);
  }
  function themeNew() {
    frame = 0;
    if (!timer) return;
    if (pendingFull) { // may have to wait its turn, new elements can't
      const trees = pendingTrees;
      pendingTrees = new Set();
      return processRoots(outermost(trees));
    }
    clearTimeout(timer);
    flush();
  }

  // Full passes are expensive on big pages; a site animating a color variable
  // on <html> could otherwise trigger one every 30 ms.
  // Sites also flip classes there again and again while loading, so the longer
  // a pass takes, the longer until the next. The last change is never skipped.
  const FULL_PASS_GAP = 400;
  let spent = 0; // on the last full pass, and on what was added since: about what the next one takes
  let gap = FULL_PASS_GAP;
  let lastFull = -gap;

  function flush() {
    timer = 0;
    const wait = lastFull + gap - performance.now();
    if (pendingFull && wait > 0) {
      timer = setTimeout(flush, wait);
      return;
    }
    const trees = pendingTrees, singles = pendingSingles, full = pendingFull;
    pendingTrees = new Set();
    pendingSingles = new Set();
    pendingFull = false;
    if (full) return fullPass();
    processRoots(outermost(trees), { singles: [...singles] });
  }

  const onImageLoad = (e) => {
    if (e.target.tagName !== 'IMG') return;
    // The same address can bring another picture (a new captcha): look again.
    const key = 'img ' + e.target.currentSrc, old = icons.get(key);
    if (old && !old.waiting) {
      dropPainted(old);
      icons.delete(key);
    }
    schedule(e.target, 'single');
  };
  // Heard in every shadow root too: moving inside one never reaches the document
  // as mouseover/mouseout (both retarget to the host), change, load and others
  // don't leave it, and beforeinput has no ranges outside.
  const INSIDE = { mouseover: onPointer, mouseout: onPointerOut, change: onChange, beforetoggle: onToggle, reset: onReset, load: onImageLoad, beforeinput: onInput };
  const listen = (root) => { for (const type in INSIDE) root.addEventListener(type, INSIDE[type], true); };
  const watchedRoots = new WeakSet();
  const shadowRefs = new Set(); // the shadow roots among them
  function watchRoot(root) {
    if (!observer || watchedRoots.has(root)) return;
    watchedRoots.add(root);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeOldValue: true });
    if (root instanceof ShadowRoot) {
      shadowRefs.add(new WeakRef(root));
      listen(root);
    }
  }

  // Sites switch states with plain attributes too (YouTube: theater,
  // is-expanded, hovered), so watch them all except ones that never affect
  // colors and change constantly. data-owt is watched because pages that
  // update by morphing (Livewire, Turbo) remove it.
  const IGNORED_ATTRS = /^(aria-(?!selected|current|pressed|expanded|checked|disabled|invalid|sort)|tabindex$|title$|alt$|value$|src$|srcset$|href$|d$|transform$|points$|x$|y$|width$|height$|viewBox$|currentTime$)/;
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
    const [x, y] = [a, b].map((v) => new Set((v || '').split(/\s+/)));
    return [...x.symmetricDifference(y)].filter(Boolean).map((k) => '.' + CSS.escape(k));
  }

  // One full pass once nothing has asked for one for this long, or after 2 seconds.
  let quietTimer = 0, quietBy = 0;
  function fullWhenQuiet(ms) {
    const now = performance.now();
    if (!quietTimer) quietBy = now + 2000;
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => { quietTimer = 0; if (off || printing) return; let ok = false; try { ok = settled(); } finally { if (!ok) schedule(null, 'full'); } }, Math.min(ms, Math.max(0, quietBy - now)));
  }
  // Until the full pass that follows `load`.
  let pageLoading = true;

  function watch() {
    const cssChanged = () => {
      forgetRules();
      fullWhenQuiet(500);
      sheetFrame ||= requestAnimationFrame(() => { sheetFrame = 0; if (fullIfSeen()) { clearTimeout(quietTimer); quietTimer = 0; } });
    };
    // While the page loads, new CSS is about to be shown for the first time.
    // It can be drawn before its `load` event comes, so each frame looks for it too.
    const coming = new Set();
    let comingFrame = 0, comingUntil = 0;
    const checkComing = () => {
      comingFrame = 0;
      if (off || !pageLoading || performance.now() > comingUntil) return coming.clear();
      let came = false;
      for (const link of coming) if (link.sheet || !link.isConnected) { coming.delete(link); came ||= !!link.sheet; }
      if (came) {
        forgetRules();
        if (document.readyState === 'loading') fullSoon();
        else if (!fullIfSeen()) fullWhenQuiet(500);
      }
      if (coming.size) comingFrame = requestAnimationFrame(checkComing);
    };
    const onSheetLoad = (link) => {
      const look = pageLoading && !off && link.href && !link.disabled && matchMedia(link.media).matches;
      if (look) {
        coming.add(link);
        comingUntil = performance.now() + 10000;
        comingFrame ||= requestAnimationFrame(checkComing);
      }
      link.addEventListener('error', () => coming.delete(link), { once: true });
      link.addEventListener('load', () => {
        const done = look && !coming.delete(link); // by a frame
        try { link.sheet.cssRules; } catch { unreadLoads++; }
        forgetRules();
        if (done) return cssChanged();
        if (!drawn) return fullSoon();
        if (document.readyState !== 'loading') return cssChanged();
        sheetFrame ||= requestAnimationFrame(() => { sheetFrame = 0; fullSoon(); });
      }, { once: true });
    };
    observer = new MutationObserver(onMutations = (records) => {
      const compared = new Map(); // element -> its attributes that were looked at
      let labelled = 0; // elements inside those given other attributes than class and style
      for (const r of records) {
        if (r.type === 'childList') {
          // New CSS (a lazy-loaded stylesheet, CSS-in-JS adding rules) can
          // recolor anything already on the page. Sites load these in bursts
          // while scrolling, so wait for a quiet moment and redo once.
          if (r.target.localName === 'style') {
            cssChanged();
            continue;
          }
          if (pageLoading && r.addedNodes.length) for (const n of [r.target, r.previousSibling?.nodeType === 1 ? r.previousSibling : r.previousSibling?.previousElementSibling, r.nextSibling?.nodeType === 1 ? r.nextSibling : r.nextSibling?.nextElementSibling]) if (n && effBg.has(n) && edges.size <= EDGES_MAX) edges.add(n);
          for (const n of r.addedNodes) {
            if (n.nodeType !== 1) {
              if (r.target.isContentEditable) schedule(r.target, 'single'); // new text in an editor
              continue;
            }
            if (n.localName === 'style') {
              absorb(n.sheet);
              cssChanged();
            } else if (n.localName === 'link' && /\bstylesheet\b/i.test(n.rel)) {
              onSheetLoad(n);
            } else scheduleNew(n);
          }
          continue;
        }
        const t = r.target;
        const name = r.attributeName;
        if (IGNORED_ATTRS.test(name)) continue;
        if (SKIP.has(t.tagName)) continue; // never recolored
        // The first record has the value from before all of them. Some sites set
        // an attribute and take it off again (jQuery's selectors, on big containers).
        if (!compared.has(t)) compared.set(t, new Set());
        if (compared.get(t).has(name)) continue;
        compared.get(t).add(name);
        if (!r.attributeNamespace && r.oldValue === t.getAttribute(name)) continue;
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
          // While loading, sites label their big containers, or many small ones at
          // once. That rarely changes a color, and a full pass is coming anyway.
          const opens = t.localName === 'dialog' && name === 'open';
          const inside = pageLoading && !opens && name !== 'class' && name !== 'style' && effBg.has(t) ? t.getElementsByTagName('*').length : 0;
          if (inside && (labelled += inside) > 300) redoLater(t);
          else (opens ? scheduleNew : schedule)(t);
          if (name !== 'style') {
            const tokens = name === 'class' ? classDiff(r.oldValue, t.getAttribute('class')) : [`[${name}`];
            // Elements still being set up get their first pass anyway.
            if (tokens.length && effBg.has(t)) noteRelated(t, tokens);
          }
        }
      }
      if (!drawn) themeNew();
    });
    if (!drawn) {
      const done = () => { drawn = true; };
      if (document.hidden) done();
      requestAnimationFrame(done);
      window.addEventListener('load', done, { once: true });
    }
    watchRoot(document.documentElement);
    // Stylesheets already requested before we started watching.
    for (const l of document.querySelectorAll('link[rel~="stylesheet" i]')) if (!l.sheet) onSheetLoad(l);
    // Repainted icons are data: images, which a page's security policy can forbid.
    document.addEventListener('securitypolicyviolation', (e) => {
      if (noDataImages || !e.blockedURI.startsWith('data') || !e.effectiveDirective.startsWith('img-src')) return;
      noDataImages = true;
      schedule(null, 'full');
    });
    // A page or component that replaces its stylesheet list drops ours, without
    // any event. A component's new sheets can bring new colors too.
    setInterval(() => {
      // Also in a hidden tab, or everything the page has thrown away since is kept.
      for (const el of undefinedYet) if (!el.isConnected) undefinedYet.delete(el);
      if (off || document.hidden) return;
      adopt(document);
      for (const el of undefinedYet) {
        if (el.isConnected && !el.matches(':defined')) continue;
        undefinedYet.delete(el);
        if (el.isConnected) schedule(el);
      }
      for (const ref of shadowRefs) {
        const root = ref.deref();
        if (!root) shadowRefs.delete(ref);
        else if (root.ownerDocument === document && root.host.isConnected && !root.adoptedStyleSheets.includes(sheet)) { beatsUs.delete(root); hoverRules.delete(root); adopt(root); schedule(root.host); }
      }
    }, 1000);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => schedule(null, 'full'));
  }

  // ---------- startup ----------

  let lastToml = '';
  function switchTheme(toml) {
    const next = toml !== lastToml && buildPalette(toml);
    if (!next) return false;
    lastToml = toml;
    P = next;
    icons.forEach(dropPainted); // never used again
    // So that a long page doesn't change later than the others.
    if (document.getElementsByTagName('*').length > 1500) onScreenFirst(fullPass);
    else fullPass();
    return true;
  }

  // In an iframe, follow the on/off setting of the site in the address bar.
  function topHost() {
    const anc = location.ancestorOrigins;
    if (anc && anc.length) {
      try { return new URL(anc[anc.length - 1]).host; } catch {}
    }
    return location.host;
  }

  // Asks for the palette and if the theme is on for this site: at the start,
  // and when the tab is looked at again (an Omarchy theme switch, or the site
  // was turned off or on from another tab).
  function ask() {
    chrome.runtime.sendMessage({ type: 'owt-init', host: topHost() }, (r) => {
      if (chrome.runtime.lastError || !r) return;
      if (!P) return init(r);
      if (off === r.enabled) {
        if (!off) {
          unpaint();
          highlightNames.forEach((n) => CSS.highlights.delete(n));
        }
        off = !r.enabled;
        if (!off && !switchTheme(r.toml)) fullPass();
      } else if (!off) switchTheme(r.toml);
    });
  }
  function refresh() {
    if (document.hidden) return;
    if (chrome.runtime?.id) return ask();
    // After the extension is reloaded or updated, this old copy of the
    // script can no longer reach it; the tab picks up the new one on reload.
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('focus', refresh);
  }
  function unpaint() {
    cancelNext();
    const els = [];
    collect(document.documentElement, els, new Set());
    els.forEach(clear);
    setScrollbar('');
    observer?.takeRecords();
  }

  function init(reply) {
    P = reply.enabled ? buildPalette(reply.toml) : null;
    if (!P) return;
    lastToml = reply.toml;
    // Theme from the start: elements get their colors as the page streams in.
    watch();
    detectBase();
    if (chrome.dom || !fullIfSeen()) fullPass(); // a saved page can be there before the palette
    watchStates();
    // That early, the page's own surface may not fill the screen yet, and what's
    // behind it is taken for the page. Checked once the page turns out to be long:
    // there's still little to redo then, and shorter ones get a second pass anyway.
    const checkBase = () => {
      if (off || printing || document.readyState !== 'loading') return;
      if (document.getElementsByTagName('*').length < 3000) requestAnimationFrame(checkBase); else if (!baseIsRight()) fullPass();
    };
    requestAnimationFrame(checkBase);
    // Late stylesheets can change colors, also after DOMContentLoaded. `load` can take long.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { if (!fullIfSeen()) fullWhenQuiet(1000); }, { once: true });
    if (document.readyState === 'complete') pageLoading = false;
    window.addEventListener('load', () => { fullWhenQuiet(300); setTimeout(() => { pageLoading = false; }, 2000); }, { once: true });
    // Print the site as it is: themed colors print as pale grey on white
    // (browsers drop backgrounds when printing).
    window.addEventListener('beforeprint', () => { unpaint(); printing = true; });
    window.addEventListener('afterprint', () => { printing = false; fullPass(); });
    // A page can be in view without being focused, next to another window. The
    // top frame checks for all of them, and only while the page is visible.
    chrome.runtime.onMessage.addListener((msg) => { if (msg?.type === 'owt-refresh') refresh(); });
    if (window !== top) return;
    const timer = setInterval(() => {
      if (!chrome.runtime?.id) return clearInterval(timer);
      if (!document.hidden && !off) chrome.runtime.sendMessage({ type: 'owt-check', toml: lastToml }).catch(() => {});
    }, chrome.dom ? 250 : 1000); // Firefox starts a program for it, see readPalette
  }

  // Only HTML pages: standalone SVG/XML documents are images, leave them be.
  if (!(document instanceof HTMLDocument)) return;
  // The popup looks like the page where the theme is off: is the site itself dark?
  chrome.runtime.onMessage.addListener((msg, _, answer) => {
    if (msg?.type !== 'owt-dark') return;
    if (!P || off) detectBase();
    answer(baseL < 50);
  });
  // The worker may have to start up first; the last palette it saved is
  // available sooner. The worker's answer then corrects it if it's stale.
  const setCrossIcons = (on) => {
    if (crossIcons === !!on) return;
    crossIcons = !!on;
    if (P) schedule(null, 'full');
  };
  chrome.storage.local.get(['toml', 'disabled', 'crossIcons'], (s) => {
    setCrossIcons(s.crossIcons);
    if (!P) init({ toml: s.toml, enabled: !(s.disabled || []).includes(topHost()) });
  });
  chrome.storage.onChanged.addListener((ch) => {
    if (ch.crossIcons) setCrossIcons(ch.crossIcons.newValue);
    // Another page noticed a theme switch first. Hidden ones ask when looked at.
    if (ch.toml && P && !off && !document.hidden) switchTheme(ch.toml.newValue);
  });
  ask();
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', refresh);
})();
