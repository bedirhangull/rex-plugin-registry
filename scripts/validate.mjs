// Validates every entry in plugins/ and every recipe in recipes/.
//   node scripts/validate.mjs            schema, file names, duplicates
//   node scripts/validate.mjs --online   also checks that each repository and path exists,
//                                        and warns when a recipe no longer fits its plugin
import { github, loadEntries, loadRecipes, parseRepository, validateAll, validateRecipes } from "./lib.mjs";

const online = process.argv.includes("--online");
const records = await validateAll(await loadEntries());
const recipes = await validateRecipes(await loadRecipes(), records);

if (online) {
  for (const record of records) {
    if (!record.entry || record.errors.length) continue;
    const source = parseRepository(record.entry.repository);
    if (!source) continue;

    const repo = await github(`/repos/${source.owner}/${source.repo}`);
    if (repo.status === 404) {
      record.errors.push(`repository not found or not public: ${record.entry.repository}`);
      continue;
    }
    if (repo.status !== 200) {
      console.warn(`warn  ${record.file}: could not check the repository (HTTP ${repo.status})`);
      continue;
    }
    if (repo.data.archived) {
      console.warn(`warn  ${record.file}: repository is archived`);
    }
    if (record.entry.path) {
      const dir = record.entry.path.split("/").map(encodeURIComponent).join("/");
      const contents = await github(`/repos/${source.owner}/${source.repo}/contents/${dir}`);
      if (contents.status === 404) {
        record.errors.push(`path "${record.entry.path}" does not exist in the repository`);
      }
    }
  }
}

// A plugin that moved on from its recipe is a warning, not an error: it
// isn't the fault of whatever this run is checking, and rexpkg itself says
// so, and changes nothing, when someone installs it.
if (online) {
  for (const record of recipes) {
    if (!record.entry || record.errors.length) continue;
    const id = record.file.replace(/\.json$/, "");
    const plugin = records.find((r) => r.entry?.id === id)?.entry;
    const source = parseRepository(plugin?.repository);
    if (!source) continue;
    for (const problem of await recipeDrift(source, record.entry)) {
      console.warn(`warn  recipes/${record.file}: ${problem}`);
      if (process.env.GITHUB_ACTIONS) {
        console.warn(`::warning file=recipes/${record.file}::${problem.replace(/[\r\n%]/g, " ").replaceAll("::", ": :")}`);
      }
    }
  }
}

async function recipeDrift({ owner, repo }, recipe) {
  const problems = [];
  if (recipe.release) {
    const latest = await github(`/repos/${owner}/${repo}/releases/latest`);
    if (latest.status === 404) return ["the repository has no release to install from"];
    if (latest.status !== 200) return [];
    const names = latest.data.assets.map((a) => a.name);
    const tag = latest.data.tag_name;
    const wanted = recipe.release.asset.replaceAll("{tag}", tag).replaceAll("{version}", tag.replace(/^v/, ""));
    const shape = new RegExp(`^${wanted.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{os\}|\{arch\}/g, "[a-z0-9_]+")}$`);
    if (!names.some((n) => shape.test(n))) problems.push(`release ${tag} has no asset named like ${wanted}`);
    if (!names.includes(recipe.release.checksums)) problems.push(`release ${tag} has no ${recipe.release.checksums}`);
    return problems;
  }
  for (const from of Object.keys(recipe.files ?? {})) {
    const where = from.split("/").map(encodeURIComponent).join("/");
    const contents = await github(`/repos/${owner}/${repo}/contents/${where}`);
    if (contents.status === 404) problems.push(`the repository no longer has ${from}, which the recipe copies`);
  }
  return problems;
}

let failed = 0;
function report(record, folder) {
  if (record.errors.length === 0) {
    console.log(`ok    ${folder}/${record.file}`);
    return;
  }
  failed += 1;
  console.error(`FAIL  ${folder}/${record.file}`);
  for (const error of record.errors) {
    console.error(`        ${error}`);
    if (process.env.GITHUB_ACTIONS && /^[a-z0-9-]+\.json$/.test(record.file)) {
      // Entry text is untrusted: keep it from forming a workflow command of its own.
      const safe = error.replace(/[\r\n%]/g, " ").replaceAll("::", ": :");
      console.error(`::error file=${folder}/${record.file}::${safe}`);
    }
  }
}
for (const record of records) report(record, "plugins");
for (const record of recipes) report(record, "recipes");

const total = records.length + recipes.length;
console.log(`\n${total - failed} valid, ${failed} invalid (${records.length} plugins, ${recipes.length} recipes)`);
process.exit(failed ? 1 : 0);
