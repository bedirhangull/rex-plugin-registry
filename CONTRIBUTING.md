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

A submission arrives as a pull request, opened by its author or by the bot from the form. The **Security review** workflow takes it from there:

1. It reads the pull request through the API and checks it with `main`'s scripts. Nothing from the pull request runs.
2. It fetches the plugin's repository with git, at the newest commit of its default branch, and reads every file as text. Nothing from the plugin is built, installed or run.
3. It sends the entry and the files to Claude, in one request with no tools, and gets back a verdict, findings with file and line, and what installing the plugin changes.
4. It comments on the pull request and reports a `security-review` status: `success` when it merges, `pending` when a maintainer has to decide, `failure` when it found something harmful.

The bot merges only a pull request that adds one new entry and nothing else, is not a draft, comes from someone GitHub links to the plugin's repository (its owner, a public member of the owning organization, or someone with commits in it), installs only from that repository without sudo, has only readable files, and whose review passes with no finding above `low`. It merges with `--match-head-commit`, so a push after the review stops it, and the commit it reviewed is in the squash commit's message (`Reviewed-Commit:`). Then it starts Publish.

For maintainers, the rest:

1. Read the bot's comment. It lists every check and why it did not merge.
2. Open the repository the entry points to, at the commit the comment names, and read what the comment points at. Do not run the code to find out what it does.
3. Wait for `validate`. On a pull request the bot opened, it shows as a status with a link to the run. A first-time contributor's run waits for your approval; it is safe to approve when the pull request changes only `plugins/`.
4. Squash and merge. The form's issue closes with it, and the plugin is published within a few minutes.

To review a pull request again, for example after the plugin's author fixed something, run **Security review** from the Actions tab with the pull request's number.

### Setting up the review

The workflow needs an Anthropic API key in the repository secret `ANTHROPIC_API_KEY`. Without it, every pull request gets a comment that the review did not run, and waits for a maintainer. Use a key of its own, in a Console workspace with a spend limit: anyone can open a pull request, and each review costs roughly 25 to 50 cents for a plugin of about 100 KB with Claude Opus 5.5, and more for a bigger one (the bot reads at most 600 KB). The repository variable `REVIEW_MODEL` picks another model.

The bot reviews one commit. People install from the default branch, and an author can change it after the listing is merged. The review is a check before listing, not a guarantee about later versions.

To ask for changes on a form submission, comment on the issue. When its author edits the issue, the bot updates the pull request and the check runs again.

## Changing the schema or the tooling

Open an issue first if the change affects existing entries. Run `npm test` and `npm run build` before you open the pull request.
