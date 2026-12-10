// The parts of the Security review that need no network and no model: the
// checks on the pull request and the plugin's repository, packing the
// repository's files as text, the decision, and the comment.
//
// Everything that reaches these functions from a pull request or a plugin's
// repository is untrusted: it is measured, quoted and escaped, never obeyed.
import { createHash, randomBytes } from "node:crypto";
import { lstat, readFile, readdir, readlink } from "node:fs/promises";
import path from "node:path";
import { parseRepository } from "../lib.mjs";

export const LIMITS = {
  /** GitHub's size of the whole repository, history included, in KB. */
  repoSizeKb: 25_000,
  files: 1_500,
  /** Text the model reads: about 170k tokens with line numbers. */
  textBytes: 600_000,
  fileBytes: 200_000,
  /** A longer line in code means minified or generated code a person cannot check. */
  lineChars: 2_000,
};

export const SEVERITIES = ["critical", "high", "medium", "low", "info"];
const BLOCKING = new Set(["critical", "high"]);
const NEEDS_PERSON = new Set(["critical", "high", "medium"]);

const strings = { type: "array", items: { type: "string" } };

/** The answer the model must give. Plain JSON Schema, also checked with Ajv. */
export const RESULT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "verdict",
    "summary",
    "matches_description",
    "install_effects",
    "network",
    "credentials",
    "findings",
    "unreviewed",
    "injection_attempts",
  ],
  properties: {
    verdict: { type: "string", enum: ["pass", "needs_human", "block"] },
    summary: { type: "string" },
    matches_description: { type: "boolean" },
    install_effects: strings,
    network: strings,
    credentials: strings,
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["severity", "file", "line", "title", "detail"],
        properties: {
          severity: { type: "string", enum: SEVERITIES },
          file: { type: "string" },
          line: { anyOf: [{ type: "integer" }, { type: "null" }] },
          title: { type: "string" },
          detail: { type: "string" },
        },
      },
    },
    unreviewed: strings,
    injection_attempts: strings,
  },
};

const IMAGE = /\.(png|jpe?g|gif|webp|ico|icns|bmp|tiff?)$/i;
/** Files where long lines are normal and nothing runs. */
const PROSE = /\.(md|markdown|txt|svg)$/i;
const LFS_POINTER = "version https://git-lfs.github.com/spec/v1";
const utf8 = new TextDecoder("utf-8", { fatal: true });

function asText(data) {
  if (data.subarray(0, 8000).includes(0)) return null;
  try {
    return utf8.decode(data);
  } catch {
    return null;
  }
}

/**
 * Reads every file under `root` (a checkout of the plugin) without following
 * symlinks, and returns the text files as one listing with line numbers.
 * Each file sits between tags that carry a random nonce, so text inside a file
 * cannot close its own tag and pose as something the workflow wrote.
 */
export async function packTree(root, nonce = randomBytes(8).toString("hex")) {
  const files = [];
  const sections = [];
  let textBytes = 0;
  let truncated = false;

  async function walk(dir) {
    for (const name of (await readdir(dir)).sort()) {
      if (dir === root && name === ".git") continue;
      const full = path.join(dir, name);
      const rel = path.relative(root, full).split(path.sep).join("/");
      const info = await lstat(full);
      if (info.isDirectory()) {
        await walk(full);
        continue;
      }
      if (files.length >= LIMITS.files) {
        truncated = true;
        continue;
      }
      if (info.isSymbolicLink()) {
        files.push({ path: rel, kind: "symlink", target: await readlink(full) });
        continue;
      }
      if (!info.isFile()) {
        files.push({ path: rel, kind: "other" });
        continue;
      }
      const data = await readFile(full);
      const sha256 = createHash("sha256").update(data).digest("hex");
      const text = asText(data);
      if (text === null) {
        files.push({ path: rel, kind: IMAGE.test(rel) ? "image" : "binary", bytes: data.length, sha256 });
        continue;
      }
      if (text.startsWith(LFS_POINTER)) {
        files.push({ path: rel, kind: "lfs", bytes: data.length });
        continue;
      }
      if (data.length > LIMITS.fileBytes) {
        files.push({ path: rel, kind: "large", bytes: data.length, sha256 });
        continue;
      }
      const lines = text.split(/\r?\n/);
      const longLine = !PROSE.test(rel) && lines.some((line) => line.length > LIMITS.lineChars);
      files.push({ path: rel, kind: "text", bytes: data.length, lines: lines.length, longLine });
      textBytes += data.length;
      if (textBytes > LIMITS.textBytes) {
        truncated = true;
        continue;
      }
      const numbered = lines.map((line, i) => `${i + 1}\t${line}`).join("\n");
      sections.push(`<file-${nonce} path=${JSON.stringify(rel)} lines="${lines.length}">\n${numbered}\n</file-${nonce}>`);
    }
  }

  await walk(root);
  return { nonce, text: sections.join("\n\n"), files, textBytes, truncated };
}

