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

- The extension runs on every page (it has to, to recolor it) and asks for `storage` (the list of sites you turned it off for, and a copy of the last palette so pages are themed sooner) and `activeTab` (for the toolbar button).
- It makes no network requests and collects nothing. The palette is read from a file in its own folder.
- The shell service runs `sync-extension.sh` once when the shell starts. It writes only to `~/.local/share/omarchy-web-theme/extension`: the extension's files (only when they changed), a `colors.toml` symlink to `~/.local/state/omarchy/current/theme/colors.toml`, and `.installed`, a list of checksums of the files it put there. It replaces or removes only files it installed itself. If it finds something else in their place, or if that folder is a symlink or can be written to by another account, it changes nothing and logs a warning. It does nothing after that.

## Known limits

- Photos, video, canvas and the browser's own tooltips keep their colors. Small icons and logos that are images are repainted when they're one color, or have lettering in one dark or light tone. That takes reading the image: icons from another server are requested a second time, without cookies, and stay as they are if that server doesn't allow it. Decorative "ambient" glows (stretched blurred canvases, like YouTube's ambient mode) are hidden.
- Hovering a container with more than 400 elements inside only redoes the container itself, so a color its contents take on at that moment shows as the site made it.
- Inside rich-text editors (mail compose, comment boxes, wikis) nothing is written into what you type. Text with its own color is repainted on screen only.
- Printing uses the site's own colors. Copied text takes the site's colors along, dragged text takes none, except that text moved inside an editor keeps the colors you gave it.
- Colors aren't written into a page's own styles, but a page that saves its own HTML can save the `data-owt` markers they're attached to. They do nothing by themselves. Four kinds of elements still get inline colors: the box of a rich-text editor, elements around it that have a style of their own, elements whose own style uses `!important`, and anything past 500 different color combinations on one page.
- A page that asks the browser for an element's computed color gets the theme's color.
- A page that redraws itself whenever any attribute changes can keep redrawing, which costs processor time. Turn the theme off for that site.
- A page that waits for a color fade to finish before doing something may wait forever. Other fades aren't affected.
- Colors a site changes by script without touching the page's elements (CSS rules inserted directly, a checkbox unchecked by code) show once you move the mouse over them.
- When one element's state recolors a different one (`.on ~ .panel`), it's missed if the site loads that CSS from another domain.
- A web component that replaces its own stylesheets while open loses the theme until you move the mouse over it. Inside components, colors a site forces with `!important` in a cascade layer stay as they are.
- The first page after starting the browser can flash briefly.
- Theming happens while the page loads, which costs processor time on very large pages (YouTube, Amazon).
- If a site looks wrong, turn the theme off for that site with the toolbar button.

## Dependencies

None to install. The service uses `sh` and coreutils (`cp`, `cmp`, `mv`, `ln`, `readlink`). The tests need Node.js and `chromium`.

## Development

`extension/` isn't loadable as it is: its manifest is kept as `browser-manifest.json`, because the plugin marketplace allows only one `manifest.json` per repository (Omarchy's). `sync-extension.sh` installs it as `manifest.json`.

The tests load a copy of the extension in headless Chromium with a fixed Nord palette, so they don't touch your live one:

```bash
node test/smoke.mjs        # pages get repainted, and a palette swap is picked up
node test/regressions.mjs  # one check per bug fixed so far; all should PASS
sh test/sync.sh            # the installer only ever touches its own files
node test/flash.mjs        # how long a page shows its own colors while loading
node test/sweep.mjs        # 20 large sites, extension off vs on: page errors, load and scroll cost (~5 min, needs network)
omarchy plugin validate .
```

## License

MIT
