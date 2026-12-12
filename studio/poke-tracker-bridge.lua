--------------------------------------------------------------------------------
-- Poke Tracker Bridge v1.0.0
-- Roblox Tableboard Studios · the Project 2027 tracker, inside Roblox Studio
--
-- A dock panel that reads the live tracker this website publishes and shows:
--   · the YES / MAYBE / NO / YEAH answer and the check tally
--   · live stats (visits, players now, members, favorites)
--   · momentum from the automatic daily history
--   · the last signals from the checker's signal log
--
-- INSTALL (one minute):
--   1. Copy this whole file.
--   2. In Roblox Studio, create a new Script and paste the code in.
--   3. Right-click the Script -> "Save as Plugin".
--   4. Game Settings -> Security -> turn on "Allow HTTP Requests".
--   5. Click the "Tracker" toolbar button.
--
-- The panel re-reads the tracker every 5 minutes and every time it opens.
-- Data source: https://zephplays134.github.io/project-2027-website/
--------------------------------------------------------------------------------

local PLUGIN = plugin

if not PLUGIN then
	warn("[Poke Tracker Bridge] Run this as a plugin: paste it into a Script, right-click the Script and choose Save as Plugin.")
	return
end

local HttpService = game:GetService("HttpService")

local BASE = "https://zephplays134.github.io/project-2027-website/"
local REFRESH_SECONDS = 300

-- helpers ---------------------------------------------------------------------

local MONTHS = {"Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"}

local function comma(n)
	n = tonumber(n)
	if not n then return "?" end
	local s = tostring(math.floor(n))
	local grouped = (s:reverse():gsub("(%d%d%d)", "%1,"))
	local out = grouped:reverse()
	if out:sub(1, 1) == "," then out = out:sub(2) end
	return out
end

local function whenText(iso)
	if type(iso) ~= "string" then return "unknown time" end
	local y, mo, d, h, mi = iso:match("^(%d%d%d%d)%-(%d%d)%-(%d%d)T(%d%d):(%d%d)")
	if not y then return iso end
	local hour = tonumber(h)
	local ampm = "AM"
	if hour >= 12 then ampm = "PM" end
	if hour == 0 then hour = 12 elseif hour > 12 then hour = hour - 12 end
	return string.format("%s %d, %d:%02d %s UTC", MONTHS[tonumber(mo)] or "?", tonumber(d), hour, tonumber(mi), ampm)
end

local function fetchJson(path)
	local ok, body = pcall(function()
		return HttpService:GetAsync(BASE .. path .. "?ts=" .. tostring(os.time()))
	end)
	if not ok then return nil, tostring(body) end
	local ok2, data = pcall(function()
		return HttpService:JSONDecode(body)
	end)
	if not ok2 then return nil, "the tracker data could not be read" end
	return data
end

local function field(t, k)
	if type(t) == "table" then return t[k] end
	return nil
end

-- widget ----------------------------------------------------------------------

local info = DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Float, false, false, 340, 480, 280, 320)
local widget = PLUGIN:CreateDockWidgetPluginGui("PokeTrackerBridge_v1", info)
widget.Title = "Poke Tracker Bridge"

local function mk(class, props, parent)
	local inst = Instance.new(class)
	for k, v in pairs(props) do
		inst[k] = v
	end
	inst.Parent = parent
	return inst
end

local root = mk("Frame", { Size = UDim2.new(1, 0, 1, 0), BackgroundTransparency = 1 }, widget)
mk("UIListLayout", { Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder }, root)
mk("UIPadding", {
	PaddingLeft = UDim.new(0, 12), PaddingRight = UDim.new(0, 12),
	PaddingTop = UDim.new(0, 12), PaddingBottom = UDim.new(0, 12),
}, root)

local function label(text, height, textSize, color, order, wrapped)
	return mk("TextLabel", {
		Size = UDim2.new(1, 0, 0, height),
		BackgroundTransparency = 1,
		Font = Enum.Font.Gotham,
		TextSize = textSize,
		TextXAlignment = Enum.TextXAlignment.Left,
		TextYAlignment = Enum.TextYAlignment.Top,
		TextColor3 = color or Color3.fromRGB(205, 224, 255),
		Text = text,
		TextWrapped = wrapped and true or false,
		LayoutOrder = order,
	}, root)
end

local header = label("PROJECT 2027 TRACKER  ·  POKE BRIDGE", 18, 12, Color3.fromRGB(140, 190, 255), 1)
header.Font = Enum.Font.GothamBlack
local answer = label("…", 44, 34, Color3.fromRGB(110, 255, 190), 2)
answer.Font = Enum.Font.GothamBlack
local lineChecks = label("reading the tracker…", 18, 13, nil, 3)
local lineStats = label("…", 18, 13, nil, 4)
local lineMomentum = label("…", 18, 13, nil, 5)
local sigTitle = label("SIGNAL LOG", 16, 11, Color3.fromRGB(140, 190, 255), 6)
sigTitle.Font = Enum.Font.GothamBold
local signals = label("…", 150, 13, nil, 7, true)
local status = label("ready.", 30, 11, Color3.fromRGB(140, 160, 190), 8, true)

