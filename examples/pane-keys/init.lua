-- Pane Keys
-- Vim-style pane keys behind a prefix, for hands that learned tmux.
--
--   require("plugins.pane-keys").setup{ prefix = "ctrl+a" }
--
-- With the default prefix:
--   ctrl+a v   split right        ctrl+a h/j/k/l   focus left/down/up/right
--   ctrl+a s   split down         ctrl+a z         zoom the pane
--   ctrl+a x   close the pane
--
-- Options:
--   prefix  the key pressed first (default "ctrl+a")
--
-- The actions are the ones Rex for Mac provides.

local M = {}

local KEYS = {
  v = "pane.split.right",
  s = "pane.split.down",
  h = "pane.focus.left",
  j = "pane.focus.down",
  k = "pane.focus.up",
  l = "pane.focus.right",
  z = "pane.zoom",
  x = "pane.close",
}

function M.setup(opts)
  opts = opts or {}
  local prefix = opts.prefix or "ctrl+a"

  for key, action in pairs(KEYS) do
    rex.bind(prefix .. ">" .. key, action)
  end
end

return M
