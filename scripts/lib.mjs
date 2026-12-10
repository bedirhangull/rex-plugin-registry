import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PLUGINS_DIR = path.join(ROOT, "plugins");
export const SCHEMA_PATH = path.join(ROOT, "schema", "plugin.schema.json");

/** Field order used when the tooling writes an entry. */
export const FIELD_ORDER = [
  "$schema",
  "id",
  "name",
  "description",
  "type",
  "repository",
  "path",
  "homepage",
  "author",
  "license",
  "tags",
  "platforms",
  "minRexVersion",
  "install",
];

let validator;

export async function getValidator() {
  if (!validator) {
    const schema = JSON.parse(await readFile(SCHEMA_PATH, "utf8"));
    const ajv = new Ajv2020({ allErrors: true, strict: true });
    validator = ajv.compile(schema);
  }
  return validator;
}

function describe(error) {
  const where = error.instancePath ? error.instancePath.slice(1).replaceAll("/", ".") : "entry";
  switch (error.keyword) {
    case "required":
      return `${where}: missing "${error.params.missingProperty}"`;
    case "additionalProperties":
      return `${where}: unknown field "${error.params.additionalProperty}"`;
    case "enum":
      return `${where}: must be one of ${error.params.allowedValues.join(", ")}`;
    case "pattern":
      return `${where}: has an unexpected format`;
    default:
      return `${where}: ${error.message}`;
  }
}

/** Schema errors for one entry, as readable strings. */
export async function schemaErrors(entry) {
  const validate = await getValidator();
  if (validate(entry)) return [];
  return [...new Set(validate.errors.map(describe))];
}

/** Every entry in plugins/, with the file it came from and any parse error. */
export async function loadEntries() {
  // An empty registry is a valid one, with or without the folder.
  const found = await readdir(PLUGINS_DIR).catch((err) => {
    if (err.code === "ENOENT") return [];
    throw err;
  });
  const files = found.filter((f) => !f.startsWith(".")).sort();
  const entries = [];
  for (const file of files) {
    const full = path.join(PLUGINS_DIR, file);
    const record = { file, full, entry: null, errors: [] };
    if (!file.endsWith(".json")) {
      record.errors.push("plugins/ only holds .json files");
    } else {
      try {
        record.entry = JSON.parse(await readFile(full, "utf8"));
      } catch (err) {
        record.errors.push(`not valid JSON: ${err.message}`);
      }
    }
    entries.push(record);
  }
  return entries;
}

/** Checks the schema cannot express: file names and duplicates. */
export async function validateAll(records) {
  const byName = new Map();
  const bySource = new Map();

  for (const record of records) {
    if (!record.entry) continue;
    record.errors.push(...(await schemaErrors(record.entry)));

    const { id, name, repository, path: dir } = record.entry;
    if (typeof id === "string" && record.file !== `${id}.json`) {
      record.errors.push(`file must be named ${id}.json to match its id`);
    }
    if (typeof name === "string") {
      const key = name.trim().toLowerCase();
      const first = byName.get(key);
      if (first) {
        // Reported on both files, so whichever one is new carries the error.
        record.errors.push(`name: "${name}" is already used by ${first.file}`);
        first.errors.push(`name: "${name}" is also used by ${record.file}`);
      } else byName.set(key, record);
    }
    if (typeof repository === "string") {
      const key = `${repository.toLowerCase()}#${dir ?? ""}`;
      const first = bySource.get(key);
      if (first) {
        record.errors.push(`repository: same repository and path as ${first.file}`);
        first.errors.push(`repository: same repository and path as ${record.file}`);
      } else bySource.set(key, record);
    }
  }
  return records;
}

export function parseRepository(url) {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+)$/.exec(url ?? "");
  return match ? { owner: match[1], repo: match[2] } : null;
}

export async function github(pathname) {
  const headers = { accept: "application/vnd.github+json", "user-agent": "rex-plugin-registry" };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(`https://api.github.com${pathname}`, { headers });
  // Some answers, such as an organization's public member check, have no body.
  const data = response.ok && response.status !== 204 ? await response.json() : null;
  return { status: response.status, data };
}

/** Returns the entry with its keys in the canonical order. */
export function ordered(entry) {
  const out = {};
  for (const key of FIELD_ORDER) if (entry[key] !== undefined) out[key] = entry[key];
  for (const key of Object.keys(entry)) if (!(key in out)) out[key] = entry[key];
  return out;
}
