// Validates every entry in plugins/.
//   node scripts/validate.mjs            schema, file names, duplicates
//   node scripts/validate.mjs --online   also checks that each repository and path exists
import { github, loadEntries, parseRepository, validateAll } from "./lib.mjs";

const online = process.argv.includes("--online");
const records = await validateAll(await loadEntries());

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

let failed = 0;
for (const record of records) {
  if (record.errors.length === 0) {
    console.log(`ok    ${record.file}`);
    continue;
  }
  failed += 1;
  console.error(`FAIL  ${record.file}`);
  for (const error of record.errors) {
    console.error(`        ${error}`);
    if (process.env.GITHUB_ACTIONS && /^[a-z0-9-]+\.json$/.test(record.file)) {
      // Entry text is untrusted: keep it from forming a workflow command of its own.
      const safe = error.replace(/[\r\n%]/g, " ").replaceAll("::", ": :");
      console.error(`::error file=plugins/${record.file}::${safe}`);
    }
  }
}

console.log(`\n${records.length - failed} valid, ${failed} invalid`);
process.exit(failed ? 1 : 0);
