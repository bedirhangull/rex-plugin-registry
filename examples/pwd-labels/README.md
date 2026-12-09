# PWD Labels

Labels every terminal with the folder it is in and updates the label as you change directory, so tabs and panes say `api` or `website` instead of `zsh`.

## Install

```sh
mkdir -p ~/.config/rex/plugins/pwd-labels && curl -fsSL https://raw.githubusercontent.com/bedirhangull/rex-plugin-registry/main/examples/pwd-labels/pwd-labels.lua -o ~/.config/rex/plugins/pwd-labels/pwd-labels.lua
```

## Use

This is a script that keeps running and listens for events, so start it with `rex do`:

```sh
rex do ~/.config/rex/plugins/pwd-labels/pwd-labels.lua --all
```

`--all` labels terminals in every session, including ones created later. Leave it out to label only the session you run it in. Press Ctrl-C to stop.

Your home folder is labeled `~`.
