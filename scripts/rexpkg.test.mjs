import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { parseConfig, rexpkgPlan } from "./rexpkg.mjs";

// The same fixture, and the same answer, as internal/recipe/recipe_test.go in
// rexpkg. If this test and that one disagree, the marketplace offers
// rexpkg install for a plugin rexpkg refuses, or the other way round.
test("the same ten plugins as rexpkg can be installed with it", async () => {
  const registry = JSON.parse(await readFile(new URL("./testdata/registry-2026-12-17.json", import.meta.url), "utf8"));
  assert.equal(registry.plugins.length, 23);
  const installable = registry.plugins.filter((p) => rexpkgPlan(p).installable).map((p) => p.id).sort();
  assert.deepEqual(installable, [
    "clickup", "diffdeck", "diffnote", "download", "filecmd",
    "handoff", "homemade", "jira", "linear", "rex-routines",
  ]);
  for (const p of registry.plugins) {
    const plan = rexpkgPlan(p);
    assert.equal(plan.installable ? plan.reason : typeof plan.reason, plan.installable ? null : "string", p.id);
  }
});

test("parseConfig reads the same lines as rexpkg", () => {
  const cases = [
    ['require("plugins.x").setup()', { module: "plugins.x", options: "{}" }],
    ['require("plugins.x").setup{}', { module: "plugins.x", options: "{}" }],
    ["require('x').setup({ a = 1 })", { module: "x", options: "{ a = 1 }" }],
    ['require "x".setup { a = "}" }', { module: "x", options: '{ a = "}" }' }],
    ['require("x").setup{ a = [[ } ]] }', { module: "x", options: "{ a = [[ } ]] }" }],
    ['require("x").setup{ a = 1 } -- trailing', null],
    ['require("x").setup{\n  a = 1, -- one }\n}', { module: "x", options: "{\n  a = 1, -- one }\n}" }],
    ['require("x")', { module: "x", options: "{}" }],
    ['require("x").setup("str")', null],
    ['local x = require("x")', null],
    ['require("x").setup()\nrequire("y").setup()', null],
  ];
  for (const [line, want] of cases) assert.deepEqual(parseConfig(line), want, line);
});

test("other install commands are left to the listing", () => {
  const entry = (command) => ({
    id: "x", type: "action", repository: "https://github.com/o/r",
    install: { command, config: 'require("plugins.x").setup()' },
  });
  for (const command of [
    "git clone https://github.com/someone/else ~/.config/rex/plugins/x",
    "git clone https://github.com/o/r /tmp/x",
    "git clone https://github.com/o/r ~/.config/rex/plugins/x && ./install.sh",
    "curl -fsSL https://raw.githubusercontent.com/o/r/main/install.sh | sh",
    "curl -fsSL https://raw.githubusercontent.com/other/r/main/x.lua -o ~/.config/rex/x.lua",
    "curl -fsSL https://raw.githubusercontent.com/o/r/main/../x.lua -o ~/.config/rex/x.lua",
    "mkdir -p ~/.config/rex && rm -rf ~/.config/rex/x",
  ]) {
    assert.equal(rexpkgPlan(entry(command)).installable, false, command);
  }
  assert.equal(rexpkgPlan(entry("git clone https://github.com/o/r ~/.config/rex/plugins/x")).installable, true);
});

test("a path that leaves the repository is refused", () => {
  const plan = rexpkgPlan({
    id: "x", type: "action", repository: "https://github.com/o/r", path: "../etc",
    install: { command: "git clone https://github.com/o/r ~/.config/rex/plugins/x", config: 'require("plugins.x").setup()' },
  });
  assert.equal(plan.installable, false);
});
