# Pane Keys

Vim-style pane keys behind a prefix, for hands that learned tmux.

| Keys | Action |
| --- | --- |
| `ctrl+a` `v` | Split right |
| `ctrl+a` `s` | Split down |
| `ctrl+a` `h` `j` `k` `l` | Focus left, down, up, right |
| `ctrl+a` `z` | Zoom the pane |
| `ctrl+a` `x` | Close the pane |

## Install

```sh
mkdir -p ~/.config/rex/plugins/pane-keys && curl -fsSL https://raw.githubusercontent.com/bedirhangull/rex-plugin-registry/main/examples/pane-keys/init.lua -o ~/.config/rex/plugins/pane-keys/init.lua
```

Add this to `~/.config/rex/init.lua`, then run `rex config reload`:

```lua
require("plugins.pane-keys").setup{ prefix = "ctrl+a" }
```

`prefix` is the key pressed first. It defaults to `ctrl+a`.

The actions these keys run are the ones Rex for Mac provides. `rex keymap` shows whether your client has them.
