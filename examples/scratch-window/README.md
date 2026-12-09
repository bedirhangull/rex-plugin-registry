# Scratch Window

Adds an **Open Scratch Window** action to Rex: a new window with a fresh shell, for the command you do not want in your current layout.

## Install

```sh
mkdir -p ~/.config/rex/plugins/scratch-window && curl -fsSL https://raw.githubusercontent.com/bedirhangull/rex-plugin-registry/main/examples/scratch-window/init.lua -o ~/.config/rex/plugins/scratch-window/init.lua
```

Add this to `~/.config/rex/init.lua`, then run `rex config reload`:

```lua
require("plugins.scratch-window").setup{ key = "shift+cmd+s" }
```

## Use

Press the key, search for "Open Scratch Window" in the command palette, or run `rex do scratch`.

| Option | What it does |
| --- | --- |
| `key` | Binds the action to a key. Leave it out to use the palette only. |
| `cwd` | Directory the shell starts in. `rex do scratch cwd=/tmp` overrides it for one run. |
