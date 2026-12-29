# Expansion audit of main c64a1f5

Vite builds index.html and controller.html. src/main.js initializes the Three.js engine, GSAP UI, mission state machine, input, profile and WebSocket client. Express serves / and /controller, avatar and profile APIs and static dist or Vite middleware. Use npm start with a persistent DATA_DIR and WebSocket upgrades. The static Vercel rewrites alone cannot run live rooms. JSON users are keyed by device IDs, with nested profile, mission history and room participation. These IDs are guest identifiers, not authenticated accounts. No admin authorization or seven-theme registry was found. axis-theme.css supplies the current look. No K.O.A.Q. selector exists in this revision. Preserve the six campaign missions, settings, profile storage and avatar paths.

Plan and baseline
1. Remove the indefinite 55/82.41/110 Hz oscillator bank started by AudioManager.init and three state entries. The stop method was unused and omitted the modulation oscillator. The later ensureContext override and unlock listeners could resume while muted.
2. Replace fixed seating, SET_ACTIVE_PLAYERS, input ownership, two score slots and opposing-player arithmetic in server.js. Keep the existing screen simulation, controller A/B/C and ROOM_JOIN flow.
3. Generalize MarsRoverMission, MarsRoverScene and HUD together. The rover is built from meshes with flight materials. Assets under public/models serve other missions. Camera 2 used a preview rectangle and players 3/4 had hidden lobby cards.
4. Integrate quiz routing and isolated events into the same service. Keep answers server-side. Test actual sockets, responsive layouts and production build.

## Running the expansion
Use Node 24 with Git LFS. Start with the existing repository at c64a1f59f8bc2af55939fdfc285cf4b7b8edfe98. The update archive contains replacements and additions only. Unpack over a separate checkout of that revision after fetching the original LFS assets. Keep data/users.json and any external DATA_DIR backed up. No user file is included in the update. For the local development branch these changes are already present.

```sh
npm ci
npm run build
npm test
npm start
```

Use the Node service on port 3000 or PORT. Set FRONTEND_URL to a reachable HTTPS origin for shared screens and QR codes. Set VITE_WS_URL at build time for a separate socket origin. Proxy /ws with WebSocket upgrades and proxy /api to the same server. Serve /, /controller and /quiz.html with their query strings. A quiz invite uses /quiz.html?pin=123456. The optional /operations.html dashboard requires AXIS_ADMIN_TOKEN on the server. Use a long private random value over TLS. Never put it in Vite configuration. Without that variable the operations endpoints are disabled. The dashboard lists live rooms with participants, recent matches, award counts and process metrics, and can lock or unlock joining.

Live rooms run in one Node process. There is no cross-process state replication. Finished races, quiz history and awards append to users.json through the current atomic file writer. New arrays and badge maps are optional for old users. There is no schema migration to roll back. Active matches are lost on process restart. A disconnected quiz host has 60 seconds to return with the session token. The rover display simulates physics and reports checkpoints. The server checks ownership, room configuration, sample uniqueness and finish requirements. It does not independently replay the physics. Do not use this build for prize competitions or expose the legacy unauthenticated profile APIs publicly. Device IDs provide continuity, but anyone with a device ID can still request its profile. Authoritative account authentication, privacy controls, reward abuse protection, retention limits and persistent room recovery need additional work.

### Play
Choose Multiplayer, select Individual with 2, 3 or 4 seats, or choose one of the balanced Alpha pairs. Bravo gets the remaining seats. PC as Screen uses all phones. This Device takes seat 01 and initially shows its camera, with a switch to all cameras. A driver joins from /controller?room=CODE. Spectators use /controller?spectator=1 and enter the PIN. Phones use the directional pad and A, B and C. The first phone is treated as ready host. In 2v2 each teammate must take one photo, the team must collect three distinct samples, and either teammate may finish at the hut. The first valid finish ends play for all. Unfinished pilots are ranked by score, then slot. A repeated team checkpoint adds no points.

K.O.A.Q. supports a mixed 35-question pack and custom packs stored in the organizer browser. The editor uses vertical bars between options and answer strings. Multiple and ordered questions use explicit confirmation. URL media must use HTTPS. For typed questions enter accepted alternatives. Numerical tolerance is absolute. The built-in set is a starting bank, with broad NASA references and two AXIS rules questions. It has not undergone a full per-item independent review. There are no seven existing theme IDs or palette definitions on the audited branch to synchronize. The current page uses the existing space background and gold accent. The organizer has no proprietary theme replacements.

