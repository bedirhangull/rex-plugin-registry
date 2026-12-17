// Turns a "Submit a plugin" issue into plugins/<id>.json.
//
// Run by .github/workflows/submission.yml. Everything in the issue is untrusted
// input: it is read from the event file, never interpolated into a shell, and
// only written to disk after it passes the schema.
//
// Outputs (GITHUB_OUTPUT): ok=true|false, id=<plugin id when ok>
// Writes the comment to post on the issue to $RUNNER_TEMP/submission-comment.md
import { access, appendFile, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PLUGINS_DIR, loadEntries, ordered, schemaErrors, validateAll } from "./lib.mjs";
import { rexpkgSummary } from "./rexpkg.mjs";

const SCHEMA_URL = "https://bedirhangull.github.io/rex-plugin-registry/plugin.schema.json";

/** Issue form headings, mapped to the field they fill. */
const FIELDS = {
  "plugin name": "name",
  "plugin id": "id",
  "description": "description",
  "type": "type",
  "repository": "repository",
  "path inside the repository": "path",
  "homepage": "homepage",
  "author name": "authorName",
  "license": "license",
  "tags": "tags",
  "platforms": "platforms",
  "minimum rex version": "minRexVersion",
  "install command": "installCommand",
  "config snippet": "installConfig",
  "run command": "installRun",
};

/** Splits an issue form body into { heading: value }. */
export function parseForm(body) {
  const values = {};
  const sections = String(body ?? "").replace(/\r\n/g, "\n").split(/^### +/m).slice(1);
  for (const section of sections) {
    const newline = section.indexOf("\n");
    const heading = (newline === -1 ? section : section.slice(0, newline)).trim().toLowerCase();
    let value = newline === -1 ? "" : section.slice(newline + 1).trim();
    // Fields with `render:` arrive wrapped in a code fence.
    const fenced = /^```[a-z]*\n([\s\S]*?)\n?```$/.exec(value);
    if (fenced) value = fenced[1].trim();
    if (value === "_No response_" || value === "None") value = "";
    const key = FIELDS[heading];
    if (key) values[key] = value;
  }
  return values;
}

export function toEntry(form, issueAuthor) {
  const entry = {
    $schema: SCHEMA_URL,
    id: form.id,
    name: form.name,
    description: form.description,
    type: form.type,
    repository: (form.repository ?? "").replace(/\.git$/, "").replace(/\/+$/, ""),
    author: { name: form.authorName || issueAuthor, github: issueAuthor },
    license: form.license,
  };
  if (form.path) entry.path = form.path.replace(/^\/+|\/+$/g, "");
  if (form.homepage) entry.homepage = form.homepage;
  if (form.tags) {
    entry.tags = [...new Set(form.tags.split(/[,\n]/).map((t) => t.trim().toLowerCase()).filter(Boolean))];
  }
  // A multiple-choice dropdown arrives as "macOS, Linux". Lowercased, the
  // options are the schema's values; anything else fails the schema check.
  if (form.platforms) {
    entry.platforms = [...new Set(form.platforms.split(",").map((p) => p.trim().toLowerCase()).filter(Boolean))];
  }
  if (form.minRexVersion) entry.minRexVersion = form.minRexVersion;
  const install = {};
  if (form.installCommand) install.command = form.installCommand;
  if (form.installConfig) install.config = form.installConfig;
  if (form.installRun) install.run = form.installRun;
  if (Object.keys(install).length) entry.install = install;
  return ordered(entry);
}

/** The reply to a submission that passed every check. */
export function acceptedComment(entry, author) {
  return [
    `Thanks @${author}! The form checks out, so I opened a pull request that adds \`plugins/${entry.id}.json\`.`,
    "",
    // The entry passed the schema, so its id and type are safe to quote.
    `**Installing it:** ${rexpkgSummary(entry)}`,
    "",
    "A maintainer will take a look. To change anything, edit this issue and the pull request updates itself.",
  ];
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, "utf8"));
  const issue = event.issue;
  const entry = toEntry(parseForm(issue.body), issue.user.login);

  const errors = await schemaErrors(entry);
  let target = null;

  if (errors.length === 0) {
    target = path.join(PLUGINS_DIR, `${entry.id}.json`);
    if (await exists(target)) {
      errors.push(
        `id: "${entry.id}" is already in the registry. Pick another id, or open a pull request that edits plugins/${entry.id}.json if this is an update.`,
      );
    }
  }

  if (errors.length === 0) {
    await writeFile(target, `${JSON.stringify(entry, null, 2)}\n`);
    // Catches clashes with other entries, such as a name that is already taken.
    const records = await validateAll(await loadEntries());
    const mine = records.find((r) => r.file === `${entry.id}.json`);
    errors.push(...new Set(mine?.errors ?? []));
    if (errors.length) await rm(target, { force: true });
  }

  const ok = errors.length === 0;
  const comment = ok
    ? acceptedComment(entry, issue.user.login)
    : [
        `Thanks @${issue.user.login}! A few things need fixing before this can go in:`,
        "",
        // Errors can quote the form: keep them on one line and stop them pinging anyone.
        ...errors.map((e) => `- ${e.replace(/[\r\n]+/g, " ").replaceAll("@", "@​")}`),
        "",
        "Edit the issue to fix them and the check runs again.",
      ];

  await writeFile(path.join(process.env.RUNNER_TEMP ?? ".", "submission-comment.md"), `${comment.join("\n")}\n`);
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `ok=${ok}\n${ok ? `id=${entry.id}\n` : ""}`);
  }
  console.log(ok ? `wrote plugins/${entry.id}.json` : `rejected:\n${errors.join("\n")}`);
}

// Only when run as a script, so the tests can import the helpers above.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
