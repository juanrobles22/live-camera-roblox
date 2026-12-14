-- Place this Script in ServerScriptService.
-- The Roblox game server polls the HTTPS relay and updates a 64x36 Part screen.
local HttpService = game:GetService("HttpService")
local EncodingService = game:GetService("EncodingService")
local Workspace = game:GetService("Workspace")

local RELAY_URL = "https://YOUR-RELAY-DOMAIN.example"
local STREAM_TOKEN = "REPLACE_WITH_THE_SAME_RANDOM_SECRET"
local WIDTH, HEIGHT = 64, 36
local POLL_SECONDS = 0.5 -- 2 requests/second; keep below Roblox's HTTP request limits.
local PIXEL_SIZE = 0.22
local ORIGIN = Vector3.new(0, 18, -18)

local function validateConfig()
    assert(RELAY_URL:match("^https://") and not RELAY_URL:find("YOUR%-RELAY"), "Set RELAY_URL to your deployed HTTPS relay")
    assert(#STREAM_TOKEN >= 16 and not STREAM_TOKEN:find("REPLACE_WITH"), "Set STREAM_TOKEN to your relay secret")
end
validateConfig()

local old = Workspace:FindFirstChild("LiveCameraScreen")
if old then old:Destroy() end
local screen = Instance.new("Folder")
screen.Name = "LiveCameraScreen"
screen.Parent = Workspace
local parts = table.create(WIDTH * HEIGHT)
local previous = table.create(WIDTH * HEIGHT)
local index = 0
for y = 1, HEIGHT do
    for x = 1, WIDTH do
        index += 1
        local part = Instance.new("Part")
        part.Name = "LivePixel" .. index
        part.Anchored = true
        part.CanCollide = false
        part.CastShadow = false
        part.Material = Enum.Material.SmoothPlastic
        part.Size = Vector3.new(PIXEL_SIZE, PIXEL_SIZE, 0.08)
        part.Position = ORIGIN + Vector3.new((x - (WIDTH + 1) / 2) * PIXEL_SIZE, ((HEIGHT + 1) / 2 - y) * PIXEL_SIZE, 0)
        part.Color = Color3.new(0, 0, 0)
        part.Parent = screen
        parts[index] = part
        if index % 250 == 0 then task.wait() end
    end
end
print("LIVE CAMERA: Created", #parts, "pixels")

local lastSequence = 0
local endpoint = RELAY_URL .. "/frame?token=" .. HttpService:UrlEncode(STREAM_TOKEN)
while true do
    local ok, response = pcall(function()
        return HttpService:GetAsync(endpoint, true)
    end)
    if ok then
        local decodedOk, packet = pcall(function() return HttpService:JSONDecode(response) end)
        if decodedOk and packet and packet.seq and packet.seq > lastSequence and packet.width == WIDTH and packet.height == HEIGHT and type(packet.data) == "string" then
            local dataOk, rawBuffer = pcall(function()
                return EncodingService:Base64Decode(buffer.fromstring(packet.data))
            end)
            if dataOk and buffer.len(rawBuffer) == WIDTH * HEIGHT * 3 then
                local raw = buffer.tostring(rawBuffer)
                for i = 1, WIDTH * HEIGHT do
                    local byte = (i - 1) * 3 + 1
                    local r, g, b = string.byte(raw, byte, byte + 2)
                    local color = Color3.fromRGB(r, g, b)
                    if previous[i] ~= color then
                        parts[i].Color = color
                        previous[i] = color
                    end
                end
                lastSequence = packet.seq
            end
        end
    else
        warn("LIVE CAMERA: Relay request failed: " .. tostring(response))
    end
    task.wait(POLL_SECONDS)
end
