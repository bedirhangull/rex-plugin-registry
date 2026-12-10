// Step 1 of the Security review: find out what one pull request lists, check
// it, and fetch the plugin's repository at one commit.
//
// Run by .github/workflows/security-review.yml from main, never from the pull
// request. The pull request and the plugin are untrusted: the entry is read
// through the API as data and checked with main's scripts, and the plugin is
// fetched with git and only read, with no hooks, LFS downloads or submodules.
//
// Needs PR_NUMBER, REVIEW_DIR and GITHUB_TOKEN (read access).
// Writes REVIEW_DIR/facts.json, and REVIEW_DIR/plugin.txt when the model
// should read the plugin.
// Outputs (GITHUB_OUTPUT): open, review, pr, head_sha
import { execFile } from "node:child_process";
import { appendFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { PLUGINS_DIR, github, loadEntries, parseRepository, validateAll } from "../lib.mjs";
import { checkGates, packTree, shouldReview } from "./lib.mjs";

const run = promisify(execFile);
const REPO = process.env.GITHUB_REPOSITORY ?? "bedirhangull/rex-plugin-registry";
const OUT = process.env.REVIEW_DIR ?? path.join(os.tmpdir(), "review");

async function output(values) {
  const text = Object.entries(values).map(([k, v]) => `${k}=${v}`).join("\n");
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `${text}\n`);
  console.log(text);
}

async function git(args, cwd) {
  await run("git", ["-c", "core.hooksPath=/dev/null", "-c", "protocol.allow=never", "-c", "protocol.https.allow=always", ...args], {
    cwd,
    timeout: 180_000,
    maxBuffer: 10_000_000,
    env: { PATH: process.env.PATH, HOME: os.tmpdir(), GIT_LFS_SKIP_SMUDGE: "1", GIT_TERMINAL_PROMPT: "0" },
  });
}

/** Who asked for the listing: the pull request's author, or for the bot's pull requests, the form's. */
async function submitterOf(pr) {
  const branch = /^submission\/issue-(\d+)$/.exec(pr.head.ref);
  if (pr.user.login === "github-actions[bot]" && branch && pr.head.repo?.full_name === REPO) {
    const issue = await github(`/repos/${REPO}/issues/${branch[1]}`);
    if (issue.status === 200) return { login: issue.data.user.login, via: `issue #${branch[1]}` };
  }
  return { login: pr.user.login, via: "pull request" };
}

/** How the submitter is linked to the plugin's repository, if GitHub shows a link. */
async function connectionOf(login, source, sha, ownerType) {
  if (login.toLowerCase() === source.owner.toLowerCase()) return "owner";
  if (ownerType === "Organization") {
    const member = await github(`/orgs/${source.owner}/public_members/${encodeURIComponent(login)}`);
    if (member.status === 204) return "member";
  }
  const commits = await github(
    `/repos/${source.owner}/${source.repo}/commits?author=${encodeURIComponent(login)}&sha=${sha}&per_page=1`,
  );
  return commits.status === 200 && commits.data.length ? "committer" : null;
}

async function validateRunOf(sha) {
  const runs = await github(`/repos/${REPO}/commits/${sha}/check-runs?check_name=validate&per_page=20`);
  const all = runs.data?.check_runs ?? [];
  if (all.some((r) => r.status === "completed" && !["success", "neutral", "skipped"].includes(r.conclusion))) return "failure";
  return all.some((r) => r.conclusion === "success") ? "success" : all.length ? "pending" : "none";
}

/** The entry checked with main's rules, as if it were already in plugins/. */
async function checkEntry(filename, entry) {
  await writeFile(path.join(PLUGINS_DIR, path.basename(filename)), `${JSON.stringify(entry, null, 2)}\n`);
  const records = await validateAll(await loadEntries());
  return [...new Set(records.find((r) => r.file === path.basename(filename))?.errors ?? [])];
}

