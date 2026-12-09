-- Project Picker
-- Adds an "Open Project…" action: pick a folder from the command palette and
-- open it in a new window.
--
--   require("plugins.project-picker").setup{ roots = { "~/code", "~/work" } }
--
-- Options:
--   roots  folders whose subfolders are your projects (default { "~/code" })
--   key    bind the action to this key (optional)
--
-- The folders are listed on the machine that loads init.lua.

local M = {}

local SHELL = "com.superlogical.terminal.shell"
local MAX_ITEMS = 2000 -- the most rex.ui.pick accepts

local function home()
  return os.getenv("HOME") or os.getenv("USERPROFILE") or ""
end

local function expand(dir)
  return (dir:gsub("^~", home()))
end

local function shorten(dir)
  local h = home()
  if h ~= "" and dir:sub(1, #h) == h then return "~" .. dir:sub(#h + 1) end
  return dir
end

local function projects(roots)
  local items = {}
  for _, root in ipairs(roots) do
    local r = rex.exec({
      "find", expand(root),
      "-mindepth", "1", "-maxdepth", "1",
      "-type", "d", "-not", "-name", ".*",
    }, { stderr = false, timeout = 10 })
    if r ~= nil then
      for dir in r.stdout:gmatch("[^\n]+") do
        items[#items + 1] = {
          id       = dir,
          title    = dir:match("([^/]+)/?$") or dir,
          subtitle = shorten(dir),
          icon     = "folder",
        }
      end
    end
  end

  table.sort(items, function(a, b) return a.title:lower() < b.title:lower() end)
  while #items > MAX_ITEMS do items[#items] = nil end
  return items
end

function M.setup(opts)
  opts = opts or {}
  local roots = opts.roots or { "~/code" }

  rex.action{
    name        = "open_project",
    title       = "Open Project…",
    description = "Pick a project folder and open it in a new window.",
    run         = function(ctx, args)
      local items = projects(roots)
      if #items == 0 then
        error("no folders found in " .. table.concat(roots, ", "), 0)
      end

      local dir = rex.ui.pick{
        title       = "Open project",
        placeholder = "Filter projects",
        items       = items,
      }
      if dir == nil then return end

      local w, err = rex.session.new_window{
        layout = rex.layout.block{ flavor = SHELL, options = { cwd = dir } },
      }
      if err ~= nil then error(err, 0) end
      return { window_id = w.window_id, cwd = dir }
    end,
  }

  if opts.key then rex.bind(opts.key, "open_project") end
end

return M
