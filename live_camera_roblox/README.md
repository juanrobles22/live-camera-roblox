# Live Camera → Roblox (prototype)

This is a first live-video bridge for the existing block-pixel Roblox project. It deliberately does **not** modify the prerecorded-video converter.

## What it does

1. A browser page captures a camera using `getUserMedia()`.
2. The page downsamples each frame to 64×36 RGB and POSTs it to the relay.
3. The Node/Express relay holds only the newest frame in memory.
4. A Roblox **server Script** polls the relay over HTTPS and changes 2,304 Parts.

Default rate: 2 frames/second. This is a proof-of-concept, not smooth full-motion video. Roblox's in-experience HTTP limit is 500 requests/minute per game server, so do not set the poll interval below 0.125 seconds; keep it slower for reliability.

## Run the relay locally

Requirements: Node.js 18+. The relay uses only Node's built-in modules, so no dependency installation is needed.

Set a private random token (at least 16 characters):

macOS/Linux:
```bash
export STREAM_TOKEN='use-a-long-random-secret-here'
npm start
```

PowerShell:
```powershell
$env:STREAM_TOKEN='use-a-long-random-secret-here'
npm start
```

Open `http://localhost:3000`. Localhost is treated as a secure context by modern browsers, so camera permission can work there. For an iPhone/Android or a camera on another network, deploy this app to a public HTTPS host and open the HTTPS URL on that device. A phone cannot use your computer's `localhost` address.

## Roblox setup

1. Publish the relay to a public HTTPS host (or use a temporary HTTPS tunnel for testing).
2. In Studio, enable **Allow HTTP Requests** under Experience Settings → Security.
3. Create a Script in `ServerScriptService` and paste `LiveCameraReceiver.server.lua`.
4. Set `RELAY_URL` to the deployed HTTPS base URL (no trailing slash).
5. Set `STREAM_TOKEN` to the exact same secret used as the relay's `STREAM_TOKEN` environment variable and entered on the camera webpage.
6. Press Play. The Script creates the 64×36 pixel screen and updates it when new frames arrive.

## Security and camera compatibility

- Treat the token like a password. Do not publish it in a public place file or share it with strangers. This starter prototype uses a query-string token for simple compatibility; use a stronger per-session auth design before public release.
- The relay stores only the latest frame in memory; it does not record video.
- Camera access always requires a user permission prompt.
- Built-in/USB webcams and phone browser cameras are the first supported sources. Security cameras that expose only RTSP/ONVIF need a separate bridge (for example, camera vendor software or an RTSP-to-browser/WebRTC gateway); a normal webpage cannot directly read every proprietary camera stream.
- This prototype sends video only; audio is not included.
- The Roblox server performs the polling because in-experience `HttpService` requests are server-side. It updates Parts on the server, so changes replicate to players.

## Known prototype limitations

- 64×36 resolution and 2 FPS are intentional to keep payload and Part-update cost modest.
- All players in a server see the same camera feed.
- A public hosted relay is required for Roblox's cloud servers; `localhost` on your computer is not reachable by a live Roblox game server.
- For lower latency and higher frame rates, the next iteration should use a streaming transport and a more efficient Roblox rendering strategy. Do not assume raw high-resolution video can be sent through ordinary polling.
