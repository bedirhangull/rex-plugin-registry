# Rex plugin registry

The list of community plugins for the [Rex](https://www.superlogical.com/rex) terminal. Every plugin shown in the [Rex plugin marketplace](https://rexpluginmarketplace.com) is one JSON file in [`plugins/`](plugins).

The registry holds listings only. A plugin's code lives in its author's own repository.

This is a community project. It is not affiliated with or endorsed by Superlogical.

## Add your plugin

Your plugin needs a public GitHub repository with a license and a README that explains how to install it. Then pick one:

- **Fill in the form.** [Open a "Submit a plugin" issue](https://github.com/bedirhangull/rex-plugin-registry/issues/new?template=submit-plugin.yml). A bot checks it and opens the pull request for you. If something is wrong it tells you what to fix, and editing the issue runs the check again.
- **Open a pull request.** Add `plugins/<id>.json` yourself. [CONTRIBUTING.md](CONTRIBUTING.md) has the steps.

A maintainer reviews the pull request. Once it is merged, the plugin is published within a few minutes.

People install listed plugins with one command, `rexpkg install <id>`, when the listing lets them. [Make your plugin installable with rexpkg](#make-your-plugin-installable-with-rexpkg) says what that takes. For most plugins it is nothing more than the install steps in the example below.

**Working with a coding agent?** [AGENTS.md](AGENTS.md) is written for it. It covers how to write a plugin, how to test it and how to list it. Paste this to start:

```
Read https://raw.githubusercontent.com/bedirhangull/rex-plugin-registry/main/AGENTS.md and help me build and publish a Rex plugin.
```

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

Rex has no plugin manager of its own. It loads `~/.config/rex/init.lua`, and `require` loads other Lua files beside it. The convention this registry recommends:

1. Put the plugin in `~/.config/rex/plugins/<id>/`, with `init.lua` as its entry point.
2. Load it from `~/.config/rex/init.lua` with `require("plugins.<id>")`. If the plugin takes options, export a `setup` function: `require("plugins.<id>").setup{ ... }`.
3. Run `rex config reload`.

Scripts and event handlers are not loaded from `init.lua`. They are started with `rex do path/to/script.lua`.

### With rexpkg

[rexpkg](https://github.com/bedirhangull/rexpkg) does those steps for you:

```sh
brew install bedirhangull/tap/rexpkg
rexpkg init                 # adds one require line to your init.lua
rexpkg install <id>
```

It pins each plugin to a commit, checks the result with `rex config check` before Rex loads it, and undoes the change if the plugin fails to load. `rexpkg update` shows what changed upstream before it applies anything, and `rexpkg remove` takes a plugin out again.

The marketplace shows `rexpkg install <id>` for every plugin rexpkg can install, and the listing's own steps for the rest. Plugins with their own installer stay welcome; they're installed by hand, as their listing says.

## Make your plugin installable with rexpkg

rexpkg never runs a listing's install commands. It installs a plugin in one of two ways.

**From the listing.** This covers a plugin that is Lua in one folder, which is most of them. An `action` or `keymap` plugin installs with rexpkg when its entry has:

- `install.command`: `git clone <the plugin's repository> ~/.config/rex/plugins/<id>`, with `init.lua` at the root of the repository or at the entry's `path`. A single-file plugin can instead download its one `.lua` file from its own repository on `raw.githubusercontent.com` with `curl`.
- `install.config`: a single `require("plugins.<id>")` line, optionally with `.setup{ ... }`. The options in it become the plugin's starting options.

**From a recipe.** A plugin that needs more than that, such as a helper command beside its Lua or a program built for each platform, installs from a recipe: [`recipes/<id>.json`](recipes), a short file that says which files go where. A maintainer writes it, so the plugin's author does not have to change the repository. An example:

```json
{
  "$schema": "https://bedirhangull.github.io/rex-plugin-registry/recipe.schema.json",
  "module": "rex-worktree",
  "files": {
    "lua/init.lua": "lua/rex-worktree/init.lua",
    "bin/rex-wt": "bin/rex-wt"
  },
  "bin": ["rex-wt"],
  "replace": {
    "lua/rex-worktree/init.lua": { "@BINDIR@": "{bin}" }
  },
  "notes": ["rex-wt needs python3 and git."]
}
```

rexpkg arranges the plugin as `plugins/<id>/`, with its Lua under `lua/` and its commands under `bin/`, puts `plugins/<id>/lua` on `package.path`, and loads `module`.

| Field | Required | Notes |
| --- | --- | --- |
| `module` | yes | The Lua module to `require`. After copying, it has to be at `lua/<module>.lua` or `lua/<module>/init.lua`. |
| `files` | no | A file or folder in the repository, and where it goes in the plugin's folder. Leave it out to copy everything. |
| `bin` | no | Commands in the plugin's `bin/` to link into the person's bin folder, `~/.local/bin` by default. rexpkg leaves a name alone when something else already has it. |
| `replace` | no | Placeholders to fill in: a file, then each placeholder and its text. `{dir}` is the plugin's folder and `{bin}` its `bin/`. |
| `options` | no | The Lua table `setup` starts with, in place of the listing's. `{dir}` and `{bin}` work here too. |
| `notes` | no | Up to four lines shown after an install: what is left to the person, what the plugin binds or needs. |
| `release` | no | Take the files from the repository's latest GitHub release instead of its source: `asset` (a `.tar.gz` name with `{tag}`, `{version}`, `{os}`, `{arch}`), `checksums` (the release's SHA-256 list, which the archive has to match) and `strip`. |

The full rules are in [`schema/recipe.schema.json`](schema/recipe.schema.json). To ask for a recipe, say so in your submission, or add the file to your pull request.

A recipe cannot run anything. A plugin that needs a build step, a background service, or changes to files outside its own folder keeps its own install steps, and so does a program that only talks to Rex from outside.

Publish works all of this out for every plugin and sets `rexpkg` in `registry.json`, with the recipe beside it. The Validate check on a pull request says which way rexpkg sees the plugin, and why not when it can't install it.

## Layout of a plugin repository

```
rex-project-picker/
├── init.lua      entry point, returns a table
├── README.md     what it does, how to install it, its options
└── LICENSE
```

`init.lua` returns a table. A plugin that takes options exports `setup`:

```lua
local M = {}

function M.setup(opts)
  opts = opts or {}

  rex.action{
    name  = "scratch",
    title = "Open Scratch Window",
    run   = function()
      local _, err = rex.session.new_window{
        layout = rex.layout.block{ flavor = "com.superlogical.terminal.shell" },
      }
      if err ~= nil then error(err, 0) end
    end,
  }

  if opts.key then rex.bind(opts.key, "scratch") end
end

return M
```

- A `script` or `events` plugin is a single Lua file that people run with `rex do`. Name it after the plugin, for example `pwd-labels.lua`.
- Several plugins can share one repository. Give each its own folder and set `path` in its entry.
- People install from your default branch, so keep it working. `rex config check path/to/init.lua` loads a file without changing anything and reports mistakes.

## What is in this repository

```
plugins/      one <id>.json per listed plugin, and nothing else
recipes/      one <id>.json for each plugin rexpkg installs from a recipe
schema/       plugin.schema.json and recipe.schema.json, the rules those files have to meet
scripts/      validate, build, the reader for the issue form, and the rexpkg rules
.github/      the issue forms, the pull request template and the workflows
AGENTS.md     the guide a coding agent reads to build and list a plugin
```

`main` is protected. Nothing is pushed to it directly: every change arrives as a pull request, the Validate check has to pass, and merges are squashed.

## How it works

```
issue form ─┐
            ├─▶ pull request ─▶ validate ─▶ merge ─▶ publish ─▶ registry.json ─▶ marketplace
pull request┘
```

- **Validate** runs on every pull request: the schema, file names, duplicate names, whether the repository and path exist, and every recipe. It warns when a plugin has moved on from its recipe. Its job summary also says whether rexpkg can install each changed plugin, and why not. That part never fails the check.
- **Submission** turns a "Submit a plugin" issue into a pull request, and replies with whether rexpkg can install the plugin as listed.
- **Publish** runs on every merge and once a day. It builds [`registry.json`](https://bedirhangull.github.io/rex-plugin-registry/registry.json) with star counts, dates, recipes and the `rexpkg` flag, and publishes it to GitHub Pages. The marketplace and rexpkg read that file.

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

The tooling is [MIT](LICENSE). Each listed plugin has its own license, named in its entry.
