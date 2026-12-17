import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptedComment, parseForm, toEntry } from "./issue-to-plugin.mjs";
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
  "### Platforms",
  "",
  "macOS, Linux",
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
  assert.deepEqual(entry.platforms, ["macos", "linux"]);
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

test("no platforms picked means it works everywhere", async () => {
  const entry = toEntry(parseForm(BODY.replace("macOS, Linux", "_No response_")), "ada");

  assert.equal(entry.platforms, undefined);
  assert.deepEqual(await schemaErrors(entry), []);
});

test("a platform the schema does not know is rejected", async () => {
  const errors = await schemaErrors(toEntry(parseForm(BODY.replace("macOS, Linux", "macOS, Amiga")), "ada"));

  assert.ok(errors.some((e) => e.startsWith("platforms")), errors.join("\n"));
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

test("every entry in plugins/ is valid", async () => {
  const records = await validateAll(await loadEntries());
  const broken = records.filter((r) => r.errors.length).map((r) => `${r.file}: ${r.errors.join("; ")}`);

  assert.deepEqual(broken, []);
});

test("the reply says whether rexpkg can install the plugin", () => {
  const entry = toEntry(parseForm(BODY), "ada");
  const reply = acceptedComment(entry, "ada").join("\n");
  assert.match(reply, /plugins\/project-picker-two\.json/);
  assert.match(reply, /rexpkg can install it, so the marketplace shows `rexpkg install project-picker-two` first\./);

  const script = acceptedComment({ ...entry, install: { command: "curl -fsSL https://example.com/install.sh | sh" } }, "ada").join("\n");
  assert.match(script, /rexpkg can't install it: it installs with its own script\./);
  assert.match(script, /AGENTS\.md#installable-with-rexpkg/);
});
