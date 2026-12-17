// Builds dist/registry.json, the file the marketplace site and rexpkg read.
// Adds what a plugin author should not have to keep up to date by hand:
// stars and last push from GitHub, the date the entry was added, the
// plugin's recipe from recipes/ when it has one, and whether rexpkg can
// install the plugin.
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  RECIPE_SCHEMA_PATH, ROOT, SCHEMA_PATH, github, loadEntries, loadRecipes, parseRepository,
  recipesById, validateAll, validateRecipes,
} from "./lib.mjs";
import { rexpkgPlan } from "./rexpkg.mjs";

const DIST = path.join(ROOT, "dist");
const REPO_URL = "https://github.com/bedirhangull/rex-plugin-registry";

const records = await validateAll(await loadEntries());
const recipeRecords = await validateRecipes(await loadRecipes(), records);
const broken = [
  ...records.filter((r) => r.errors.length).map((r) => ({ ...r, file: `plugins/${r.file}` })),
  ...recipeRecords.filter((r) => r.errors.length).map((r) => ({ ...r, file: `recipes/${r.file}` })),
];
if (broken.length) {
  for (const record of broken) console.error(`FAIL  ${record.file}: ${record.errors.join("; ")}`);
  console.error("\nFix the files above, or run `npm run validate` for details.");
  process.exit(1);
}
const recipes = recipesById(recipeRecords);

function addedAt(file) {
  try {
    const out = execFileSync(
      "git",
      ["log", "--diff-filter=A", "--follow", "--format=%aI", "--", `plugins/${file}`],
      { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    const dates = out.trim().split("\n").filter(Boolean);
    return dates.length ? dates[dates.length - 1] : null;
  } catch {
    return null;
  }
}

const repoCache = new Map();
async function repoStats(url) {
  if (repoCache.has(url)) return repoCache.get(url);
  const source = parseRepository(url);
  let stats = null;
  if (source) {
    try {
      const { status, data } = await github(`/repos/${source.owner}/${source.repo}`);
      if (status === 200) {
        stats = {
          stars: data.stargazers_count,
          updatedAt: data.pushed_at,
          defaultBranch: data.default_branch,
          archived: data.archived,
        };
      } else {
        console.warn(`warn  ${url}: GitHub answered HTTP ${status}, publishing without stats`);
      }
    } catch (err) {
      console.warn(`warn  ${url}: ${err.message}, publishing without stats`);
    }
  }
  repoCache.set(url, stats);
  return stats;
}

const plugins = [];
for (const { file, entry } of records) {
  const { $schema: _schema, ...plugin } = entry;
  const stats = await repoStats(plugin.repository);
  const recipe = recipes.get(plugin.id);
  const published = {
    ...plugin,
    tags: plugin.tags ?? [],
    addedAt: addedAt(file),
    stars: stats?.stars ?? null,
    updatedAt: stats?.updatedAt ?? null,
    defaultBranch: stats?.defaultBranch ?? null,
    archived: stats?.archived ?? false,
  };
  if (recipe) published.recipe = recipe;
  published.rexpkg = rexpkgPlan(published).installable;
  plugins.push(published);
}
plugins.sort((a, b) => a.name.localeCompare(b.name, "en"));

const registry = {
  version: 1,
  generatedAt: new Date().toISOString(),
  source: REPO_URL,
  count: plugins.length,
  plugins,
};

await mkdir(DIST, { recursive: true });
await writeFile(path.join(DIST, "registry.json"), `${JSON.stringify(registry, null, 2)}\n`);
await copyFile(SCHEMA_PATH, path.join(DIST, "plugin.schema.json"));
await copyFile(RECIPE_SCHEMA_PATH, path.join(DIST, "recipe.schema.json"));
await writeFile(
  path.join(DIST, "index.html"),
  `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rex plugin registry</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1.5rem}code{font-size:.9em}</style>
<h1>Rex plugin registry</h1>
<p>${plugins.length} plugin${plugins.length === 1 ? "" : "s"}, generated ${registry.generatedAt}.</p>
<ul>
  <li><a href="registry.json"><code>registry.json</code></a>, every plugin in one file</li>
  <li><a href="plugin.schema.json"><code>plugin.schema.json</code></a>, the schema for an entry</li>
  <li><a href="recipe.schema.json"><code>recipe.schema.json</code></a>, the schema for a rexpkg recipe</li>
  <li><a href="${REPO_URL}">Source and how to add a plugin</a></li>
</ul>
</html>
`,
);

console.log(`wrote dist/registry.json with ${plugins.length} plugin${plugins.length === 1 ? "" : "s"}`);
