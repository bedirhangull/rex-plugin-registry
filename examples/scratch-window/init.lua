-- Scratch Window
-- Adds an "Open Scratch Window" action: a new window with a fresh shell.
--
--   require("plugins.scratch-window").setup{ key = "shift+cmd+s" }
--
-- Options:
--   key  bind the action to this key (optional)
--   cwd  directory the shell starts in (optional)

local M = {}

local SHELL = "com.superlogical.terminal.shell"

function M.setup(opts)
  opts = opts or {}

  rex.action{
    name        = "scratch",
    title       = "Open Scratch Window",
    description = "Open a new window with a fresh shell.",
    args        = { cwd = "string?" },
    run         = function(ctx, args)
      local block = { flavor = SHELL }
      local cwd = args.cwd or opts.cwd
      if cwd then block.options = { cwd = cwd } end

      local w, err = rex.session.new_window{ layout = rex.layout.block(block) }
      if err ~= nil then error(err, 0) end
      return { window_id = w.window_id }
    end,
  }

  if opts.key then rex.bind(opts.key, "scratch") end
end

return M