const REPO_HOSTS = new Set(["github.com", "raw.githubusercontent.com", "codeload.github.com"]);

/** Links in the install steps that point anywhere but the plugin's own repository. */
export function installProblems(entry) {
  const source = parseRepository(entry?.repository);
  const steps = Object.values(entry?.install ?? {}).join("\n");
  const problems = [];
  for (const [raw] of steps.matchAll(/https?:\/\/[^\s"'`)<>|;]+/gi)) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      problems.push(`unreadable link ${raw}`);
      continue;
    }
    const [owner, repo] = url.pathname.split("/").filter(Boolean);
    const own =
      url.protocol === "https:" &&
      REPO_HOSTS.has(url.hostname.toLowerCase()) &&
      source &&
      owner?.toLowerCase() === source.owner.toLowerCase() &&
      repo?.replace(/\.git$/i, "").toLowerCase() === source.repo.toLowerCase();
    if (!own) problems.push(`fetches from ${url.hostname}${url.pathname}`);
  }
  if (/(^|[\s;&|(])sudo(\s|$)/.test(steps)) problems.push("uses sudo");
  return problems;
}

/** What a person has to know about the files, before the model reads them. */
export function readabilityProblems(files) {
  const problems = [];
  const count = (kind) => files.filter((f) => f.kind === kind).length;
  if (count("binary")) problems.push(`${count("binary")} binary file(s) nobody can read`);
  if (count("lfs")) problems.push(`${count("lfs")} Git LFS file(s) that were not downloaded`);
  if (count("large")) problems.push(`${count("large")} text file(s) over ${LIMITS.fileBytes / 1000} KB`);
  if (count("other")) problems.push(`${count("other")} special file(s)`);
  const long = files.filter((f) => f.longLine).length;
  if (long) problems.push(`${long} file(s) with minified or generated code`);
  if (files.some((f) => f.path === ".gitmodules")) problems.push("submodules, which were not fetched");
  return problems;
}

/**
 * The checks that need no model. A failed hard check stops the review before
 * the model is asked; a failed soft one lets it run but keeps the bot from
 * merging.
 */
export function checkGates(facts) {
  const gates = [];
  const add = (id, hard, ok, text) => gates.push({ id, hard, ok: Boolean(ok), text });
  const { pr, entry, repo, tree } = facts;

  if (facts.error) {
    add("collected", true, false, `The bot could not read the pull request: ${md(facts.error, 300)}`);
    return gates;
  }

  const file = facts.files?.length === 1 ? facts.files[0] : null;
  const oneEntry = file && /^plugins\/[a-z0-9-]+\.json$/.test(file.filename) && ["added", "modified"].includes(file.status);
  add(
    "one-entry",
    true,
    oneEntry,
    oneEntry
      ? `Changes one file, \`${file.filename}\``
      : file?.status === "removed"
        ? "Removes a listing"
        : `Changes ${facts.files?.length ?? 0} file(s): the bot only reviews a pull request that adds or edits one entry`,
  );
  add("base", true, pr.base === pr.defaultBranch, `Targets \`${pr.base}\``);
  add(
    "entry-valid",
    true,
    entry && facts.entryErrors.length === 0,
    facts.entryErrors.length ? `The entry has problems: ${md(facts.entryErrors.join("; "), 600)}` : "The entry passes the schema and Validate's checks",
  );
  add("repo-public", true, repo && !repo.private, repo ? "The repository is public" : "The repository was not found or is private");
  add(
    "repo-size",
    true,
    repo && repo.sizeKb <= LIMITS.repoSizeKb,
    repo ? `The repository is ${repo.sizeKb < 1000 ? `${repo.sizeKb} KB` : `${Math.round(repo.sizeKb / 1000)} MB`}` : "The repository's size is unknown",
  );
  add("cloned", true, facts.commit && tree, facts.cloneError ? `The repository could not be fetched: ${md(facts.cloneError, 300)}` : "Fetched at one commit");
  add(
    "text-limit",
    true,
    tree && !tree.truncated,
    tree?.truncated
      ? `Too much to read in one review (over ${LIMITS.files} files or ${LIMITS.textBytes / 1000} KB of text)`
      : `${tree?.textBytes ? Math.round(tree.textBytes / 1000) : 0} KB of text to read`,
  );

  add("new-listing", false, facts.change === "added", facts.change === "added" ? "Adds a new listing" : "Edits an existing listing: a maintainer merges those");
  add("ready", false, !pr.draft, pr.draft ? "The pull request is a draft" : "Ready for review");
  const via = {
    owner: "owns the repository",
    member: "is a public member of the organization that owns it",
    committer: "has commits in the repository",
  }[facts.connection];
  add(
    "submitter",
    false,
    via,
    via ? `The submitter, \`${pr.submitter}\`, ${via}` : `The submitter, \`${pr.submitter}\`, has no visible link to the repository`,
  );
  const install = entry ? installProblems(entry) : [];
  add(
    "install-sources",
    false,
    install.length === 0,
    install.length ? `The install steps ${md(install.join(", "), 400)}` : "The install steps only fetch from the plugin's own repository",
  );
  const unreadable = tree ? readabilityProblems(tree.files) : [];
  add("readable", false, unreadable.length === 0, unreadable.length ? `The repository has ${unreadable.join(", ")}` : "Every file is readable text or an image");
  add(
    "path",
    false,
    !entry?.path || tree?.files.some((f) => f.path.startsWith(`${entry.path.replace(/\/+$/, "")}/`)),
    entry?.path ? `The path \`${entry.path}\` is in the repository` : "The plugin is at the repository's root",
  );
  add("active", false, repo && !repo.archived, repo?.archived ? "The repository is archived" : "The repository is not archived");
  const licensed = repo?.license && (repo.license === "NOASSERTION" || repo.license.toLowerCase() === entry?.license?.toLowerCase());
  add(
    "license",
    false,
    licensed,
    repo?.license ? `GitHub reads the license as ${repo.license}` : "GitHub found no license in the repository",
  );
  add(
    "validate-run",
    false,
    facts.validateRun !== "failure",
    facts.validateRun === "failure" ? "The Validate check failed on this commit" : "Validate has not failed",
  );
  return gates;
}

export const shouldReview = (gates) => gates.every((g) => !g.hard || g.ok);

/**
 * passed: every check and the review passed, so the bot merges.
 * flagged: the review found something harmful.
 * maintainer: anything else, with the reasons.
 */
export function decide(gates, result) {
  const reasons = gates.filter((g) => !g.ok).map((g) => g.text);
  const review = result?.review;

  if (review) {
    const blocking = review.findings.filter((f) => BLOCKING.has(f.severity));
    if (review.verdict === "block" || blocking.length) {
      const first = blocking[0]?.title ?? review.summary;
      return { outcome: "flagged", merge: false, reasons: [`The review flagged it: ${md(first, 200)}`, ...reasons] };
    }
    if (review.verdict !== "pass") reasons.push("The reviewer asked for a person to look");
    for (const f of review.findings.filter((x) => NEEDS_PERSON.has(x.severity))) reasons.push(`A ${f.severity} finding: ${md(f.title, 200)}`);
    if (!review.matches_description) reasons.push("The plugin does not do what its description says");
    if (review.unreviewed.length) reasons.push("Parts of the plugin could not be reviewed");
    if (review.injection_attempts.length) reasons.push("Text in the repository speaks to reviewers or AI models");
  } else if (shouldReview(gates)) {
    reasons.push(`The review did not finish${result?.error ? `: ${md(result.error, 300)}` : ""}`);
  }

  return reasons.length ? { outcome: "maintainer", merge: false, reasons } : { outcome: "passed", merge: true, reasons };
}

/** One line of untrusted text, safe to put in a GitHub comment. */
export function md(value, max = 400) {
  let s = String(value ?? "").replace(/\s+/g, " ").trim();
  if (s.length > max) s = `${s.slice(0, max - 1)}…`;
  return s
    .replace(/[\\`*_{}[\]<>()#+!|~]/g, (c) => `\\${c}`)
    .replaceAll("@", "@​")
    .replace(/\b(https?):\/\//gi, "$1:/​/");
}

/** A file path or similar as inline code. A backtick cannot be escaped there, so it goes. */
export function code(value, max = 120) {
  const s = String(value ?? "").replace(/[`\s]+/g, " ").trim().slice(0, max);
  return s ? `\`${s}\`` : "";
}

const TITLES = {
  passed: "passed",
  maintainer: "needs a maintainer",
  flagged: "flagged",
};

export function renderComment({ facts, gates, result, decision, runUrl }) {
  const out = ["<!-- security-review -->", `### Security review: ${TITLES[decision.outcome]}`, ""];

  if (decision.outcome === "passed") {
    out.push("Every check passed, so the bot merges this pull request. The plugin is published a few minutes later.");
  } else {
    out.push(
      decision.outcome === "flagged"
        ? "The review found something that should not be listed. Nothing is merged; a maintainer reads this first."
        : "The bot does not merge this one. A maintainer reads the plugin and decides.",
      "",
      ...decision.reasons.map((r) => `- ${r}`),
    );
  }

  const review = result?.review;
  if (facts.repo && facts.commit) {
    const tree = facts.tree;
    const read = tree ? `: ${tree.files.filter((f) => f.kind === "text").length} files, ${Math.round(tree.textBytes / 1000)} KB of text` : "";
    out.push(
      "",
      `Reviewed [${code(facts.repo.fullName)}](${facts.repo.htmlUrl}) at [${code(facts.commit.slice(0, 7))}](${facts.repo.htmlUrl}/tree/${facts.commit})${read}.`,
    );
  }

  if (review) {
    out.push("", `> ${md(review.summary, 900)}`);
    const list = (title, items) => {
      if (items.length) out.push("", `**${title}**`, ...items.slice(0, 12).map((i) => `- ${md(i, 300)}`));
    };
    list("What installing it changes", review.install_effects);
    list("Network", review.network);
    list("Secrets and credentials", review.credentials);

    const findings = [...review.findings].sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
    if (findings.length) {
      out.push("", "**Findings**", "", "| Severity | Where | Finding |", "| --- | --- | --- |");
      for (const f of findings.slice(0, 20)) {
        const where = f.file ? code(f.line ? `${f.file}:${f.line}` : f.file) : "";
        out.push(`| ${f.severity} | ${where} | **${md(f.title, 120)}** ${md(f.detail, 500)} |`);
      }
    }
    list("Could not review", review.unreviewed);
    list("Text that speaks to reviewers or AI models", review.injection_attempts);
  }

  out.push(
    "",
    "<details><summary>Checks</summary>",
    "",
    "| Check | Result |",
    "| --- | --- |",
    ...gates.map((g) => `| ${g.text} | ${g.ok ? "ok" : g.hard ? "failed, review skipped" : "failed"} |`),
    "",
    "</details>",
  );

  const footer = [];
  if (result?.model) {
    footer.push(
      `Read by ${code(result.model)} as plain text, with no tools.`,
      `${result.usage.input_tokens.toLocaleString("en")} tokens in, ${result.usage.output_tokens.toLocaleString("en")} out.`,
    );
  }
  footer.push(`[Run](${runUrl}).`);
  out.push("", `<sub>${footer.join(" ")}</sub>`, "");
  return out.join("\n");
}

/** A commit status description: one line, at most 140 characters. */
export function statusLine(decision) {
  const text =
    decision.outcome === "passed" ? "Passed. Merging." : `${decision.outcome === "flagged" ? "Flagged" : "Needs a maintainer"}: ${decision.reasons[0] ?? ""}`;
  // Reasons are escaped for Markdown; a status is plain text.
  const line = text.replace(/\\(.)/g, "$1").replaceAll("\u200b", "").replace(/\s+/g, " ").replace(/`/g, "");
  return line.length > 140 ? `${line.slice(0, 139)}…` : line;
}
