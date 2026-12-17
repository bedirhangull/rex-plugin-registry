// Says whether rexpkg can install the plugins a pull request adds or changes.
// The Validate workflow runs it and shows the result in the job summary. It
// never fails: a plugin rexpkg can't install is still welcome.
//   node scripts/rexpkg-report.mjs            the entries changed since HEAD^1
//   node scripts/rexpkg-report.mjs <file>...  these entries
import { execFileSync } from "node:child_process";
import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT } from "./lib.mjs";
import { rexpkgPlan } from "./rexpkg.mjs";

let files = process.argv.slice(2);
if (files.length === 0) {
  try {
    files = execFileSync("git", ["diff", "--name-only", "--diff-filter=AM", "HEAD^1", "--", "plugins/*.json"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split("\n")
      .filter(Boolean);
  } catch {
    files = [];
  }
}

const lines = [];
for (const file of files) {
  let entry;
  try {
    entry = JSON.parse(await readFile(path.resolve(ROOT, file), "utf8"));
  } catch {
    continue;
  }
  const plan = rexpkgPlan(entry);
  if (plan.installable) {
    lines.push(`- **${entry.id}**: rexpkg can install it, so the marketplace shows \`rexpkg install ${entry.id}\` first.`);
  } else {
    const hint = entry.type === "action" || entry.type === "keymap"
      ? " If you'd like rexpkg to install it, AGENTS.md says which install steps it follows."
      : "";
    lines.push(`- **${entry.id}**: rexpkg can't install it: ${plan.reason}. The marketplace shows the listing's own steps.${hint}`);
  }
}

const text = lines.length
  ? `### rexpkg\n\n${lines.join("\n")}\n`
  : "### rexpkg\n\nNo plugin entries changed.\n";
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) {
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}
