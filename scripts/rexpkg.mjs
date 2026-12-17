// Works out whether rexpkg (https://github.com/bedirhangull/rexpkg) can
// install a listed plugin, and why not when it can't.
//
// rexpkg reads a listing's install steps and follows only the two shapes it
// can be sure about:
//
//   - git clone <the plugin's repository> ~/.config/rex/...
//   - curl one .lua file from the plugin's repository on raw.githubusercontent.com
//
// with an init.lua line that is a plain require("...").setup(...), for the
// action and keymap types. It never runs the commands.
//
// This file mirrors internal/recipe/recipe.go in rexpkg: change both
// together. Both test scripts/testdata/registry-2026-12-17.json and expect
// the same ten plugins to be installable.

const cloneRE = /^git\s+clone\s+(?:--depth[ =]1\s+)?(\S+?)\s+(\S+)$/;
const rawRE = /https:\/\/raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/([\w.-]+)\/([\w./-]+\.lua)(?:\s|$)/;
const requireRE = /^require\s*\(?\s*["']([\w.-]+)["']\s*\)?/;
const UNSAFE = /[|;`$&]/;

/**
 * @param {object} entry a registry entry
 * @returns {{ installable: boolean, reason: string | null }}
 */
export function rexpkgPlan(entry) {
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
