import assert from "node:assert/strict";
import { test } from "node:test";
import { parseForm, parseLinks, toEntry } from "./issue-to-plugin.mjs";
import { loadEntries, schemaErrors, validateAll } from "./lib.mjs";

const BODY = [
  "### Plugin name",
  "",
  "Project Picker",
  "",
  "### Plugin ID",
  "",
  "project-picker-two",
  "",
  "### Description",
  "",
  "Pick a project folder from the command palette and open it in a new window.",
  "",
  "### Type",
  "",
  "action",
  "",
  "### Repository",
  "",
  "https://github.com/ada/rex-project-picker.git",
  "",
  "### Path inside the repository",
  "",
  "_No response_",
  "",
  "### Homepage",
  "",
  "_No response_",
  "",
  "### Author name",
  "",
  "_No response_",
  "",
  "### License",
  "",
  "MIT",
  "",
  "### Tags",
  "",
  "Projects, palette,  navigation, palette",
  "",
  "### Minimum Rex version",
  "",
  "1.0",
  "",
  "### Install command",
  "",
  "```shell",
  "git clone https://github.com/ada/rex-project-picker ~/.config/rex/plugins/project-picker",
  "```",
  "",
  "### Config snippet",
  "",
  "```lua",
  'require("plugins.project-picker").setup()',
  "```",
  "",
  "### Run command",
  "",
  "_No response_",
  "",
  "### Before you submit",
  "",
  "- [X] The repository is public and has a license.",
].join("\r\n");

test("a filled-in form becomes a valid entry", async () => {
  const entry = toEntry(parseForm(BODY), "ada");

  assert.equal(entry.id, "project-picker-two");
  assert.equal(entry.repository, "https://github.com/ada/rex-project-picker");
  assert.deepEqual(entry.author, { name: "ada", github: "ada" });
  assert.deepEqual(entry.tags, ["projects", "palette", "navigation"]);
  assert.equal(entry.path, undefined);
  assert.deepEqual(entry.install, {
    command: "git clone https://github.com/ada/rex-project-picker ~/.config/rex/plugins/project-picker",
    config: 'require("plugins.project-picker").setup()',
  });
  assert.deepEqual(await schemaErrors(entry), []);
});

test("a form with bad values is rejected with readable errors", async () => {
  const body = BODY.replace("project-picker-two", "Project Picker!")
    .replace("https://github.com/ada/rex-project-picker.git", "https://example.com/not-github")
    .replace("\r\naction\r\n", "\r\nwidget\r\n");
  const errors = await schemaErrors(toEntry(parseForm(body), "ada"));

  assert.ok(errors.some((e) => e.startsWith("id:")), errors.join("\n"));
  assert.ok(errors.some((e) => e.startsWith("repository:")), errors.join("\n"));
  assert.ok(errors.some((e) => e.startsWith("type: must be one of")), errors.join("\n"));
});

test("text in the form cannot add fields or escape the entry", async () => {
  const body = BODY.replace(
    "Pick a project folder from the command palette and open it in a new window.",
    'Short text", "admin": true, "x": "### Plugin ID',
  );
  const entry = toEntry(parseForm(body), "ada");

  assert.equal(entry.admin, undefined);
  assert.equal(entry.id, "project-picker-two");
  assert.equal(JSON.parse(JSON.stringify(entry)).description, entry.description);
});

test("account links become author fields the schema accepts", async () => {
  const { fields, errors } = parseLinks(
    [
      "https://x.com/ada_l",
      "bsky.app/profile/Ada.bsky.social",
      "https://hachyderm.io/@ada",
      "https://www.linkedin.com/in/ada-lovelace/",
      "https://www.youtube.com/@adacodes",
      "https://ada.dev/",
    ].join("\n"),
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(fields, {
    x: "ada_l",
    bluesky: "ada.bsky.social",
    mastodon: "ada@hachyderm.io",
    linkedin: "in/ada-lovelace",
    youtube: "@adacodes",
    website: "https://ada.dev",
  });

  const body = BODY.replace("### License", "### Your accounts\r\n\r\nhttps://twitter.com/ada_l\r\n\r\n### License");
  const entry = toEntry(parseForm(body), "ada");
  assert.deepEqual(entry.author, { name: "ada", github: "ada", x: "ada_l" });
  assert.deepEqual(await schemaErrors(entry), []);
});

test("account links that are not accounts are reported", async () => {
  assert.equal(parseLinks("").errors.length, 0);
  assert.equal(parseLinks("http://ada.dev").errors.length, 1);
  assert.equal(parseLinks("https://instagram.com/ada").errors.length, 1);
  assert.equal(parseLinks("https://a.dev https://b.dev").errors.length, 1);
  // A value that looks right but is not a valid handle is caught by the schema.
  const entry = toEntry({ ...parseForm(BODY), links: "https://x.com/far_too_long_for_x_handles" }, "ada");
  assert.ok((await schemaErrors(entry)).some((e) => e.startsWith("author.x")));
});

test("every entry in plugins/ is valid", async () => {
  const records = await validateAll(await loadEntries());
  const broken = records.filter((r) => r.errors.length).map((r) => `${r.file}: ${r.errors.join("; ")}`);

  assert.deepEqual(broken, []);
});
