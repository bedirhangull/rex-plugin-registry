# Contributing

## Add a plugin with a pull request

1. Fork the repository.
2. Create `plugins/<id>.json`. Start from [the example in the README](README.md#what-an-entry-looks-like). The file name must match the `id`.
3. Check it:

   ```sh
   npm install
   npm run validate
   ```

4. Open a pull request with only that file in it. One plugin per pull request. If the plugin needs a [recipe](README.md#make-your-plugin-installable-with-rexpkg), `recipes/<id>.json` goes in the same pull request.

`main` is protected, so this is the only way in, for maintainers too. The Validate check has to pass before a pull request can be merged.

If you would rather not touch git, [use the form](https://github.com/bedirhangull/rex-plugin-registry/issues/new?template=submit-plugin.yml).

## Make it installable with rexpkg

Most people install a listed plugin with `rexpkg install <id>`, and the marketplace shows that line first when it works. It works when the entry's install steps have the shape in the README's example: a `git clone` of the plugin's repository into `~/.config/rex/plugins/<id>`, and one `require("plugins.<id>")` line. [The README has the details](README.md#make-your-plugin-installable-with-rexpkg), and the Validate check's summary on your pull request says what rexpkg makes of your entry.

Try it before you open the pull request. Push the plugin, add your entry, and install from a local build into a throwaway configuration:

```sh
npm run build
mkdir -p /tmp/rexpkg-try && touch /tmp/rexpkg-try/init.lua
rexpkg init --config /tmp/rexpkg-try/init.lua --yes
rexpkg install <id> --registry dist/registry.json --config /tmp/rexpkg-try/init.lua --yes
```

Nothing there touches your own Rex configuration. rexpkg prints the actions and keys the plugin adds, which is a good last look at what people will get.

A plugin rexpkg can't install is still welcome. Its listing shows your own steps.

## What gets accepted

- The plugin does something for Rex: an action, a script, key bindings, a theme, or a tool that talks to Rex.
- The repository is public, has a license, and its README says how to install and use the plugin.
- You wrote it, or the author agreed to the listing.
- The description says what it does in one plain sentence. No marketing copy, no emoji.
- The `install` steps work when pasted into a terminal as they are.

## What gets declined or removed

- Plugins that collect data, download and run code the README does not mention, or do something other than what they say.
- Entries whose repository is gone, private or archived with no working replacement.
- Duplicate listings of the same plugin.

Anyone can report a listing with the [update form](https://github.com/bedirhangull/rex-plugin-registry/issues/new?template=update-plugin.yml).

## Writing a plugin

The README describes [how plugins are installed](README.md#how-plugins-are-installed) and [how to lay out a plugin repository](README.md#layout-of-a-plugin-repository). The Rex documentation covers the API:

- [Configuration file](https://www.superlogical.com/rex/docs/customize/config)
- [Custom actions](https://www.superlogical.com/rex/docs/customize/actions)
- [Lua scripts](https://www.superlogical.com/rex/docs/automate/lua-scripts) and [events](https://www.superlogical.com/rex/docs/automate/lua-events)
- [Lua API reference](https://www.superlogical.com/rex/docs/reference/lua)

`rex config check path/to/init.lua` loads a file without changing anything and reports mistakes. Run it before you publish.

If a coding agent is doing the writing, point it at [AGENTS.md](AGENTS.md). It has the same rules in the order an agent needs them, with examples that were checked against Rex, and a way to test a plugin without touching your own configuration.

Your repository needs no particular branch setup to be listed. People install from its default branch, though, so it is worth turning off force pushes there, and tagging a release when you want a version people can pin.

## Reviewing a submission

For maintainers. A submission arrives as a pull request, opened by its author or by the bot from the form.

1. Read the entry. It should be the only file in the pull request, apart from its recipe if it has one.
2. Open the repository it points to. Check the license and the README's install steps, and read the code to see that it does what the description says. Do not run it to find out.
3. Read the `rexpkg` part of the Validate summary. If the plugin could be installed with rexpkg and isn't, because of a detail in its install steps or because it needs a recipe, say what would change that, or add the recipe yourself.
4. Wait for `validate`. On a pull request the bot opened, it shows as a status with a link to the run. GitHub may also show a workflow waiting for approval there. That one can be left alone: it is the same check, and the status already covers it.
5. Squash and merge. The form's issue closes with it, and the plugin is published within a few minutes.

To ask for changes on a form submission, comment on the issue. When its author edits the issue, the bot updates the pull request and the check runs again.

## Writing a recipe

For maintainers, and for authors who want to send one with their plugin. A recipe, `recipes/<id>.json`, tells rexpkg how to install a plugin whose listing it can't follow. [The README lists its fields](README.md#make-your-plugin-installable-with-rexpkg).

1. Read the plugin's own installer first. A recipe copies what the installer copies, and nothing it does beyond copying: no build step, no service, no edits to other tools' files. If the plugin can't work without one of those, it doesn't get a recipe. Put what is left for the person to do in `notes`.
2. Name only the files the plugin needs at run time in `files`, with the Lua under `lua/` and the commands under `bin/`.
3. Check every name in `bin`. Each becomes a command in people's bin folder, so it has to be the plugin's own command, under the name its README uses. Never a name another tool already goes by.
4. For a plugin that ships a built program, use `release`, and only when the release has a checksum file.
5. Try it the way the section above shows, with `--bin-dir /tmp/rexpkg-try/bin` added so the commands are linked somewhere harmless. Then run `rexpkg remove <id>` with the same flags and see that the links are gone.

A recipe tracks someone else's repository, so it can fall behind. `npm run validate -- --online` warns when a file a recipe copies is gone or a release no longer has the asset it names, and rexpkg refuses such an install without changing anything. Fix the recipe when that happens.

## Changing the schema or the tooling

Open an issue first if the change affects existing entries. Run `npm test` and `npm run build` before you open the pull request.

`scripts/rexpkg.mjs` mirrors `internal/recipe/recipe.go` in [rexpkg](https://github.com/bedirhangull/rexpkg), and both test the same published registry file. A new recipe field has to reach a released rexpkg before a recipe here uses it: an older rexpkg refuses a recipe with a field it doesn't know, and tells the person to update.
