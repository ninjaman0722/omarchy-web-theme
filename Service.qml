import QtQuick
import Quickshell
import Quickshell.Io

// Installs the browser extension where the browser loads it from, and points
// it at the current Omarchy theme.
//
// A browser extension can only read files inside its own folder, so the
// extension's colors.toml is a symlink to the live theme palette; theme
// switches reach it with nothing to copy. That symlink can't live in this
// plugin folder (Omarchy refuses symlinks there, and reloads a plugin whenever
// a file in its folder changes), so on each shell start sync-extension.sh
// copies the extension to ~/.local/share/omarchy-web-theme/extension, which
// also picks up plugin updates.
//
// Fixed paths, not XDG variables: Omarchy itself always keeps the current
// theme under ~/.local/state, and the README tells users where to find the
// extension.
Scope {
  id: root

  readonly property string home: Quickshell.env("HOME")
  function localPath(name) {
    return decodeURIComponent(Qt.resolvedUrl(name).toString().replace(/^file:\/\//, ""))
  }

  // Paths are passed as arguments, never spliced into a script.
  Process {
    id: sync
    command: ["sh", root.localPath("sync-extension.sh"),
      root.localPath("extension"),
      root.home + "/.local/share/omarchy-web-theme/extension",
      root.home + "/.local/state/omarchy/current/theme/colors.toml"]
    stderr: SplitParser { onRead: function(line) { console.warn("web-theme: " + line) } }
    onExited: function(exitCode) {
      if (exitCode !== 0) console.warn("web-theme: could not copy the extension to ~/.local/share/omarchy-web-theme/extension")
      else flags.running = true
    }
  }

  // Has the browsers load it. See browser-flags.sh for what it may change.
  Process {
    id: flags
    command: root.browserFlags("add")
    stderr: SplitParser { onRead: function(line) { console.warn("web-theme: " + line) } }
  }

  function browserFlags(mode) {
    return ["sh", localPath("browser-flags.sh"), mode,
      home + "/.local/share/omarchy-web-theme/extension",
      home + "/.config",
      home + "/.config/omarchy/plugins/ninjaman0722.web-theme"]
  }

  Component.onCompleted: sync.running = true
  // Omarchy has no removal hook. This also runs when the shell reloads or quits;
  // the script waits, then acts only if the plugin's folder is gone.
  Component.onDestruction: Quickshell.execDetached(browserFlags("remove"))
}
