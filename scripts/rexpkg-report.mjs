// Says whether rexpkg can install the plugins a pull request adds or changes.
// The Validate workflow runs it and shows the result in the job summary. It
// never fails: a plugin rexpkg can't install is still welcome.
//   node scripts/rexpkg-report.mjs          the plugins whose entry or recipe changed since HEAD^1
//   node scripts/rexpkg-report.mjs <id>...  these plugins
import { execFileSync } from "node:child_process";
import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { PLUGINS_DIR, RECIPES_DIR, ROOT, publishedRecipe } from "./lib.mjs";
import { rexpkgPlan, rexpkgSummary } from "./rexpkg.mjs";

let ids = process.argv.slice(2).map((arg) => path.basename(arg, ".json"));
if (ids.length === 0) {
  try {
    ids = execFileSync(
      "git",
      ["diff", "--name-only", "--diff-filter=AM", "HEAD^1", "--", "plugins/*.json", "recipes/*.json"],
      { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    )
      .split("\n")
      .filter(Boolean)
      .map((file) => path.basename(file, ".json"));
  } catch {
    ids = [];
  }
}

async function readJSON(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

// What a pull request holds is untrusted: keep it on one line, and from
// forming a workflow command of its own.
const oneLine = (text) => String(text).replace(/[\r\n%]+/g, " ").replaceAll("::", ": :");

const lines = [];
for (const id of [...new Set(ids)].sort()) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) continue;
  const entry = await readJSON(path.join(PLUGINS_DIR, `${id}.json`));
  if (!entry || typeof entry !== "object") continue;
  const recipe = await readJSON(path.join(RECIPES_DIR, `${id}.json`));
  const listed = recipe && typeof recipe === "object" ? { ...entry, id, recipe: publishedRecipe(recipe) } : { ...entry, id };
  let line = `- **${id}**: ${oneLine(rexpkgSummary(listed, rexpkgPlan(listed)))}`;
  if (listed.recipe) {
    const links = Array.isArray(listed.recipe.bin) && listed.recipe.bin.length
      ? ` It links ${listed.recipe.bin.map((name) => `\`${oneLine(name)}\``).join(", ")} into people's bin folder.`
      : "";
    line += ` Its recipe is \`recipes/${id}.json\`: read it with the entry.${links}`;
  }
  lines.push(line);
}

const text = lines.length
  ? `### rexpkg\n\n${lines.join("\n")}\n`
  : "### rexpkg\n\nNo plugin entries or recipes changed.\n";
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) {
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}
