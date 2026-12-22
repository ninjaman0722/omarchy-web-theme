import QtQuick
import Quickshell
import Quickshell.Io

// Installs the browser extension where the browser loads it from, and points
// it at the current Omarchy theme.
//
// A browser extension can only read files inside its own folder, so the
// extension's colors.toml is a symlink to the live theme palette
// (~/.local/state/omarchy/current/theme/colors.toml); theme switches reach it
// with nothing to copy. That symlink can't live in this plugin folder (Omarchy
// refuses symlinks there, and reloads a plugin whenever a file in its folder
// changes), so on each shell start the extension is copied to
// ~/.local/share/omarchy-web-theme/extension, which also picks up plugin
// updates.
Scope {
  id: root

  readonly property string home: Quickshell.env("HOME")
  readonly property string stateHome: Quickshell.env("XDG_STATE_HOME") || (home + "/.local/state")
  readonly property string dataHome: Quickshell.env("XDG_DATA_HOME") || (home + "/.local/share")
  readonly property string palette: stateHome + "/omarchy/current/theme/colors.toml"
  readonly property string source: decodeURIComponent(Qt.resolvedUrl("extension").toString().replace(/^file:\/\//, ""))
  readonly property string target: dataHome + "/omarchy-web-theme/extension"

  // Paths are passed as arguments, never spliced into the script.
  Process {
    id: install
    command: ["sh", "-c",
      "mkdir -p -- \"$2\" && cp -f -- \"$1\"/*.js \"$1\"/*.json \"$2\"/ && ln -sfn -- \"$3\" \"$2/colors.toml\"",
      "sh", root.source, root.target, root.palette]
    onExited: function(exitCode) {
      if (exitCode !== 0) console.warn("web-theme: could not install the extension into " + root.target)
    }
  }

  Component.onCompleted: install.running = true
}
