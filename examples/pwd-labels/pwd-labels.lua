-- PWD Labels
-- Labels each terminal with the folder it is in, and keeps the label up to
-- date as you change directory.
--
--   rex do ~/.config/rex/plugins/pwd-labels/pwd-labels.lua --all
--
-- Leave out --all to label only the session you run it in. Ctrl-C stops it.

local function decode(text)
  return (text:gsub("%%(%x%x)", function(hex)
    return string.char(tonumber(hex, 16))
  end))
end

local function label_for(pwd)
  -- ev.pwd is a file:// URL: drop the scheme and host, then unescape.
  local path = decode((pwd:gsub("^file://[^/]*", "")))
  if path == os.getenv("HOME") then return "~" end
  return path:match("([^/]+)/?$") or "/"
end

rex.on("terminal.pwd_changed", function(ctx, ev)
  if ev.pwd == nil or ctx.block_id == nil then return end
  rex.session.set_block_label{
    block_id = ctx.block_id,
    label    = label_for(ev.pwd),
  }
end)
