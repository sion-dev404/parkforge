-- 열차 HUD (StarterPlayerScripts)
--  * 승강장에서 앉아 대기 중: 출발 카운트다운 + 속도 배율 조절 패널
--  * 운행 중: 속도(km/h)와 높이(m) 표시
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local player = Players.LocalPlayer
local gui = Instance.new("ScreenGui")
gui.Name = "RideHud"
gui.ResetOnSpawn = false
gui.Parent = player:WaitForChild("PlayerGui")

local function round(parent, r)
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, r)
	c.Parent = parent
end

-- 운행 중 표시
local label = Instance.new("TextLabel")
label.Size = UDim2.new(0, 280, 0, 56)
label.Position = UDim2.new(0.5, -140, 0, 16)
label.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
label.BackgroundTransparency = 0.15
label.TextColor3 = Color3.fromRGB(30, 40, 50)
label.Font = Enum.Font.GothamBold
label.TextSize = 22
label.Visible = false
label.Parent = gui
round(label, 10)

-- 출발 전 속도 조절 패널
local panel = Instance.new("Frame")
panel.Size = UDim2.new(0, 360, 0, 168)
panel.Position = UDim2.new(0.5, -180, 1, -200)
panel.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
panel.BackgroundTransparency = 0.05
panel.Visible = false
panel.Parent = gui
round(panel, 12)

local title = Instance.new("TextLabel")
title.Size = UDim2.new(1, -20, 0, 26)
title.Position = UDim2.new(0, 10, 0, 8)
title.BackgroundTransparency = 1
title.TextColor3 = Color3.fromRGB(30, 40, 50)
title.Font = Enum.Font.GothamBold
title.TextSize = 18
title.TextXAlignment = Enum.TextXAlignment.Left
title.Parent = panel

local value = Instance.new("TextLabel")
value.Size = UDim2.new(1, -20, 0, 40)
value.Position = UDim2.new(0, 10, 0, 36)
value.BackgroundTransparency = 1
value.TextColor3 = Color3.fromRGB(27, 110, 194)
value.Font = Enum.Font.GothamBold
value.TextSize = 30
value.Parent = panel

local sub = Instance.new("TextLabel")
sub.Size = UDim2.new(1, -20, 0, 20)
sub.Position = UDim2.new(0, 10, 0, 76)
sub.BackgroundTransparency = 1
sub.TextColor3 = Color3.fromRGB(90, 100, 110)
sub.Font = Enum.Font.Gotham
sub.TextSize = 14
sub.Parent = panel

local currentName, currentScale = nil, 1
local remote = ReplicatedStorage:WaitForChild("SetRideSpeed", 30)

local function send(scale)
	if remote and currentName then remote:FireServer(currentName, scale) end
end

local function button(text, x, w, onClick)
	local b = Instance.new("TextButton")
	b.Size = UDim2.new(0, w, 0, 36)
	b.Position = UDim2.new(0, x, 0, 112)
	b.BackgroundColor3 = Color3.fromRGB(238, 243, 240)
	b.TextColor3 = Color3.fromRGB(30, 40, 50)
	b.Font = Enum.Font.GothamBold
	b.TextSize = 16
	b.Text = text
	b.AutoButtonColor = true
	b.Parent = panel
	round(b, 8)
	b.MouseButton1Click:Connect(onClick)
	return b
end

button("−", 10, 44, function() send(currentScale - 0.1) end)
button("+", 306, 44, function() send(currentScale + 0.1) end)
local presets = { 0.5, 0.75, 1, 1.5, 2 }
for i, p in ipairs(presets) do
	button(math.floor(p * 100) .. "%", 60 + (i - 1) * 49, 46, function() send(p) end)
end

local lastPos, lastT
RunService.RenderStepped:Connect(function()
	local char = player.Character
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	local seat = hum and hum.SeatPart
	local name = seat and seat:IsA("Seat") and seat.Parent and seat.Parent.Name:match("^(.-)_Car")
	local trains = workspace:FindFirstChild("Trains")
	if not (name and trains) then
		label.Visible = false
		panel.Visible = false
		lastPos, lastT = nil, nil
		currentName = nil
		return
	end
	currentName = name
	local state = trains:GetAttribute(name .. "_State")
	if state == "wait" then
		currentScale = trains:GetAttribute(name .. "_Scale") or 1
		local depart = trains:GetAttribute(name .. "_Depart") or -1
		title.Text = name .. " — 출발 준비"
		value.Text = "속도 " .. math.floor(currentScale * 100 + 0.5) .. "%"
		sub.Text = depart >= 0 and ("출발까지 " .. depart .. "초 · 앉은 사람 누구나 조절 가능") or "승객을 기다리는 중"
		panel.Visible = true
		label.Visible = false
		lastPos, lastT = nil, nil
	else
		panel.Visible = false
		local pos = seat.Position
		local now = os.clock()
		if lastPos and lastT and now > lastT then
			local studsPerSec = (pos - lastPos).Magnitude / (now - lastT)
			local kmh = studsPerSec / 3 * 3.6 -- 3스터드 = 1m
			label.Text = string.format("%d km/h   높이 %d m", math.floor(kmh + 0.5), math.floor(pos.Y / 3 + 0.5))
			label.Visible = true
		end
		lastPos, lastT = pos, now
	end
end)
