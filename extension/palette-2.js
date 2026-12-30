// Reads a theme's colors.toml, for content.js, the toolbar icon and the popup.
// Rename this file whenever it changes, like background-6.js: it runs there too.

// Older themes use other names. The same stand-ins, in the same order, as
// Omarchy's own omarchy-theme-color.
var OLD_NAMES = { // var here and below: background-6.js can add this to a page that has it
  background: ['bg', 'color0'], dark_background: ['dark_bg'], lighter_background: ['lighter_bg'],
  foreground: ['fg', 'color7'], light_foreground: ['light_fg', 'color7'], dark_foreground: ['dark_fg', 'color8'],
  muted: ['color8'], selection: ['selection_background', 'color8'],
  red: ['color1'], green: ['color2'], yellow: ['color3'], blue: ['color4'], magenta: ['color5', 'purple'], cyan: ['color6'],
  accent: ['blue'],
};

// The theme file's text, for the toolbar icon and the popup. '' if it can't be
// read: content.js treats an empty palette as "do nothing".
// Firefox add-ons can't read a file outside their package, so there it has to come
// from a separate program, which this version doesn't ship. One answer serves everyone who asks within half a second.
var asked = null;
var readPalette = () => (chrome.runtime.sendNativeMessage && chrome.runtime.getBrowserInfo
  ? asked ||= chrome.runtime.sendNativeMessage('ninjaman0722.web_theme', 0).finally(() => setTimeout(() => { asked = null; }, 500))
  : fetch(chrome.runtime.getURL('colors.toml'), { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''))).catch(() => '');

// { background: '#1a1b26', ... }, or null for an empty or half-written file.
function themeColors(toml) {
  const v = {};
  for (const m of (toml || '').matchAll(/^\s*([a-z_]+\d*)\s*=\s*(["'])(#[0-9a-fA-F]{6})\2/gm)) v[m[1]] = m[3];
  for (const [name, old] of Object.entries(OLD_NAMES)) v[name] ||= v[old.find((k) => v[k])];
  return v.background && v.foreground ? v : null;
}
