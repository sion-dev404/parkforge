-- 미친 롤러코스터 운행 스크립트 (ServerScriptService)
-- CoasterData 모듈의 트랙 데이터(위치·위쪽·진행 방향·시간표)를 따라 열차를 움직입니다.
-- 승강장에서 열차 좌석에 앉으면(좌석에 닿으면 자동 착석) 잠시 뒤 출발합니다.
local RunService = game:GetService("RunService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local DATA = require(script.Parent:WaitForChild("CoasterData"))

local CARS = 2            -- 열차당 차량 수
local CAR_GAP = 13        -- 차량 사이 간격(스터드)
local BOARD_WAIT = 8      -- 첫 승객이 앉은 뒤 출발까지 기다리는 시간(초)
local MAX_WAIT = 40       -- 아무도 없어도 이 시간이 지나면 빈 열차는 대기 유지
local MIN_SCALE, MAX_SCALE = 0.3, 2.0 -- 출발 전에 고를 수 있는 속도 배율 범위

local function vec(a, i)
	local b = (i - 1) * 3
	return Vector3.new(a[b + 1], a[b + 2], a[b + 3])
end

-- 샘플 인덱스 f(0 기반, 소수 가능)에서의 열차 좌표계
local function frameAt(c, f)
	local n = c.n
	f = f % n
	local i0 = math.floor(f)
	local k = f - i0
	local i1 = (i0 + 1) % n
	local p = vec(c.P, i0 + 1):Lerp(vec(c.P, i1 + 1), k)
	local u = vec(c.U, i0 + 1):Lerp(vec(c.U, i1 + 1), k)
	local t = vec(c.T, i0 + 1):Lerp(vec(c.T, i1 + 1), k)
	t = t.Unit
	u = (u - t * u:Dot(t)).Unit
	local r = u:Cross(t) -- 오른쪽
	return CFrame.fromMatrix(p, -r, u), p
end

-- 시간 t에서의 샘플 인덱스(이분 탐색 + 선형 보간)
local function indexAtTime(c, t)
	local Tm = c.Tm
	local lo, hi = 1, #Tm
	while lo < hi do
		local mid = math.floor((lo + hi) / 2)
		if Tm[mid] < t then lo = mid + 1 else hi = mid end
	end
	local i = math.max(1, lo - 1)
	local a, b = Tm[i], Tm[math.min(#Tm, i + 1)]
	local k = 0
	if b > a then k = (t - a) / (b - a) end
	return (i - 1) + math.clamp(k, 0, 1)
end

local function makePart(parent, size, cf, color, material, shape)
	local p = Instance.new("Part")
	p.Size = size
	p.CFrame = cf
	p.Color = color
	p.Material = material or Enum.Material.SmoothPlastic
	if shape then p.Shape = shape end
	p.Anchored = true
	p.CanCollide = false
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.Parent = parent
	return p
end

local function makeCar(color, isFront, parent)
	local m = Instance.new("Model")
	m.Name = "Car"
	local origin = CFrame.new(0, 0, 0)
	local body = makePart(m, Vector3.new(8, 1, 11), origin, color, Enum.Material.Metal)
	body.CanCollide = true
	m.PrimaryPart = body
	makePart(m, Vector3.new(8.4, 0.6, 11.4), origin * CFrame.new(0, -0.8, 0), Color3.fromRGB(40, 44, 52), Enum.Material.Metal)
	for _, sx in ipairs({ -2.1, 2.1 }) do
		for _, sz in ipairs({ -2.6, 2.6 }) do
			local seat = Instance.new("Seat")
			seat.Size = Vector3.new(3.4, 0.8, 3)
			seat.CFrame = origin * CFrame.new(sx, 1.0, sz)
			seat.Color = Color3.fromRGB(35, 38, 46)
			seat.Material = Enum.Material.SmoothPlastic
			seat.Anchored = true
			seat.TopSurface = Enum.SurfaceType.Smooth
			seat.BottomSurface = Enum.SurfaceType.Smooth
			seat.Parent = m
			makePart(m, Vector3.new(3.4, 3.2, 0.6), origin * CFrame.new(sx, 2.6, sz + 1.5), Color3.fromRGB(35, 38, 46))
			makePart(m, Vector3.new(2.2, 1, 0.5), origin * CFrame.new(sx, 4.6, sz + 1.5), color)
		end
	end
	-- 안전바
	makePart(m, Vector3.new(8, 0.45, 0.45), origin * CFrame.new(0, 2.7, -3.6), Color3.fromRGB(242, 194, 48), Enum.Material.Metal)
	makePart(m, Vector3.new(8, 0.45, 0.45), origin * CFrame.new(0, 2.7, 1.5), Color3.fromRGB(242, 194, 48), Enum.Material.Metal)
	-- 바퀴
	for _, sx in ipairs({ -2.9, 2.9 }) do
		for _, sz in ipairs({ -3.6, 3.6 }) do
			makePart(m, Vector3.new(0.9, 2.2, 2.2), origin * CFrame.new(sx, -1.6, sz), Color3.fromRGB(150, 156, 166), Enum.Material.Metal, Enum.PartType.Cylinder)
		end
	end
	if isFront then
		local nose = makePart(m, Vector3.new(8, 2, 3), origin * CFrame.new(0, 0.3, -7), color, Enum.Material.Metal)
		nose.Shape = Enum.PartType.Block
		makePart(m, Vector3.new(6, 1.4, 2), origin * CFrame.new(0, 0.3, -8.8), Color3.fromRGB(250, 243, 223), Enum.Material.Metal)
	end
	m.Parent = parent
	return m
end

local folder = Instance.new("Folder")
folder.Name = "Trains"
folder.Parent = workspace

-- 출발 전 속도 조절: 승객이 보낸 배율을 검사해서 적용한다
local remote = Instance.new("RemoteEvent")
remote.Name = "SetRideSpeed"
remote.Parent = ReplicatedStorage
local control = {} -- 코스터 이름 -> { scale = 배율, state = "wait" | "run" }

remote.OnServerEvent:Connect(function(player, name, value)
	local ctl = type(name) == "string" and control[name]
	if not ctl or ctl.state ~= "wait" then return end
	if type(value) ~= "number" or value ~= value then return end
	local char = player.Character
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	local seat = hum and hum.SeatPart
	if not (seat and seat.Parent and seat.Parent.Name:sub(1, #name + 4) == name .. "_Car") then return end -- 이 열차에 앉은 사람만
	ctl.scale = math.clamp(math.floor(value * 20 + 0.5) / 20, MIN_SCALE, MAX_SCALE)
	folder:SetAttribute(name .. "_Scale", ctl.scale)
end)

local COLORS = { Color3.fromRGB(224, 51, 46), Color3.fromRGB(47, 127, 208) }

for ci, c in ipairs(DATA) do
	local cars = {}
	local seats = {}
	for k = 1, CARS do
		local car = makeCar(COLORS[((ci - 1) % #COLORS) + 1], k == 1, folder)
		car.Name = c.name .. "_Car" .. k
		cars[k] = car
		for _, d in ipairs(car:GetDescendants()) do
			if d:IsA("Seat") then table.insert(seats, d) end
		end
	end

	local ctl = { scale = 1, state = "wait" }
	control[c.name] = ctl
	folder:SetAttribute(c.name .. "_Scale", 1)
	folder:SetAttribute(c.name .. "_State", "wait")
	folder:SetAttribute(c.name .. "_Depart", -1)
	local sampleStep = c.stepMeters * 3 -- 샘플 간격(스터드)
	local gapSamples = CAR_GAP / sampleStep
	local riding = false
	local function place(f)
		for k = 1, CARS do
			local cf = frameAt(c, f - (k - 1) * gapSamples)
			cars[k]:PivotTo(cf * CFrame.new(0, 1.9, 0))
		end
	end
	local function occupants()
		local list = {}
		for _, s in ipairs(seats) do
			if s.Occupant then table.insert(list, s.Occupant) end
		end
		return list
	end
	local function lockRiders(lock)
		for _, hum in ipairs(occupants()) do
			if lock then
				hum:SetAttribute("OldJP", hum.JumpPower)
				hum:SetAttribute("OldJH", hum.JumpHeight)
				hum.JumpPower = 0
				hum.JumpHeight = 0
			else
				hum.JumpPower = hum:GetAttribute("OldJP") or 50
				hum.JumpHeight = hum:GetAttribute("OldJH") or 7.2
			end
		end
	end

	place(0)

	task.spawn(function()
		while true do
			-- 승강장 대기
			local waited, firstSeated = 0, nil
			while true do
				task.wait(0.25)
				waited = waited + 0.25
				if #occupants() > 0 then
					firstSeated = firstSeated or waited
					folder:SetAttribute(c.name .. "_Depart", math.max(0, math.ceil(BOARD_WAIT - (waited - firstSeated))))
					if waited - firstSeated >= BOARD_WAIT then break end
				else
					firstSeated = nil
					folder:SetAttribute(c.name .. "_Depart", -1)
				end
				if waited > MAX_WAIT then waited = 0 end
			end
			-- 운행
			riding = true
			c.state = "run"
			ctl.state = "run"
			folder:SetAttribute(c.name .. "_State", "run")
			lockRiders(true)
			local scale = ctl.scale -- 출발 순간 확정 (운행 중에는 바꿀 수 없음)
			local total = c.Tm[#c.Tm] / scale
			local t0 = os.clock()
			while true do
				local t = os.clock() - t0
				if t >= total then break end
				place(indexAtTime(c, t * scale))
				RunService.Heartbeat:Wait()
			end
			place(0)
			lockRiders(false)
			-- 하차
			for _, hum in ipairs(occupants()) do
				hum.Sit = false
				hum.Jump = true
			end
			riding = false
			c.state = "wait"
			ctl.state = "wait"
			ctl.scale = 1
			folder:SetAttribute(c.name .. "_Scale", 1)
			folder:SetAttribute(c.name .. "_State", "wait")
			folder:SetAttribute(c.name .. "_Depart", -1)
			task.wait(4)
		end
	end)
end

print("[ParkForge] 미친 롤러코스터 " .. #DATA .. "대 준비 완료. 승강장에서 열차 좌석에 앉아 보세요.")
