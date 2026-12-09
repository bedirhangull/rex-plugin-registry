# Dev Layout

Adds an **Open Dev Layout** action to Rex. It opens one window split three ways: a shell on the left, your dev command at the top right and a spare shell below it.

## Install

```sh
mkdir -p ~/.config/rex/plugins/dev-layout && curl -fsSL https://raw.githubusercontent.com/bedirhangull/rex-plugin-registry/main/examples/dev-layout/init.lua -o ~/.config/rex/plugins/dev-layout/init.lua
```

Add this to `~/.config/rex/init.lua`, then run `rex config reload`:

```lua
require("plugins.dev-layout").setup{ command = "npm run dev" }
```

## Use

Search for "Open Dev Layout" in the command palette, or run it from a terminal:

```sh
rex do dev_layout cwd="$HOME/code/app" command="make watch" ratio=0.5
```

| Option | What it does |
| --- | --- |
| `command` | Typed into the top-right pane. The shell stays open when the command stops. |
| `cwd` | Directory every pane starts in. |
| `ratio` | Share of the width given to the left pane, from 0 to 1. Defaults to 0.6. |
| `key` | Binds the action to a key. |

Each option except `key` can also be passed as an argument when the action runs.