async function collect(number) {
  const facts = { files: [], entry: null, entryErrors: [], change: null, repo: null, commit: null, tree: null };

  const { status, data: pr } = await github(`/repos/${REPO}/pulls/${number}`);
  if (status !== 200) throw new Error(`pull request #${number} was not found`);
  const submitter = await submitterOf(pr);
  facts.pr = {
    number: pr.number,
    url: pr.html_url,
    state: pr.state,
    draft: pr.draft,
    author: pr.user.login,
    submitter: submitter.login,
    submittedVia: submitter.via,
    base: pr.base.ref,
    defaultBranch: pr.base.repo.default_branch,
    headSha: pr.head.sha,
  };
  if (pr.state !== "open") return facts;

  const files = await github(`/repos/${REPO}/pulls/${number}/files?per_page=100`);
  // At most 100 are listed, which is plenty to see that it is more than one.
  facts.files = (files.data ?? []).map((f) => ({ filename: f.filename, status: f.status }));
  facts.validateRun = await validateRunOf(pr.head.sha);

  const file = facts.files.length === 1 ? facts.files[0] : null;
  if (!file || !/^plugins\/[a-z0-9-]+\.json$/.test(file.filename) || !["added", "modified"].includes(file.status)) {
    return facts;
  }
  facts.change = file.status;

  if (!pr.head.repo) {
    facts.entryErrors.push("the pull request's branch is gone");
    return facts;
  }
  const blob = await github(`/repos/${pr.head.repo.full_name}/contents/${file.filename}?ref=${pr.head.sha}`);
  if (blob.status !== 200 || blob.data.size > 20_000) {
    facts.entryErrors.push("the entry could not be read");
    return facts;
  }
  try {
    facts.entry = JSON.parse(Buffer.from(blob.data.content, "base64").toString("utf8"));
  } catch {
    facts.entryErrors.push("the entry is not valid JSON");
    return facts;
  }
  facts.entryErrors.push(...(await checkEntry(file.filename, facts.entry)));
  if (facts.entryErrors.length) return facts;

  const source = parseRepository(facts.entry.repository);
  const repo = await github(`/repos/${source.owner}/${source.repo}`);
  if (repo.status !== 200) return facts;
  const r = repo.data;
  facts.repo = {
    fullName: r.full_name,
    htmlUrl: r.html_url,
    private: r.private,
    archived: r.archived,
    fork: r.fork,
    sizeKb: r.size,
    stars: r.stargazers_count,
    createdAt: r.created_at,
    pushedAt: r.pushed_at,
    ownerType: r.owner.type,
    license: r.license?.spdx_id ?? null,
    defaultBranch: r.default_branch,
  };
  if (r.private) return facts;

  const head = await github(`/repos/${r.full_name}/commits/${encodeURIComponent(r.default_branch)}`);
  if (head.status !== 200) {
    facts.cloneError = `GitHub answered HTTP ${head.status} for the default branch`;
    return facts;
  }
  facts.commit = head.data.sha;
  facts.connection = await connectionOf(submitter.login, source, facts.commit, r.owner.type);
  if (r.size > 25_000) return facts;

  // A fresh, empty folder of its own, outside this checkout.
  const dir = await mkdtemp(path.join(os.tmpdir(), "plugin-"));
  try {
    await git(["init", "-q", dir]);
    await git(["fetch", "-q", "--depth", "1", "--no-tags", `https://github.com/${r.full_name}.git`, facts.commit], dir);
    await git(["checkout", "-q", "--detach", "FETCH_HEAD"], dir);
  } catch {
    facts.cloneError = "git could not fetch the commit";
    facts.commit = null;
    return facts;
  }
  const tree = await packTree(dir);
  facts.tree = { files: tree.files, textBytes: tree.textBytes, truncated: tree.truncated, nonce: tree.nonce };
  facts.pluginText = tree.text;
  return facts;
}

const number = Number.parseInt(process.env.PR_NUMBER ?? "", 10);
await mkdir(OUT, { recursive: true });
let facts;
try {
  if (!Number.isInteger(number) || number < 1) throw new Error("PR_NUMBER is not a pull request number");
  facts = await collect(number);
} catch (err) {
  console.error(err);
  facts = { error: err.message, pr: { number, state: "open" }, files: [] };
}

const open = facts.pr?.state === "open";
const gates = open ? checkGates(facts) : [];
const review = open && shouldReview(gates);
const { pluginText, ...rest } = facts;
await writeFile(path.join(OUT, "facts.json"), `${JSON.stringify({ ...rest, gates }, null, 2)}\n`);
if (review) await writeFile(path.join(OUT, "plugin.txt"), pluginText);

for (const g of gates) console.log(`${g.ok ? "ok  " : "FAIL"}  ${g.hard ? "hard" : "soft"}  ${g.text}`);
await output({ open, review, pr: number, head_sha: facts.pr?.headSha ?? "" });
