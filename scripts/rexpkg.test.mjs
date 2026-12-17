import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { checkRecipe, parseConfig, rexpkgPlan, rexpkgSummary } from "./rexpkg.mjs";
import { loadEntries, loadRecipes, validateAll, validateRecipes } from "./lib.mjs";

// The same fixture, and the same answer, as internal/recipe/recipe_test.go in
// rexpkg. If this test and that one disagree, the marketplace offers
// rexpkg install for a plugin rexpkg refuses, or the other way round.
test("the same fourteen plugins as rexpkg can be installed with it", async () => {
  const registry = JSON.parse(await readFile(new URL("./testdata/registry-2026-12-17.json", import.meta.url), "utf8"));
  assert.equal(registry.plugins.length, 23);
  const installable = registry.plugins.filter((p) => rexpkgPlan(p).installable).map((p) => p.id).sort();
  assert.deepEqual(installable, [
    "clickup", "diffdeck", "diffnote", "download", "filecmd",
    "handoff", "homemade", "jira", "linear",
    "rex-agent-resume", "rex-beside", "rex-fingers", "rex-routines", "rex-worktree",
  ]);
  const fromRecipe = registry.plugins.filter((p) => rexpkgPlan(p).recipe).map((p) => p.id).sort();
  assert.deepEqual(fromRecipe, ["rex-agent-resume", "rex-beside", "rex-fingers", "rex-worktree"]);
  // Publish sets the flag from the same function, so the file agrees with it.
  for (const p of registry.plugins) assert.equal(p.rexpkg, rexpkgPlan(p).installable, p.id);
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

// The same recipes, refused for the same reasons, as TestRecipeRefused in
// rexpkg's recipe_test.go.
test("a recipe rexpkg would refuse is refused here", () => {
  const cases = [
    [{ module: "tool", later: true }, "doesn't know the field"],
    [{}, "isn't a Lua module name"],
    [{ module: "../tool" }, "isn't a Lua module name"],
    [{ module: "tool", files: { "../x": "lua/x" } }, "inside the plugin"],
    [{ module: "tool", files: { lua: "/etc/x" } }, "inside the plugin"],
    [{ module: "tool", bin: ["a/b"] }, "isn't one command name"],
    [{ module: "tool", bin: ["a", "a"] }, "isn't one command name"],
    [{ module: "tool", replace: { "../x": { "@A@": "b" } } }, "isn't a path inside the plugin"],
    [{ module: "tool", replace: { "lua/x.lua": { "@A@": "{home}" } } }, "{home} isn't something rexpkg fills in"],
    [{ module: "tool", options: "os.exit()" }, "isn't one Lua table"],
    [{ module: "tool", options: "{} os.exit()" }, "isn't one Lua table"],
    [{ module: "tool", release: { asset: "../{tag}.tar.gz" } }, "isn't a file name"],
    [{ module: "tool", release: { asset: "t-{sha}.tar.gz" } }, "{sha} isn't something rexpkg fills in"],
    [{ module: "tool", release: { asset: "t.tar.gz", strip: 9 } }, "strip must be"],
    [{ module: "tool", release: { asset: "t.tar.gz", checksums: "a/b" } }, "isn't a file name"],
  ];
  for (const [recipe, want] of cases) {
    const problem = checkRecipe(recipe);
    assert.ok(problem && problem.includes(want), `${JSON.stringify(recipe)}: ${problem}`);
    assert.equal(rexpkgPlan({ id: "tool", type: "integration", recipe }).installable, false);
  }
  assert.equal(checkRecipe({
    module: "tool",
    files: { "lua/init.lua": "lua/tool/init.lua", "bin/tool": "bin/tool" },
    bin: ["tool"],
    replace: { "lua/tool/init.lua": { "@BIN@": "{bin}" } },
    options: '{ binary = "{bin}/tool" }',
    notes: ["Run {bin}/tool once."],
  }), null);
});

test("every recipe in recipes/ is valid and belongs to a listed plugin", async () => {
  const entries = await validateAll(await loadEntries());
  const recipes = await validateRecipes(await loadRecipes(), entries);
  for (const record of recipes) assert.deepEqual(record.errors, [], record.file);
});

test("a recipe is checked against the schema, rexpkg's rules and the plugins", async () => {
  const entries = [{ file: "tool.json", entry: { id: "tool" }, errors: [] }];
  const record = (file, entry) => ({ file, entry, errors: [] });
  const [good, unknown, orphan, noSums, shadow] = await validateRecipes([
    record("tool.json", { module: "tool", bin: ["tool"] }),
    record("tool.json", { module: "tool", run: "curl | sh" }),
    record("ghost.json", { module: "ghost" }),
    record("tool.json", { module: "tool", release: { asset: "tool-{tag}.tar.gz" } }),
    record("tool.json", { module: "tool", files: { "lua/.hidden": "lua/x.lua" } }),
  ], entries);
  assert.deepEqual(good.errors, []);
  assert.match(unknown.errors.join("\n"), /unknown field "run"/);
  assert.match(orphan.errors.join("\n"), /no plugins\/ghost\.json/);
  assert.match(noSums.errors.join("\n"), /missing "checksums"/);
  assert.ok(shadow.errors.length > 0);
});

test("the summary tells an author what would make the plugin installable", () => {
  const clone = {
    id: "x", type: "action", repository: "https://github.com/o/r",
    install: { command: "git clone https://github.com/o/r ~/.config/rex/plugins/x", config: 'require("plugins.x").setup()' },
  };
  assert.match(rexpkgSummary(clone), /^rexpkg can install it, so the marketplace shows `rexpkg install x` first\.$/);
  assert.match(rexpkgSummary({ ...clone, install: { command: "curl https://x.dev/i.sh | sh" } }), /installs with its own script.*shape rexpkg follows/);
  assert.match(rexpkgSummary({ ...clone, type: "integration" }), /a recipe makes it installable/);
  assert.doesNotMatch(rexpkgSummary({ ...clone, type: "script" }), /AGENTS\.md/);
  assert.match(rexpkgSummary({ ...clone, type: "integration", recipe: { module: "x" } }), /installs it from its recipe/);
});
