# Web Theme for Omarchy

Repaints every website with your current Omarchy theme, and follows you when you switch themes.

![A Wikipedia article as it ships, and with the Nord, Tokyo Night and Gruvbox themes](preview.png)

It has two parts:

- **A browser extension** (`extension/`) for Chromium, Brave, Vivaldi, Helium and Microsoft Edge. Google Chrome also works, with a few extra steps. It reads each element's colors, works out what each color is for (page background, card, strong or faint text, accent, border) and swaps it for the matching color in your theme. Sites stay readable and keep their structure: cards, outlines and hover states still show.
- **An Omarchy shell service** (`Service.qml` and its two scripts) that adds the extension to your browsers. It copies the extension to `~/.local/share/omarchy-web-theme/extension` and links its `colors.toml` to your current theme's palette. Browser extensions can only read files in their own folder, so this link is what lets them see your theme, and theme switches come through it with nothing to copy.

## Install

```bash
omarchy plugin add https://github.com/ninjaman0722/omarchy-web-theme --enable
```

Then restart your browser when the notification asks for it (it names your default one; the others need a restart too): close all of its windows, then open it again. Web apps (such as WhatsApp or Google Messages) are windows of the same browser, and it keeps running until they're closed too. That's all for **Chromium, Brave, Brave Origin, Vivaldi and Helium**: the plugin adds the extension to the `--load-extension=` line in their flags files (such as `~/.config/chromium-flags.conf`), the same way Omarchy loads its own extensions.

Open tabs pick up a theme switch the next time you focus them.

### Microsoft Edge: one switch

The plugin sets Edge up too, but Edge turns such extensions off again the second time it starts, unless you allow them: go to `edge://extensions`, turn on **Developer mode** (bottom left), then close all Edge windows and open it again. If Edge is your default browser, a notification reminds you.

### Google Chrome: a few extra steps

Chrome ignores that line, so there you load the extension by hand, once. If Chrome is your default browser, a notification offers to help: clicking it copies the folder's path, shows these steps and opens Chrome.

1. Go to `chrome://extensions`. Other programs aren't allowed to open that page for you.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked**, press `Ctrl+L`, paste the path and press Enter. Without the notification, type `~/.local/share/omarchy-web-theme/extension`.
4. Click **Choose**. The folder may be shown as empty, because only folders are listed; that's fine.

The same steps should work in other Chromium-based browsers (not tested), or if the plugin found something unexpected in your flags file and left it alone (the shell's log says so).

## Use

- Click the toolbar button to turn the theme off or on for the current site. The badge shows `off` while it's off.
- If a site's icons stay dark (Gmail's do), right-click the toolbar button and turn on **Repaint icons from other servers**. It's off by default because of what those servers get to see: read [Permissions and privacy](#permissions-and-privacy) first.

## Update

```bash
omarchy plugin update ninjaman0722.web-theme
```

Then close all of the browser's windows, web apps included, and open it again. If you loaded the extension by hand, click the reload icon on its card in `chrome://extensions` instead, and reload open tabs.

### What's new in 0.4.1

- Vivaldi, Helium and Microsoft Edge are set up automatically too. Edge needs one switch turned on.
- More icons and logos are repainted: ones that start out hidden, such as in a phone menu, and ones the browser doesn't keep in its cache. Logos grow with the window.
- Form fields change color as you type, and the area behind dialogs that fade in is themed.
- Tabs opened while a site was turned off get the theme once it's on again.
- Web components that swap their stylesheets get the theme back within a second.

