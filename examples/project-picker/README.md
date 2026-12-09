# Project Picker

Adds an **Open Project…** action to Rex. It lists the folders inside your project directories in the command palette and opens the one you pick in a new window.

## Install

```sh
mkdir -p ~/.config/rex/plugins/project-picker && curl -fsSL https://raw.githubusercontent.com/bedirhangull/rex-plugin-registry/main/examples/project-picker/init.lua -o ~/.config/rex/plugins/project-picker/init.lua
```

Add this to `~/.config/rex/init.lua`, then run `rex config reload`:

```lua
require("plugins.project-picker").setup{
  roots = { "~/code", "~/work" },
  key   = "cmd+o",
}
```

## Use

Press the key or search for "Open Project…" in the command palette, type to filter, and press Return.

| Option | What it does |
| --- | --- |
| `roots` | Folders whose subfolders are your projects. Defaults to `{ "~/code" }`. |
| `key` | Binds the action to a key. |

The folders are listed on the machine that loads `init.lua`, using `find`. Hidden folders are skipped.
