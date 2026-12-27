-- 속도계 (StarterPlayerScripts): 열차에 앉아 있는 동안 속도와 높이를 표시합니다.
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")

local player = Players.LocalPlayer
local gui = Instance.new("ScreenGui")
gui.Name = "RideHud"
gui.ResetOnSpawn = false
gui.Parent = player:WaitForChild("PlayerGui")

local label = Instance.new("TextLabel")
label.Size = UDim2.new(0, 260, 0, 64)
label.Position = UDim2.new(0.5, -130, 0, 16)
label.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
label.BackgroundTransparency = 0.15
label.TextColor3 = Color3.fromRGB(30, 40, 50)
label.Font = Enum.Font.GothamBold
label.TextSize = 22
label.Visible = false
label.Parent = gui
local corner = Instance.new("UICorner")
corner.CornerRadius = UDim.new(0, 10)
corner.Parent = label

local lastPos, lastT
RunService.RenderStepped:Connect(function()
	local char = player.Character
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	local seat = hum and hum.SeatPart
	if seat and seat:IsA("Seat") and seat.Parent and seat.Parent.Name:find("_Car") then
		local pos = seat.Position
		local now = os.clock()
		if lastPos and lastT and now > lastT then
			local studsPerSec = (pos - lastPos).Magnitude / (now - lastT)
			local kmh = studsPerSec / 3 * 3.6 -- 3스터드 = 1m
			label.Text = string.format("%d km/h   높이 %d m", math.floor(kmh + 0.5), math.floor(pos.Y / 3 + 0.5))
			label.Visible = true
		end
		lastPos, lastT = pos, now
	else
		label.Visible = false
		lastPos, lastT = nil, nil
	end
end)
