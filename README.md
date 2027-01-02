# Web Theme for Omarchy

Repaints every website with your current Omarchy theme, and follows you when you switch themes.

![A Wikipedia article as it ships, and with the Nord, Tokyo Night and Gruvbox themes](preview.png)

It has two parts:

- **A browser extension** (`extension/`) for Chromium, Brave, Vivaldi, Helium and Microsoft Edge. Google Chrome also works, with a few extra steps, and so do Firefox, Zen, LibreWolf, Floorp, Waterfox and Ladybird, with an add-on from Mozilla's store. It reads each element's colors, works out what each color is for (page background, card, strong or faint text, accent, border) and swaps it for the matching color in your theme. Sites stay readable and keep their structure: cards, outlines and hover states still show.
- **An Omarchy shell service** (`Service.qml` and its two scripts) that adds the extension to your browsers. It copies the extension to `~/.local/share/omarchy-web-theme/extension` and links its `colors.toml` to your current theme's palette. Browser extensions can only read files in their own folder, so this link is what lets them see your theme, and theme switches come through it with nothing to copy. Firefox doesn't allow such a link, so there a small script (`firefox-host.sh`) hands the add-on your theme.

## Supported browsers

From fully automatic to not planned:

| Support | Browsers | What you do after installing the plugin |
|---|---|---|
| **Automatic** | Chromium (ungoogled-chromium too), Brave, Brave Origin, Vivaldi, Helium | Restart the browser |
| **One extra step** | Firefox, Firefox Developer Edition, Firefox ESR, Zen, LibreWolf, Floorp, Waterfox | [Get the add-on](#firefox-zen-librewolf-floorp-and-waterfox-one-add-on) from Mozilla's store |
| **One extra step** | Microsoft Edge | [Turn on Developer mode](#microsoft-edge-one-switch), then restart it |
| **By hand** | Google Chrome, Opera | [Load the extension yourself](#google-chrome-a-few-extra-steps), once |
| **By hand** | Ladybird\* | [Install the add-on from a file](#ladybird-the-same-add-on-from-a-file), again for each new version |
| **Not planned, unless people ask** | Glide, Vivaldi Snapshot, Cromite | Not set up by the plugin |
| **Not planned, unless people ask** | Mullvad Browser, FireDragon, IceCat, Yandex Browser | Not tested |

\* Ladybird itself is in alpha, and its add-on support is brand new. Web Theme works there today, but a Ladybird update could easily break it.

Want one from the last two rows, or one that isn't listed? [Open an issue](https://github.com/ninjaman0722/omarchy-web-theme/issues/new).

## Install

```bash
omarchy plugin add https://github.com/ninjaman0722/omarchy-web-theme --enable
```

Then restart your browser when the notification asks for it (it names your default one; the others need a restart too): close all of its windows, then open it again. Web apps (such as WhatsApp or Google Messages) are windows of the same browser, and it keeps running until they're closed too. That's all for **Chromium (ungoogled-chromium too), Brave, Brave Origin, Vivaldi and Helium**: the plugin adds the extension to the `--load-extension=` line in their flags files (such as `~/.config/chromium-flags.conf`), the same way Omarchy loads its own extensions.

Pages you can see follow a theme switch by themselves, usually within a second (two to three seconds in Firefox and Zen). Big pages take the longest. Other tabs follow when you open them.

Themes you made or installed yourself work too, including older ones that name their colors `color0` to `color15`.

### Firefox, Zen, LibreWolf, Floorp and Waterfox: one add-on

Install the plugin as above, then get [Web Theme for Omarchy](https://addons.mozilla.org/firefox/addon/web-theme-for-omarchy/) from Mozilla's store, once in each of these browsers you use. If one of them is your default browser, a notification opens that page for you. There's nothing to restart. The add-on needs Firefox 153 or newer, and gets your theme from the plugin. If you turn off or remove the plugin, it keeps the last theme it got until you turn off or remove the add-on too.

Private windows are left alone unless you allow the add-on there: `about:addons`, **Web Theme for Omarchy**, **Run in Private Windows**.

Firefox Developer Edition and Firefox ESR work the same way. What this page says about Firefox and Zen goes for all of these. Other browsers built on Firefox aren't supported yet.

### Ladybird: the same add-on, from a file

Ladybird is still an early version, and so is its support for add-ons, so expect rough edges. Mozilla's store has no install button for it:

1. On the [add-on's page](https://addons.mozilla.org/firefox/addon/web-theme-for-omarchy/), click **Download file** (the small link under the big button).
2. Go to `about:extensions`, click **Install or update from file** and pick that file.

Ladybird doesn't update add-ons by itself: do the same again for a new version.

### Microsoft Edge: one switch

The plugin sets Edge up too, but Edge turns such extensions off again the second time it starts, unless you allow them: go to `edge://extensions`, turn on **Developer mode** (bottom left), then close all Edge windows and open it again. A notification reminds you if Edge is your default browser, or if it's set to turn the extension off.

### Google Chrome: a few extra steps

Chrome ignores that line, so there you load the extension by hand, once. If Chrome is your default browser, a notification offers to help: clicking it copies the folder's path, shows these steps and opens Chrome. Leave Developer mode on afterwards: without it, Chrome turns the extension off.

1. Go to `chrome://extensions`. Other programs aren't allowed to open that page for you.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked**, press `Ctrl+L`, paste the path and press Enter. Without the notification, type `~/.local/share/omarchy-web-theme/extension`.
4. Click **Choose**. The folder may be shown as empty, because only folders are listed; that's fine.

The same steps work in **Opera** (its page is `opera://extensions`), and should in other up-to-date Chromium-based browsers. Use them too if the plugin found something unexpected in your flags file and left it alone (the shell's log says so).

## Use

Click the toolbar button for a small popup with two switches:

- **The site you're on:** turns the theme off or on there and reloads the page. While it's off, the button is grey and the popup is plain dark or light, like the site.
- **Icons from other servers:** turn this on if a site's icons stay dark (Gmail's do). It's off by default because of what those servers get to see: read [Permissions and privacy](#permissions-and-privacy) first.

There's also a keyboard shortcut for the first one. It has no key until you pick one: go to `chrome://extensions/shortcuts` (in Firefox and Zen: `about:addons`, the gear, **Manage Extension Shortcuts**) and set **Turn the theme on or off for this site**.

If you don't see the button, open the browser's extensions menu (the puzzle piece) and pin it.

## Update

```bash
omarchy plugin update ninjaman0722.web-theme --yes
```

Then close all of the browser's windows, web apps included, and open it again. If you loaded the extension by hand, click the reload icon on its card in `chrome://extensions` instead, and reload open tabs.

Firefox and Zen update the add-on by themselves, and use the new version after their next restart. The command above updates the script it gets your theme from.

What changed in each version is under [Releases](https://github.com/ninjaman0722/omarchy-web-theme/releases).

## Remove

```bash
omarchy plugin remove ninjaman0722.web-theme
```

A few seconds later the plugin's entry is gone from the flags files, and the extension is gone the next time the browser starts. If you loaded it by hand, click **Remove** on its card in `chrome://extensions`. In Firefox and Zen, remove the add-on in `about:addons`.

To delete the extension's files too, run this at least 10 seconds after the first command: `rm -r ~/.local/share/omarchy-web-theme`

If your browser says "Failed to load extension" when it starts, its flags file still has the entry. Take `~/.local/share/omarchy-web-theme/extension` (written out in full there) off the `--load-extension=` line.

To keep the plugin but not have it in one browser, take the entry out of that browser's flags file. It won't be added again unless you turn the plugin off and on. `omarchy plugin disable ninjaman0722.web-theme` takes it out of all of them.

If the theme is gone after you reinstalled a browser or ran `omarchy refresh chromium`, its flags file was replaced. To have the entry added again: `rm ~/.local/share/omarchy-web-theme/.browsers && omarchy restart shell`

## Permissions and privacy

- The extension runs on every page (it has to, to recolor it) and asks for `storage` (the list of sites you turned it off for, the icons setting, and a copy of the last palette so pages are themed sooner) and `activeTab` (so the button's popup can tell which site you're on). In Chromium-based browsers it also asks for `scripting` and access to all sites, for one thing: a page the browser starts with, such as a web app or a link from another program, can open before the extension is ready, and this lets it theme that page after all.
- It collects nothing. The palette is read from a file in its own folder.
- In Firefox and Zen it also asks for `nativeMessaging`, to get the palette from `firefox-host.sh`. While a page is visible, the browser starts that script about once a second. It prints your current theme's `colors.toml`, reads nothing else, and takes no instructions from the add-on.
- Small icons and logos from the site itself are read so they can be repainted. Images on the page are read as they're shown, including ones another server explicitly shares with the site, and CSS backgrounds are taken from the browser's cache, so nothing is requested for this. A background the browser didn't keep, or that came through a redirect, keeps its colors.
- With **Icons from other servers** turned on (it's off by default), the extension also asks other servers for small icons the page shows, a second time. Those requests carry no cookies and not the page's address, but the browser always includes the site's name (such as `https://mail.google.com`), so those servers can see which site you're on, and your IP address. Usually they already saw both when the page loaded the icon. The exception: a site's security policy (CSP) can forbid an image, and these requests don't follow that policy. If someone managed to plant their own HTML or CSS in such a site, they could use this to send information from the page to their server. Leave it off if that worries you.
- The shell service runs `sync-extension.sh` once when the shell starts. It writes only to `~/.local/share/omarchy-web-theme/extension`: the extension's files (only when they changed), a `colors.toml` symlink to `~/.local/state/omarchy/current/theme/colors.toml`, and `.installed`, a list of checksums of the files it put there. It replaces or removes only files it installed itself. If it finds something else in their place, or if that folder is a symlink or can be written to by another account, it changes nothing and logs a warning.
- `browser-flags.sh` runs after that. In `~/.config/chromium-flags.conf`, `brave-flags.conf`, `brave-origin-flags.conf`, `vivaldi-stable.conf`, `helium-browser-flags.conf` and `microsoft-edge-stable-flags.conf` it adds that folder to the `--load-extension=` line (or adds the line if there is none) and changes nothing else. If one of these browsers is installed without such a file, it makes one, and deletes it again on removal unless you've added to it. It does this once per file, noted in `~/.local/share/omarchy-web-theme/.browsers`. If a file isn't private to you, or has a line it doesn't understand, it leaves it alone and logs a warning. If Firefox, Ladybird or one of the other browsers that use the add-on is installed, it also puts one file in `~/.mozilla/native-messaging-hosts`, `ninjaman0722.web_theme.json`, which tells them where `firefox-host.sh` is and that only this add-on may use it. When the shell unloads the plugin, it checks a few seconds later whether the plugin was removed or turned off, and if so takes its entry and that file out again. It shows one notification, about your default browser (or, if that's one it doesn't know, one for the browsers it set up and one for Google Chrome if you have it). Clicking one opens that browser (Chrome's first one also copies the folder's path); none changes any of the browser's own files. To see whether the extension still needs Developer mode or loading by hand there, it looks in Edge's and Chrome's `Preferences` files (in `~/.config/microsoft-edge` and `~/.config/google-chrome`) for two things: this extension's entry and the Developer mode switch. It only reads them, and nothing leaves your computer. For Firefox and the browsers built on it, it only checks whether the add-on's file is in a profile, and for Ladybird whether the add-on is in its list of installed ones. If something is still missing, the notification comes back when the shell starts, at most once a day and three times in all per browser.

## What it leaves alone

- **Photos, video, canvas and the browser's own tooltips** keep their colors. The one exception: decorative "ambient" glows around videos (like YouTube's ambient mode) are hidden, because they'd show as a dark block.
- **Colors that mean something.** Discord roles, GitHub labels, calendar entries and chart lines keep their own hue, so you can still tell them apart. They're only toned to fit the theme, so a color picker or a product's color swatches aren't exact.
- **What you write.** In rich-text editors (mail, comment boxes, wikis) nothing is written into your text. Text you gave a color is repainted on screen only.
- **Printing and copying** use the site's own colors. Text you drag goes without colors, unless you move it inside an editor.

## Known limits

- In Opera, the filled part of some progress and poll bars is too faint.
- Some icons and logos keep their colors: ones with several colors, ones the browser won't let the extension read, and ones from other servers unless you turn that on (see [Use](#use)). Very icon-heavy pages can reach a limit, after which the rest keep theirs. In Helium, so do larger logos and shared icon files: its fingerprinting protection makes the recolored copies too big.
- If a script changes colors without touching the page's elements, the new color can show untouched, or not at all, until you move the mouse over it.
- When hovering or changing one element recolors another, that can be missed if the site loads its CSS from another domain, or if the two sit next to each other.
- In Firefox and Zen, text selected with **Select All** from the right-click menu, or inside some web components, can bring a few theme colors along when you paste it with a middle click. Ctrl+A, selecting with the mouse, and normal copy and paste don't.
- Very large pages (YouTube, Amazon) take more processor time to load.
- Rarely, a site that reads its own colors, waits for a color fade to finish, or redraws itself on every change can misbehave or slow down. Turn the theme off for that site with the toolbar button.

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
- **Your browser and its version**, and the extension's version (at the top right of the toolbar button's popup).
- **Other extensions that change how pages look**, such as Dark Reader.

Issues are public. Crop or cover names, addresses, messages and anything else private in your screenshots and links.

If something you wrote was changed or lost, or a site stopped working, put that in the title. Those get fixed before wrong colors. If you can, include the text before and after, using made-up text.

If it's a single icon or button, this helps a lot: right-click it, choose **Inspect**, then right-click the highlighted line, choose **Copy > Copy element**, and paste it into the issue. Check it for private text first.

## Dependencies

None to install. The service uses `sh`, coreutils, `awk`, `jq`, `wl-copy` and Omarchy's own commands, which all come with Omarchy. The tests need Node.js and `chromium`.

## Development

`extension/` isn't loadable as it is: its manifest is kept as `browser-manifest.json`, because the plugin marketplace allows only one `manifest.json` per repository (Omarchy's). `sync-extension.sh` installs it as `manifest.json`.

Colors are applied through shared style rules and a `data-owt` attribute on each element, not as inline styles, so a page that reads or saves its own HTML doesn't pick up theme colors. At most it saves the `data-owt` attributes, which do nothing by themselves. Inline colors are used only for the box of a rich-text editor, elements around it that have a style of their own, elements the site forces a color on with `!important` (in their own style or in a cascade layer), and anything past 500 different color combinations on one page.

`./firefox-pack.sh <out.zip>` makes the package for Mozilla's store. It's the same code: only the manifest differs.

The toolbar icon is drawn by `background-6.js` in the current theme's colors. The PNGs are for places that need a fixed image, such as the extensions page, and are made from the drawings in `art/` with `rsvg-convert`.

The tests load a copy of the extension in headless Chromium with a fixed Nord palette, so they don't touch your live one:

```bash
node test/smoke.mjs        # pages get repainted, and a palette swap is picked up
node test/regressions.mjs  # one check per bug fixed so far; all should PASS
node test/start.mjs        # the page a browser starts with is themed too
sh test/sync.sh            # the installer only ever touches its own files
sh test/flags.sh           # the flags files and Firefox's: only our entry is added, and taken out again
node test/flash.mjs        # how long a page shows its own colors while loading
node test/sweep.mjs        # 20 large sites, extension off vs on: page errors, load and scroll cost (~5 min, needs network)
omarchy plugin validate .
```

## License

MIT
