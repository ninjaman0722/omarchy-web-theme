# Web Theme for Omarchy

Repaints every website with your current Omarchy theme, and follows you when you switch themes.

![A Wikipedia article as it ships, and with the Nord, Tokyo Night and Gruvbox themes](preview.png)

It has two parts:

- **A browser extension** (`extension/`) for Chrome, Brave, Chromium and other Chromium browsers. It reads each element's colors, works out what each color is for (page background, card, strong or faint text, accent, border) and swaps it for the matching color in your theme. Sites stay readable and keep their structure: cards, outlines and hover states still show.
- **An Omarchy shell service** (`Service.qml` and `sync-extension.sh`) that copies the extension to `~/.local/share/omarchy-web-theme/extension` and links its `colors.toml` to your current theme's palette. Browser extensions can only read files in their own folder, so this link is what lets them see your theme, and theme switches come through it with nothing to copy.

## Install

1. Add the plugin:

   ```bash
   omarchy plugin add https://github.com/ninjaman0722/omarchy-web-theme --enable
   ```

2. Load the extension into your browser. This is a one-time step; browsers don't let anything else do it for you.
   1. Open `chrome://extensions` (or `brave://extensions`).
   2. Turn on **Developer mode** (top right).
   3. Click **Load unpacked**, press `Ctrl+L`, type `~/.local/share/omarchy-web-theme/extension` and pick it.

Open tabs pick up a theme switch the next time you focus them.

After `omarchy plugin update`, the shell reloads the plugin, which copies the new version into the same folder. Then click the reload icon on the extension's card in `chrome://extensions`, and reload open tabs.

## Use

- Click the toolbar button to turn the theme off or on for the current site. The badge shows `off` while it's off.

## Remove

1. In `chrome://extensions`, click **Remove** on Omarchy Web Theme.
2. Remove the plugin and the installed extension:

   ```bash
   omarchy plugin remove ninjaman0722.web-theme
   rm -r ~/.local/share/omarchy-web-theme
   ```

Nothing else is written.

## Permissions and privacy

- The extension runs on every page (it has to, to recolor it) and asks for `storage` (the list of sites you turned it off for) and `activeTab` (for the toolbar button).
- It makes no network requests and collects nothing. The palette is read from a file in its own folder.
- The shell service runs `sync-extension.sh` once when the shell starts. It writes only to `~/.local/share/omarchy-web-theme/extension`: the extension's files (only when they changed), plus a `colors.toml` symlink to `~/.local/state/omarchy/current/theme/colors.toml`. It does nothing after that.

## Known limits

- Images, video, canvas, logos and the browser's own tooltips keep their colors. Decorative "ambient" glows (stretched blurred canvases, like YouTube's ambient mode) are hidden.
- Colors shown only while the mouse is held down aren't adjusted. Hovering a container with more than 400 elements inside only redoes the container itself.
- Closed shadow DOM, and `::before`/`::after` inside shadow DOM, are left alone.
- Inside rich-text editors (mail compose, comment boxes, wikis) only the editor box is themed, so nothing is ever saved into what you write. Text the site colors explicitly inside an editor keeps its color.
- Printing uses the site's own colors.
- Colors a site changes by script without touching the page's elements (CSS rules inserted directly, a checkbox unchecked by code) show once you move the mouse over them.
- Heavy sites can flash their original colors briefly while loading.
- If a site looks wrong, turn the theme off for that site with the toolbar button.

## Dependencies

None to install. The service uses `sh` and coreutils (`cp`, `cmp`, `mv`, `ln`, `readlink`). The tests need Node.js and `chromium`.

## Development

`extension/` isn't loadable as it is: its manifest is kept as `browser-manifest.json`, because the plugin marketplace allows only one `manifest.json` per repository (Omarchy's). `sync-extension.sh` installs it as `manifest.json`.

The tests load a copy of the extension in headless Chromium with a fixed Nord palette, so they don't touch your live one:

```bash
node test/smoke.mjs        # pages get repainted, and a palette swap is picked up
node test/regressions.mjs  # one check per bug fixed so far; all should PASS
node test/sweep.mjs        # 20 large sites, extension off vs on: page errors and scroll cost (~5 min, needs network)
omarchy plugin validate .
```

## License

MIT