Older versions are in the [commit history](https://github.com/ninjaman0722/omarchy-web-theme/commits/main).

## Remove

```bash
omarchy plugin remove ninjaman0722.web-theme
```

A few seconds later the plugin's entry is gone from the flags files, and the extension is gone the next time the browser starts. If you loaded it by hand, click **Remove** on its card in `chrome://extensions`.

To delete the extension's files too, run this at least 10 seconds after the first command: `rm -r ~/.local/share/omarchy-web-theme`

If your browser says "Failed to load extension" when it starts, its flags file still has the entry. Take `~/.local/share/omarchy-web-theme/extension` (written out in full there) off the `--load-extension=` line.

To keep the plugin but not have it in one browser, take the entry out of that browser's flags file. It won't be added again. `omarchy plugin disable ninjaman0722.web-theme` takes it out of all of them.

If the theme is gone after you reinstalled a browser or ran `omarchy refresh chromium`, its flags file was replaced. To have the entry added again: `rm ~/.local/share/omarchy-web-theme/.browsers && omarchy restart shell`

## Permissions and privacy

- The extension runs on every page (it has to, to recolor it) and asks for `storage` (the list of sites you turned it off for, and a copy of the last palette so pages are themed sooner), `activeTab` (for the toolbar button) and `contextMenus` (for the setting in that button's menu).
- It collects nothing. The palette is read from a file in its own folder.
- Small icons and logos from the site itself are read so they can be repainted. Images on the page are read as they're shown, including ones another server explicitly shares with the site, and CSS backgrounds are taken from the browser's cache, so nothing is requested for this. A background the browser didn't keep, or that came through a redirect, keeps its colors.
- With **Repaint icons from other servers** turned on (it's off by default), the extension also asks other servers for small icons the page shows, a second time. Those requests carry no cookies and not the page's address, but the browser always includes the site's name (such as `https://mail.google.com`), so those servers can see which site you're on, and your IP address. Usually they already saw both when the page loaded the icon.
- The shell service runs `sync-extension.sh` once when the shell starts. It writes only to `~/.local/share/omarchy-web-theme/extension`: the extension's files (only when they changed), a `colors.toml` symlink to `~/.local/state/omarchy/current/theme/colors.toml`, and `.installed`, a list of checksums of the files it put there. It replaces or removes only files it installed itself. If it finds something else in their place, or if that folder is a symlink or can be written to by another account, it changes nothing and logs a warning.
- `browser-flags.sh` runs after that. In `~/.config/chromium-flags.conf`, `brave-flags.conf`, `brave-origin-flags.conf`, `vivaldi-stable.conf`, `helium-browser-flags.conf` and `microsoft-edge-stable-flags.conf` it adds that folder to the `--load-extension=` line (or adds the line if there is none) and changes nothing else. If one of these browsers is installed without such a file, it makes one, and deletes it again on removal unless you've added to it. It does this once per file, noted in `~/.local/share/omarchy-web-theme/.browsers`. If a file isn't private to you, or has a line it doesn't understand, it leaves it alone and logs a warning. When the shell unloads the plugin, it checks a few seconds later whether the plugin was removed or turned off, and if so takes its entry out again. It shows one notification, about your default browser (or, if that's one it doesn't know, one for the browsers it set up and one for Google Chrome if you have it). Clicking the one about Chrome puts the folder's path on your clipboard and opens Chrome, and the one about Edge opens Edge; neither changes any of the browser's own files.

## Known limits

- Photos, video, canvas and the browser's own tooltips keep their colors. Small icons and logos that are images are repainted when they're one color, or have lettering in one dark or light tone. Ones that share a single image file with other icons (the name on wikipedia.org's front page) aren't. Icons from another server stay as they are unless you turn that on (see [Use](#use)), and if that server doesn't allow it. Icons that are CSS backgrounds are also missed if the browser can't hand them over from its cache (some servers' `Vary` or `no-store` headers prevent it). SVG image files with HTML inside them (`<foreignObject>`) keep their colors. There's a limit per page on how many are repainted and how much memory they take; past it, icons keep their own colors. Decorative "ambient" glows (stretched blurred canvases, like YouTube's ambient mode) are hidden.
- Hovering a container with more than 400 elements inside only redoes the container itself, so a color its contents take on at that moment shows as the site made it.
- Inside rich-text editors (mail compose, comment boxes, wikis) nothing is written into what you type. Text with its own color is repainted on screen only.
- Printing uses the site's own colors. Copied text takes the site's colors along, dragged text takes none, except that text moved inside an editor keeps the colors you gave it.
- Colors aren't written into a page's own styles, but a page that saves its own HTML can save the `data-owt` markers they're attached to. They do nothing by themselves. Four kinds of elements still get inline colors: the box of a rich-text editor, elements around it that have a style of their own, elements whose own style uses `!important`, and anything past 500 different color combinations on one page.
- A page that asks the browser for an element's computed color gets the theme's color.
- A page that redraws itself whenever any attribute changes can keep redrawing, which costs processor time. Turn the theme off for that site.
- A page that waits for a color fade to finish before doing something may wait forever. Other fades aren't affected.
- Colors a site changes by script without touching the page's elements (CSS rules inserted directly, a checkbox unchecked by code) show once you move the mouse over them.
- When one element's state recolors a different one (`.on ~ .panel`), it's missed if the site loads that CSS from another domain.
- A web component that replaces its own stylesheets while open loses the theme for up to a second. Inside components, colors a site forces with `!important` in a cascade layer stay as they are.
- The first page after starting the browser can flash briefly.
- Theming happens while the page loads, which costs processor time on very large pages (YouTube, Amazon).
- If a site looks wrong, turn the theme off for that site with the toolbar button, and please [report it](#report-a-problem).

## Report a problem

First, a quick check:

1. Make sure you're up to date: see [Update](#update).
2. Turn the theme off for the site with the toolbar button. If the problem is still there, it isn't caused by this extension.
3. See if it's one of the [known limits](#known-limits).

Then [open an issue](https://github.com/ninjaman0722/omarchy-web-theme/issues/new), one per problem, with:

- **The page's address**, and whether you have to be signed in to see it. If it's private, name the site and describe the page ("the compose window in Gmail").
- **What's wrong and how to make it happen**, step by step. Say if it only shows while loading, hovering, clicking or typing.
- **Two screenshots** of the same spot, theme on and theme off.
- **Your Omarchy theme**, and whether another theme has the problem too.
- **Your browser and its version**, and the extension's version (on its card in `chrome://extensions`).
- **Other extensions that change how pages look**, such as Dark Reader.

Issues are public. Crop or cover names, addresses, messages and anything else private in your screenshots and links.

If something you wrote was changed or lost, or a site stopped working, put that in the title. Those get fixed before wrong colors. If you can, include the text before and after, using made-up text.

If it's a single icon or button, this helps a lot: right-click it, choose **Inspect**, then right-click the highlighted line, choose **Copy > Copy element**, and paste it into the issue. Check it for private text first.

## Dependencies

None to install. The service uses `sh`, coreutils, `awk`, `jq`, `wl-copy` and Omarchy's own commands, which all come with Omarchy. The tests need Node.js and `chromium`.

## Development

`extension/` isn't loadable as it is: its manifest is kept as `browser-manifest.json`, because the plugin marketplace allows only one `manifest.json` per repository (Omarchy's). `sync-extension.sh` installs it as `manifest.json`.

The tests load a copy of the extension in headless Chromium with a fixed Nord palette, so they don't touch your live one:

```bash
node test/smoke.mjs        # pages get repainted, and a palette swap is picked up
node test/regressions.mjs  # one check per bug fixed so far; all should PASS
sh test/sync.sh            # the installer only ever touches its own files
sh test/flags.sh           # the flags files: only our entry is added, and taken out again
node test/flash.mjs        # how long a page shows its own colors while loading
node test/sweep.mjs        # 20 large sites, extension off vs on: page errors, load and scroll cost (~5 min, needs network)
omarchy plugin validate .
```

## License

MIT
