# Contributing

## Add a plugin with a pull request

1. Fork the repository.
2. Create `plugins/<id>.json`. Start from [the example in the README](README.md#what-an-entry-looks-like). The file name must match the `id`.
3. Check it:

   ```sh
   npm install
   npm run validate
   ```

4. Open a pull request with only that file in it. One plugin per pull request.

`main` is protected, so this is the only way in, for maintainers too. The Validate check has to pass before a pull request can be merged.

If you would rather not touch git, [use the form](https://github.com/bedirhangull/rex-plugin-registry/issues/new?template=submit-plugin.yml).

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

1. Read the entry. It should be the only file in the pull request.
2. Open the repository it points to. Check the license and the README's install steps, and read the code to see that it does what the description says. Do not run it to find out.
3. Wait for `validate`. On a pull request the bot opened, it shows as a status with a link to the run. GitHub may also show a workflow waiting for approval there. That one can be left alone: it is the same check, and the status already covers it.
4. Squash and merge. The form's issue closes with it, and the plugin is published within a few minutes.

To ask for changes on a form submission, comment on the issue. When its author edits the issue, the bot updates the pull request and the check runs again.

## Changing the schema or the tooling

Open an issue first if the change affects existing entries. Run `npm test` and `npm run build` before you open the pull request.
