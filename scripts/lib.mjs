import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { checkRecipe } from "./rexpkg.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PLUGINS_DIR = path.join(ROOT, "plugins");
export const RECIPES_DIR = path.join(ROOT, "recipes");
export const SCHEMA_PATH = path.join(ROOT, "schema", "plugin.schema.json");
export const RECIPE_SCHEMA_PATH = path.join(ROOT, "schema", "recipe.schema.json");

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

const validators = new Map();

async function validatorFor(schemaPath) {
  if (!validators.has(schemaPath)) {
    const schema = JSON.parse(await readFile(schemaPath, "utf8"));
    const ajv = new Ajv2020({ allErrors: true, strict: true });
    validators.set(schemaPath, ajv.compile(schema));
  }
  return validators.get(schemaPath);
}

export function getValidator() {
  return validatorFor(SCHEMA_PATH);
}

function describe(error, what = "entry") {
  const where = error.instancePath ? error.instancePath.slice(1).replaceAll("/", ".") : what;
  switch (error.keyword) {
    case "required":
      return `${where}: missing "${error.params.missingProperty}"`;
    case "additionalProperties":
      return `${where}: unknown field "${error.params.additionalProperty}"`;
    case "enum":
      return `${where}: must be one of ${error.params.allowedValues.join(", ")}`;
    case "pattern":
      return `${where}: has an unexpected format`;
    case "propertyNames":
      return `${where}: "${error.params.propertyName}" has an unexpected format`;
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

/** Every .json file in a folder, parsed, with any parse error. */
async function loadFolder(dir, name) {
  // An empty folder is a valid one, and so is none at all.
  const found = await readdir(dir).catch((err) => {
    if (err.code === "ENOENT") return [];
    throw err;
  });
  const files = found.filter((f) => !f.startsWith(".")).sort();
  const records = [];
  for (const file of files) {
    const full = path.join(dir, file);
    const record = { file, full, entry: null, errors: [] };
    if (!file.endsWith(".json")) {
      record.errors.push(`${name}/ only holds .json files`);
    } else {
      try {
        record.entry = JSON.parse(await readFile(full, "utf8"));
      } catch (err) {
        record.errors.push(`not valid JSON: ${err.message}`);
      }
    }
    records.push(record);
  }
  return records;
}

/** Every entry in plugins/, with the file it came from and any parse error. */
export function loadEntries() {
  return loadFolder(PLUGINS_DIR, "plugins");
}

/**
 * Every recipe in recipes/. A recipe says how rexpkg installs a plugin whose
 * listing it can't follow; its file is named after the plugin it is for.
 * `entry` holds the recipe, as it does for a plugin's record.
 */
export function loadRecipes() {
  return loadFolder(RECIPES_DIR, "recipes");
}

/** A recipe as it is published and as rexpkg reads it: without $schema. */
export function publishedRecipe(recipe) {
  const { $schema: _schema, ...rest } = recipe;
  return rest;
}

/**
 * Checks every recipe: the schema, what rexpkg itself would refuse, and that
 * it belongs to a listed plugin.
 */
export async function validateRecipes(recipes, entries) {
  const validate = await validatorFor(RECIPE_SCHEMA_PATH);
  const ids = new Set(entries.filter((r) => r.entry).map((r) => r.entry.id));
  for (const record of recipes) {
    if (!record.entry) continue;
    if (!validate(record.entry)) {
      record.errors.push(...new Set(validate.errors.map((e) => describe(e, "recipe"))));
    }
    const refused = record.errors.length ? null : checkRecipe(publishedRecipe(record.entry));
    if (refused) record.errors.push(`rexpkg would refuse it: ${refused}`);
    const id = record.file.replace(/\.json$/, "");
    if (!ids.has(id)) {
      record.errors.push(`there is no plugins/${id}.json: a recipe is named after the plugin it installs`);
    }
  }
  return recipes;
}

/** Recipes by plugin id, for the ones that passed. */
export function recipesById(recipes) {
  const byId = new Map();
  for (const record of recipes) {
    if (record.entry && record.errors.length === 0) {
      byId.set(record.file.replace(/\.json$/, ""), publishedRecipe(record.entry));
    }
  }
  return byId;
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
  return { status: response.status, data: response.ok ? await response.json() : null };
}

/** Returns the entry with its keys in the canonical order. */
export function ordered(entry) {
  const out = {};
  for (const key of FIELD_ORDER) if (entry[key] !== undefined) out[key] = entry[key];
  for (const key of Object.keys(entry)) if (!(key in out)) out[key] = entry[key];
  return out;
}