### Verification
Production build passed with Vite's large-chunk warning for the main game. Node syntax checks passed. No lint or type-check script was present. npm test passed 17 tests including both legacy network runners. The separate decision-tree validation passed 11 of 11 endings. The suite uses a temporary data directory, a real Node server and loopback WebSockets. It tests checkpoints, team finishes, readiness, spectator isolation, forged steering, seats, reconnect tokens, quiz timing, last-seat contention, duplicate and late submissions, answer redaction, custom multi-select, organizer recovery and operations authorization. It does not test the physical path to every sample with four phones.

| Active quiz participants | Added clients | Batch join ms | Server RSS KiB |
|---:|---:|---:|---:|
| 1 | 1 | 1 | 78,880 |
| 10 | 9 | 8 | 78,924 |
| 25 | 15 | 14 | 80,064 |
| 40 | 15 | 25 | 83,628 |
| 55 | 15 | 40 | 89,644 |

Latest run measured from sending the join batch on connected sockets until all join acknowledgments. The server also retained earlier rover test rooms. At 55 participants, answer acknowledgment measured 5.21 ms median and 5.44 ms p95. The 56th participant was rejected. This is a local burst test, not a sustained WAN measurement. Synchronous JSON writes and repeated roster broadcasts are likely scaling bottlenecks.

Headless Chromium with software WebGL rendered four cameras on a 1200 × 700 shared display with four independent 390 × 844 touch-enabled browser contexts. Holding forward changed rover Z coordinates from approximately [0,5,0,-5] to [1.08,5.54,1.08,-4.46]. All four logged one photo. Frame intervals sampled after the inputs were 548, 620, 642, 658, 628 and 581 ms. This misses 30 FPS by a large margin on SwiftShader. A separate This Device run showed one camera and switched to two. No hardware GPU, physical phone or production deployment tests were performed. Quiz entry had no body overflow at the ten requested widths. The full viewport matrix for every other screen remains unverified. The quiz browser test exercised create, link join, answer, refresh, reveal, manual advance, podium, rematch and mute. On the organizer page the instrumented count at the end was one AudioContext and zero active oscillators. No acoustic listening test or long-duration soak was performed. The media loops and SFX have separate levels. Complete scene-specific scoring, crossfades, 3D audio, all requested effects and independent category buses remain incomplete.

### Graphics coverage
* The existing renderer uses ACES, anti-aliasing, PBR, procedural normal and packed roughness/AO maps, deterministic terrain heights, regional vertex blending, crater ridges, instanced rocks, directional shadows, airborne particles, wheel dust, material wear, solar panel Fresnel and a layered sky dust shader. This expansion adjusts the palette, adds wheel treads, hubs, struts, per-wheel height sampling, identity labels, matching lamp colors, shared shadow updates, scissor regions, reduced terrain density, and adaptive pixel ratio for slow split views. The new flags use camera-facing textures on physical poles. They have no cloth simulation.
* Approximations include atmospheric scattering through haze and directional sky shading, suspension through terrain sampling, and region changes through color interpolation. PBR metalness is material based. The terrain is a fixed grid per preset. Split rendering bypasses post-processing to avoid cross-camera bleed. No claim of measured speedup over the original build.
* Open work includes a detailed licensed replacement rover, new baked textures and decals, articulated arm IK, wheel tracks, high-end shadow and reflection passes, physical Rayleigh/Mie integration, volumetric lighting, SSAO, motion blur, erosion, clipmaps, progressive LOD, more complete adaptive presets and matched before/after measurements. Water caustics, underwater reflections, subsurface skin, indoor facades, procedural modular architecture and exhaust shock diamonds are outside the Mars rover terrain use case. Competitive drivers share the same course.
* Remaining feature gaps include the seven source themes, extensive reviewed packs, organizer previews, durable custom packs across devices, detailed analytics, full XP economy, operator question editing, advanced profile/settings controls and all-mode accessibility QA. The landing orb has animated rings, a crown and an expanding link, with reduced motion support. The original guest system and controller flow are retained.
