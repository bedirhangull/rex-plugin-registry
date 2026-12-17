## What this changes

<!-- Adds plugins/<id>.json, updates a listing, or removes one. -->

## Checklist

- [ ] One plugin per pull request, in `plugins/<id>.json`, and the file name matches the `id`. Its recipe, `recipes/<id>.json`, is the only other file it may hold.
- [ ] `npm run validate` passes.
- [ ] The repository is public, has a license, and its README explains how to install the plugin.
- [ ] I wrote this plugin, or I have the author's permission to list it.

## Installing it with rexpkg

<!-- Keep the line that is true. The Validate check's summary says which one rexpkg sees. -->

- [ ] `rexpkg install <id>` works: I tried it against a local build of the registry, as [AGENTS.md](https://github.com/bedirhangull/rex-plugin-registry/blob/main/AGENTS.md#installable-with-rexpkg) shows.
- [ ] It can't, and the listing's own steps are the way to install it, because:
