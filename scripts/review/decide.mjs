// Step 3 of the Security review: decide, and write what the workflow posts.
//
// Reads REVIEW_DIR/facts.json and, if the review ran, REVIEW_DIR/result.json.
// Writes REVIEW_DIR/comment.md and REVIEW_DIR/merge-body.md.
// Outputs (GITHUB_OUTPUT): merge, state, description, entry_id
import { access, appendFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkGates, decide, renderComment, statusLine } from "./lib.mjs";

const DIR = process.env.REVIEW_DIR;
const RUN_URL = process.env.RUN_URL ?? "";

const facts = JSON.parse(await readFile(path.join(DIR, "facts.json"), "utf8"));
const resultFile = path.join(DIR, "result.json");
const result = await access(resultFile).then(
  async () => JSON.parse(await readFile(resultFile, "utf8")),
  () => null,
);

const gates = checkGates(facts);
const decision = decide(gates, result);

await writeFile(path.join(DIR, "comment.md"), renderComment({ facts, gates, result, decision, runUrl: RUN_URL }));

if (decision.merge) {
  await writeFile(
    path.join(DIR, "merge-body.md"),
    [
      `Reviewed ${facts.repo.fullName} at ${facts.commit} and merged by the Security review workflow.`,
      "",
      `Reviewed-Repository: ${facts.repo.fullName}`,
      `Reviewed-Commit: ${facts.commit}`,
      "",
    ].join("\n"),
  );
}

const state = { passed: "success", flagged: "failure", maintainer: "pending" }[decision.outcome];
const values = {
  merge: decision.merge,
  state,
  description: statusLine(decision),
  entry_id: decision.merge ? facts.entry.id : "",
};
if (process.env.GITHUB_OUTPUT) {
  await appendFile(process.env.GITHUB_OUTPUT, `${Object.entries(values).map(([k, v]) => `${k}=${v}`).join("\n")}\n`);
}
console.log(values);
