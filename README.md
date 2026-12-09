# Rex plugin registry

The list of community plugins for the [Rex](https://www.superlogical.com/rex) terminal. Every plugin shown in the [Rex plugin marketplace](https://github.com/bedirhangull/rex-plugin-marketplace) is one JSON file in [`plugins/`](plugins).

This is a community project. It is not affiliated with or endorsed by Superlogical.

## Add your plugin

Your plugin needs a public GitHub repository with a license and a README that explains how to install it. Then pick one:

- **Fill in the form.** [Open a "Submit a plugin" issue](https://github.com/bedirhangull/rex-plugin-registry/issues/new?template=submit-plugin.yml). A bot checks it and opens the pull request for you. If something is wrong it tells you what to fix, and editing the issue runs the check again.
- **Open a pull request.** Add `plugins/<id>.json` yourself. [CONTRIBUTING.md](CONTRIBUTING.md) has the steps.

A maintainer reviews the pull request. Once it is merged, the plugin is published within a few minutes.

To change or remove a listing, open a pull request that edits or deletes its file, or [use the update form](https://github.com/bedirhangull/rex-plugin-registry/issues/new?template=update-plugin.yml).

## What an entry looks like

```json
{
  "$schema": "https://bedirhangull.github.io/rex-plugin-registry/plugin.schema.json",
  "id": "project-picker",
  "name": "Project Picker",
  "description": "Pick a project folder from the command palette and open it in a new window.",
  "type": "action",
  "repository": "https://github.com/you/rex-project-picker",
  "author": { "name": "Ada Lovelace", "github": "ada" },
  "license": "MIT",
  "tags": ["projects", "palette", "navigation"],
  "minRexVersion": "1.0",
  "install": {
    "command": "git clone https://github.com/you/rex-project-picker ~/.config/rex/plugins/project-picker",
    "config": "require(\"plugins.project-picker\").setup()"
  }
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `id` | yes | Lowercase letters, digits and hyphens. Must match the file name. It becomes the plugin's URL. |
| `name` | yes | Display name, 2 to 48 characters. |
| `description` | yes | One sentence, 16 to 160 characters. |
| `type` | yes | One of the [types](#plugin-types) below. |
| `repository` | yes | `https://github.com/owner/repo`. |
| `author` | yes | `name`, and optionally `github` (username without the @). |
| `license` | yes | SPDX identifier, such as `MIT`. |
| `path` | no | Directory inside the repository, when the plugin is not at the root. |
| `homepage` | no | Docs or demo, if it is not the repository. |
| `tags` | no | Up to six lowercase keywords. |
| `platforms` | no | Any of `macos`, `ios`, `windows`, `linux`, `freebsd`. Leave out when it works everywhere. |
| `minRexVersion` | no | Oldest Rex version it is known to work with. |
| `install` | no | `command` (shell), `config` (Lua for `init.lua`) and `run` (for scripts). Shown with copy buttons. |

The full rules are in [`schema/plugin.schema.json`](schema/plugin.schema.json). Stars, the last-updated date and the date added are filled in when the registry is published, so leave them out.

## Plugin types

| Type | What it is |
| --- | --- |
| `action` | Custom actions defined with `rex.action` and loaded from `init.lua`. They show up in the command palette and can be bound to keys. |
| `script` | A Lua script that runs once with `rex do`. |
| `events` | A Lua script that keeps running and reacts to events with `rex.on`. |
| `keymap` | Key bindings, key sequences and modes. |
| `theme` | Colors for the terminal or the app. |
| `integration` | A program, CLI tool or agent skill that talks to Rex, for example through the program status and resume protocols. |

## How plugins are installed

Rex has no plugin manager. It loads `~/.config/rex/init.lua`, and `require` loads other Lua files beside it. The convention this registry recommends:

1. Put the plugin in `~/.config/rex/plugins/<id>/`, with `init.lua` as its entry point.
2. Load it from `~/.config/rex/init.lua` with `require("plugins.<id>")`. If the plugin takes options, export a `setup` function: `require("plugins.<id>").setup{ ... }`.
3. Run `rex config reload`.

Scripts and event handlers are not loaded from `init.lua`. They are started with `rex do path/to/script.lua`.

[`examples/`](examples) has five small plugins that follow this convention. They are listed in the registry too.

## How it works

```
issue form ─┐
            ├─▶ pull request ─▶ validate ─▶ merge ─▶ publish ─▶ registry.json ─▶ marketplace
pull request┘
```

- **Validate** runs on every pull request: the schema, file names, duplicate names, and whether the repository and path exist.
- **Submission** turns a "Submit a plugin" issue into a pull request.
- **Publish** runs on every merge and once a day. It builds [`registry.json`](https://bedirhangull.github.io/rex-plugin-registry/registry.json) with star counts and dates, and publishes it to GitHub Pages. The marketplace reads that file.

## Work on the registry

Needs Node.js 22 or newer.

```sh
npm install
npm run validate              # schema, file names, duplicates
npm run validate -- --online  # also checks that repositories exist
npm run build                 # writes dist/registry.json
npm test
```

## License

The tooling and the example plugins are [MIT](LICENSE). Each listed plugin has its own license, named in its entry.