local btnRow = mk("Frame", { Size = UDim2.new(1, 0, 0, 30), BackgroundTransparency = 1, LayoutOrder = 9 }, root)
mk("UIListLayout", { Padding = UDim.new(0, 8), FillDirection = Enum.FillDirection.Horizontal, SortOrder = Enum.SortOrder.LayoutOrder }, btnRow)

local function button(text, order)
	return mk("TextButton", {
		Size = UDim2.new(0.32, 0, 1, 0),
		BackgroundColor3 = Color3.fromRGB(28, 52, 88),
		BorderSize = 0,
		Font = Enum.Font.GothamBold,
		TextSize = 12,
		TextColor3 = Color3.fromRGB(220, 235, 255),
		Text = text,
		LayoutOrder = order,
	}, btnRow)
end

local refreshBtn = button("REFRESH", 1)
local autoBtn = button("AUTO: ON", 2)
local siteBtn = button("OPEN SITE", 3)

local ANSWER_COLORS = {
	YES = Color3.fromRGB(110, 255, 190),
	MAYBE = Color3.fromRGB(255, 209, 102),
	NO = Color3.fromRGB(255, 107, 107),
	YEAH = Color3.fromRGB(120, 220, 255),
}

-- refresh ---------------------------------------------------------------------

local refreshing = false
local auto = true

local function refresh()
	if refreshing then return end
	refreshing = true
	status.Text = "Reading live tracker…"
	task.spawn(function()
		local snap, err1 = fetchJson("data/checks.json")
		local hist = fetchJson("data/history.json")
		local ev = fetchJson("data/events.json")
		if type(snap) ~= "table" then
			status.Text = "Could not read the tracker (" .. tostring(err1) .. "). Turn on Allow HTTP Requests (Game Settings > Security) and refresh."
			refreshing = false
			return
		end
		local ans = tostring(field(snap, "answer") or "?")
		answer.Text = ans
		answer.TextColor3 = ANSWER_COLORS[ans] or Color3.fromRGB(255, 255, 255)
		local yesC = tonumber(field(snap, "yesCount")) or 0
		local total = tonumber(field(snap, "total")) or 6
		lineChecks.Text = string.format("%d of %d checks say %s · checked %s", yesC, total, ans, whenText(field(snap, "checked_at")))
		local st = field(snap, "stats") or {}
		lineStats.Text = string.format("%s visits · %s playing now · %s members · %s favorites",
			comma(field(st, "visits")), comma(field(st, "playing")), comma(field(st, "members")), comma(field(st, "favs")))
		local mtext = "Momentum: the automatic history logs one point per day. First point on record."
		if type(hist) == "table" and #hist >= 2 then
			local a = hist[#hist]
			local b = hist[#hist - 1]
			local dv = (tonumber(field(a, "visits")) or 0) - (tonumber(field(b, "visits")) or 0)
			local dm = (tonumber(field(a, "members")) or 0) - (tonumber(field(b, "members")) or 0)
			mtext = string.format("Momentum: +%s visits and +%s members since %s.", comma(dv), comma(dm), tostring(field(b, "date") or "yesterday"))
		end
		lineMomentum.Text = mtext
		local parts = {}
		if type(ev) == "table" and type(field(ev, "events")) == "table" then
			local evs = ev.events
			local n = #evs
			for i = 0, math.min(n, 4) - 1 do
				local e2 = evs[n - i]
				if type(e2) == "table" and e2.text then
					table.insert(parts, "• " .. tostring(e2.text))
				end
			end
		end
		signals.Text = (#parts > 0) and table.concat(parts, "\n") or "No signals on record yet."
		status.Text = "Updated " .. whenText(os.date("!%Y-%m-%dT%H:%M:00Z")) .. " · re-reads every 5 min"
		refreshing = false
	end)
end

refreshBtn.MouseButton1Click:Connect(refresh)
autoBtn.MouseButton1Click:Connect(function()
	auto = not auto
	autoBtn.Text = "AUTO: " .. (auto and "ON" or "OFF")
end)
siteBtn.MouseButton1Click:Connect(function()
	PLUGIN:OpenUrl(BASE)
end)

local toolbar = PLUGIN:CreateToolbar("Poke Tracker Bridge")
local toggle = toolbar:CreateButton("Tracker", "Open the Project 2027 tracker panel", "")
toggle.Click:Connect(function()
	widget.Enabled = not widget.Enabled
end)
widget:GetPropertyChangedSignal("Enabled"):Connect(function()
	toggle:SetActive(widget.Enabled)
	if widget.Enabled then
		refresh()
	end
end)

task.spawn(function()
	while true do
		task.wait(REFRESH_SECONDS)
		if auto and widget.Enabled then
			pcall(refresh)
		end
	end
end)

refresh()
