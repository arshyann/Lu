# IRONWRECK — 3D Multiplayer Car Combat Arena

Open-world 3D multiplayer vehicle combat built with **HTML5**, **CSS3**, **Three.js**, **PeerJS (WebRTC)**, and the **Web Audio API**.  
No finish line, no laps — just free-roam combat, drifting skid marks, sparks, rocket explosions, and real peer-to-peer multiplayer using **6-digit OTP room codes**.

## Project Files

- `index.html` — Game UI structure (Main Menu, Vehicle Garage, 6-digit OTP Lobby, HUD, Radar, Mobile Touch Controls, Modals)
- `styles.css` — Military-industrial UI theme, responsive landscape layout, tactile buttons, OTP cells
- `textures.js` — Procedural PBR Canvas textures (concrete, asphalt roads, corrugated shipping containers, warehouse steel, wood crates, hazard barriers, diamond plate ramps, tire tread, carbon fiber, sky dome, PMREM environment reflections, particle sprites)
- `vehicles.js` — 5 sculpted 3D combat vehicles (Muscle Car, Sports Coupe, Heavy Armored Rig, Off-Road 4x4 SUV, Hypercar) with rotating turrets, treaded wheels, headlights, brake lights, boost flames & shield domes
- `audio.js` — Reactive Web Audio API synthesizer (engine RPM pitch, tire screech, machine gun, rockets, plasma, mines, explosions, sparks, crashes, power-ups, ambience)
- `network.js` — Real PeerJS WebRTC multiplayer layer with 6-digit numeric OTP codes, STUN/TURN configuration, heartbeat ping, authoritative host sync, and disconnect/reconnect handling
- `game.js` — Main 3D engine, 280m×280m industrial arena, arcade-sim vehicle physics, drift skid marks, particle/explosion/pollution systems, radar minimap, desktop & mobile controls

## Running Locally

You can serve the folder with any static HTTP server:

```bash
# Python 3
python3 -m http.server 8080

# or Node.js
npx serve -l 8080
```

Then open `http://localhost:8080` in Chrome, Edge, Firefox, or Safari.

## How to Play Multiplayer (Two Devices)

1. Open the game on both devices (desktop or mobile phone).
2. **Player 1 (Host)**: Click **MULTIPLAYER → CREATE 6-DIGIT ROOM**. A numeric OTP code (e.g. `482910`) is displayed. Click **COPY CODE** to share it.
3. **Player 2 (Guest)**: Click **MULTIPLAYER**, type the 6 digits into the OTP boxes, and click **CONNECT & DEPLOY**.
4. Both vehicles spawn immediately in the same arena via direct WebRTC P2P!

### PeerJS & TURN Server Configuration

By default, `network.js` uses the public PeerJS cloud signaling server (`0.peerjs.com`) and public Google/Twilio STUN servers. That works on most home Wi-Fi and mobile connections.

For **strict corporate firewalls or symmetric mobile carrier NATs**, direct P2P connections may fail unless you add a **TURN relay server** in `network.js`:

```js
const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    {
      urls: 'turn:your-turn-server.example.com:3478',
      username: 'your-username',
      credential: 'your-password',
    },
  ],
};
```

You can self-host TURN with **coturn** or use a hosted relay such as Metered Open Relay / Cloudflare Calls / Twilio NTS.

## Deploying Online

Deploy the static files as-is to any HTTPS host (HTTPS is required for Fullscreen, Pointer Lock, and WebRTC on mobile browsers):

- **Netlify** / **Vercel** / **GitHub Pages** / **Cloudflare Pages** — upload the root folder, no build step required.

## Controls

| Action | Desktop | Mobile |
|---|---|---|
| Drive / Reverse | `W` / `S` | `GAS` / `REV` buttons |
| Steer | `A` / `D` | Left circular joystick |
| Drift (Skid Marks) | `SPACE` | `DRIFT` button |
| Nitro Boost | `SHIFT` | `BOOST` button |
| Aim Turret | Mouse | Drag upper-right aim pad |
| Fire Weapon | Left Click | `FIRE` button |
| Switch Weapon | `1`–`4` (`R` reload rockets) | Tap weapon slots |
| Special Ability | `E` | `SPEC` button |
| Pause | `ESC` | Top-right `❚❚` button |
