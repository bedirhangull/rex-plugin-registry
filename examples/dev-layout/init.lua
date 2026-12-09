-- Dev Layout
-- Adds an "Open Dev Layout" action: one window split three ways, with a shell
-- on the left, your dev command at the top right and a spare shell below it.
--
--   require("plugins.dev-layout").setup{ command = "npm run dev" }
--
-- Options (each can also be passed as an argument when the action runs):
--   command  typed into the top-right pane (optional)
--   cwd      directory every pane starts in (optional)
--   ratio    share of the width given to the left pane, 0 to 1 (default 0.6)
--   key      bind the action to this key (optional)

local M = {}

local SHELL = "com.superlogical.terminal.shell"

local function pane(cwd, input)
  local options = {}
  if cwd then options.cwd = cwd end
  -- Typed at the prompt instead of run directly, so the shell is still there
  -- when the command stops.
  if input then options.initial_input = input .. "\r" end

  local block = { flavor = SHELL }
  if next(options) ~= nil then block.options = options end
  return rex.layout.block(block)
end

function M.setup(opts)
  opts = opts or {}

  rex.action{
    name        = "dev_layout",
    title       = "Open Dev Layout",
    description = "A shell, your dev command and a spare shell in one window.",
    args        = { command = "string?", cwd = "string?", ratio = "number?" },
    run         = function(ctx, args)
      local cwd = args.cwd or opts.cwd
      local command = args.command or opts.command
      local ratio = args.ratio or opts.ratio or 0.6

      local w, err = rex.session.new_window{
        layout = rex.layout.horizontal(ratio,
          pane(cwd),
          rex.layout.vertical(0.5, pane(cwd, command), pane(cwd))),
      }
      if err ~= nil then error(err, 0) end
      return { window_id = w.window_id }
    end,
  }

  if opts.key then rex.bind(opts.key, "dev_layout") end
end

return M
