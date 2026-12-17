// Works out whether rexpkg (https://github.com/bedirhangull/rexpkg) can
// install a listed plugin, and why not when it can't.
//
// There are two ways. rexpkg reads a listing's install steps and follows the
// two shapes it can be sure about:
//
//   - git clone <the plugin's repository> ~/.config/rex/...
//   - curl one .lua file from the plugin's repository on raw.githubusercontent.com
//
// with an init.lua line that is a plain require("...").setup(...), for the
// action and keymap types. It never runs the commands.
//
// A plugin that needs more, such as a helper command or a release archive,
// is installed from its recipe in recipes/<id>.json, which Publish puts in
// registry.json as the entry's `recipe`.
//
// This file mirrors internal/recipe/recipe.go in rexpkg: change both
// together. Both test scripts/testdata/registry-2026-12-17.json and expect
// the same fourteen plugins to be installable.

const cloneRE = /^git\s+clone\s+(?:--depth[ =]1\s+)?(\S+?)\s+(\S+)$/;
const rawRE = /https:\/\/raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/([\w.-]+)\/([\w./-]+\.lua)(?:\s|$)/;
const requireRE = /^require\s*\(?\s*["']([\w.-]+)["']\s*\)?/;
const UNSAFE = /[|;`$&]/;

/**
 * @param {object} entry a registry entry, with its recipe as `recipe` when it has one
 * @returns {{ installable: boolean, reason: string | null, recipe: boolean }}
 */
export function rexpkgPlan(entry) {
  if (entry.recipe !== undefined) {
    const problem = checkRecipe(entry.recipe);
    return problem
      ? { installable: false, reason: `its recipe isn't valid: ${problem}`, recipe: true }
      : { installable: true, reason: null, recipe: true };
  }
  return { ...fromListing(entry), recipe: false };
}

const GUIDE = "https://github.com/bedirhangull/rex-plugin-registry/blob/main/AGENTS.md#installable-with-rexpkg";

/**
 * One or two sentences for a plugin's author: whether rexpkg can install
 * the plugin, and what would change that. Shown in the Validate summary and
 * in the reply to the submission form.
 */
export function rexpkgSummary(entry, plan = rexpkgPlan(entry)) {
  if (plan.installable) {
    const how = plan.recipe ? "installs it from its recipe" : "can install it";
    return `rexpkg ${how}, so the marketplace shows \`rexpkg install ${entry.id}\` first.`;
  }
  let hint = "";
  if (plan.recipe) {
    hint = "";
  } else if (entry.type === "action" || entry.type === "keymap") {
    hint = ` To change that, give the install steps the shape rexpkg follows: ${GUIDE}`;
  } else if (entry.type !== "script" && entry.type !== "events") {
    hint = ` If it is Lua that init.lua loads, with a helper command or a release archive beside it, a recipe makes it installable: ${GUIDE}`;
  }
  return `rexpkg can't install it: ${plan.reason}. The marketplace shows the listing's own steps.${hint}`;
}

const moduleRE = /^[A-Za-z0-9_][A-Za-z0-9_-]*(\.[A-Za-z0-9_][A-Za-z0-9_-]*)*$/;
const commandRE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const assetRE = /^[A-Za-z0-9._-]+$/;
const varRE = /\{[a-z]*\}/g;
const RECIPE_FIELDS = ["module", "files", "bin", "replace", "options", "notes", "release"];
const RELEASE_FIELDS = ["asset", "checksums", "strip"];

/**
 * What rexpkg would refuse in a recipe, or null. The same checks as
 * checkRecipe in rexpkg's recipe.go: the schema is stricter in places, and
 * this is what decides the `rexpkg` flag.
 * @returns {string | null}
 */
export function checkRecipe(r) {
  if (r === null || typeof r !== "object" || Array.isArray(r)) return "it isn't an object";
  for (const key of Object.keys(r)) {
    if (!RECIPE_FIELDS.includes(key)) return `rexpkg doesn't know the field "${key}"`;
  }
  if (typeof r.module !== "string" || !moduleRE.test(r.module)) {
    return `module ${JSON.stringify(r.module ?? "")} isn't a Lua module name`;
  }
  for (const [from, to] of Object.entries(r.files ?? {})) {
    if (!safeRel(from) || typeof to !== "string" || !safeRel(to)) {
      return `files maps "${from}" to "${to}", and both must be paths inside the plugin`;
    }
  }
  const seen = new Set();
  for (const name of r.bin ?? []) {
    if (typeof name !== "string" || !commandRE.test(name) || seen.has(name)) {
      return `bin names "${name}", which isn't one command name`;
    }
    seen.add(name);
  }
  for (const [file, swaps] of Object.entries(r.replace ?? {})) {
    if (!safeRel(file)) return `replace names "${file}", which isn't a path inside the plugin`;
    for (const [placeholder, text] of Object.entries(swaps ?? {})) {
      if (placeholder === "" || typeof text !== "string" || /[\n\r]/.test(placeholder + text)) {
        return `replace in ${file} has an empty placeholder or a line break`;
      }
      const bad = unknownVar(text, ["dir", "bin"]);
      if (bad) return bad;
    }
  }
  if (r.options !== undefined && r.options !== "") {
    const table = typeof r.options === "string" ? balanced(r.options.trim()) : null;
    if (!table || table.tail.trim() !== "" || table.head[0] !== "{") return "options isn't one Lua table";
    const bad = unknownVar(r.options, ["dir", "bin"]);
    if (bad) return bad;
  }
  for (const note of r.notes ?? []) {
    const bad = typeof note === "string" ? unknownVar(note, ["dir", "bin"]) : "a note isn't text";
    if (bad) return bad;
  }
  if (r.release !== undefined) {
    const rel = r.release;
    if (rel === null || typeof rel !== "object") return "release isn't an object";
    for (const key of Object.keys(rel)) {
      if (!RELEASE_FIELDS.includes(key)) return `rexpkg doesn't know the field "release.${key}"`;
    }
    if (typeof rel.asset !== "string" || !assetRE.test(rel.asset.replace(varRE, "x"))) {
      return `release asset "${rel.asset}" isn't a file name`;
    }
    const bad = unknownVar(rel.asset, ["tag", "version", "os", "arch"]);
    if (bad) return bad;
    if (rel.checksums !== undefined && rel.checksums !== "" && !assetRE.test(String(rel.checksums))) {
      return `release checksums "${rel.checksums}" isn't a file name`;
    }
    const strip = rel.strip ?? 0;
    if (!Number.isInteger(strip) || strip < 0 || strip > 4) return "release strip must be between 0 and 4";
  }
  return null;
}

function unknownVar(text, known) {
  for (const v of text.match(varRE) ?? []) {
    if (!known.includes(v.slice(1, -1))) return `${v} isn't something rexpkg fills in here`;
  }
  return null;
}

function fromListing(entry) {
  const no = (reason) => ({ installable: false, reason });

  if (entry.type === "script" || entry.type === "events") {
    return no("it's a script you run with rex do, not something init.lua loads");
  }
  if (entry.type !== "action" && entry.type !== "keymap") {
    return no(`it's ${article(entry.type)} plugin with its own install steps`);
  }
  const command = (entry.install?.command ?? "").trim();
  if (!command) return no("its listing has no install command to go by");
  if (!followsCommand(command, entry)) return no("it installs with its own script");
  const config = (entry.install?.config ?? "").trim();
  if (!config) return no("its listing has no init.lua line to go by");
  if (!parseConfig(config)) return no("its init.lua line does more than require(...).setup(...)");
  return { installable: true, reason: null };
}

function article(word = "") {
  return /^[aeiou]/.test(word) ? `an ${word}` : `a ${word}`;
}

function followsCommand(command, entry) {
  const clone = cloneRE.exec(command);
  if (clone) {
    if (!sameRepo(clone[1], entry.repository) || !clone[2].startsWith("~/.config/rex/")) return false;
    const dir = (entry.path ?? "").replace(/^\/+|\/+$/g, "");
    return dir === "" || safeRel(dir);
  }

  let found = false;
  for (const raw of command.split("&&")) {
    const part = raw.trim();
    if (part.startsWith("mkdir -p ") && !UNSAFE.test(part)) continue;
    if (!part.startsWith("curl ") || found || UNSAFE.test(part)) return false;
    const m = rawRE.exec(part);
    if (!m || !sameRepo(`https://github.com/${m[1]}/${m[2]}`, entry.repository) || !safeRel(m[4])) return false;
    found = true;
  }
  return found;
}

function sameRepo(a, b = "") {
  const norm = (s) => s.toLowerCase().replace(/\/+$/, "").replace(/\.git$/, "");
  return norm(a) === norm(b);
}

function safeRel(p) {
  if (!p || p.startsWith("/") || p.includes("\\")) return false;
  const parts = p.split("/");
  return !parts.some((s) => s === "" || s === "." || s === "..");
}

/**
 * Reads a line like require("x").setup{ key = "v" }.
 * @returns {{ module: string, options: string } | null}
 */
export function parseConfig(config) {
  const text = config.trim().replace(/;$/, "").trim();
  const m = requireRE.exec(text);
  if (!m) return null;
  let rest = text.slice(m[0].length).trim();
  if (rest === "") return { module: m[1], options: "{}" };
  if (!rest.startsWith(".setup")) return null;
  rest = rest.slice(".setup".length).trim();
  const arg = balanced(rest);
  if (!arg || arg.tail.trim() !== "") return null;
  if (arg.head[0] === "{") return { module: m[1], options: arg.head };
  const inner = arg.head.slice(1, -1).trim();
  if (inner === "") return { module: m[1], options: "{}" };
  if (inner[0] !== "{") return null;
  const table = balanced(inner);
  if (!table || table.tail.trim() !== "") return null;
  return { module: m[1], options: table.head };
}

// Splits s, which starts with ( or {, into the bracketed part and what
// follows it, skipping Lua strings and comments.
function balanced(s) {
  if (!s || (s[0] !== "(" && s[0] !== "{")) return null;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      for (; j < s.length && s[j] !== c; j++) if (s[j] === "\\") j++;
      if (j >= s.length) return null;
      i = j;
    } else if (c === "[") {
      const long = /^\[(=*)\[/.exec(s.slice(i));
      if (long) {
        const end = `]${long[1]}]`;
        const k = s.indexOf(end, i + long[0].length);
        if (k < 0) return null;
        i = k + end.length - 1;
        continue;
      }
      depth++;
    } else if (c === "-" && s[i + 1] === "-") {
      const k = s.indexOf("\n", i);
      if (k < 0) return null;
      i = k;
    } else if (c === "(" || c === "{") {
      depth++;
    } else if (c === ")" || c === "}" || c === "]") {
      depth--;
      if (depth === 0) return { head: s.slice(0, i + 1), tail: s.slice(i + 1) };
    }
  }
  return null;
}
