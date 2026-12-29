# Expansion audit of main c64a1f5

Vite builds index.html and controller.html. src/main.js initializes the Three.js engine, GSAP UI, mission state machine, input, profile and WebSocket client. Express serves / and /controller, avatar and profile APIs and static dist or Vite middleware. Use npm start with a persistent DATA_DIR and WebSocket upgrades. The static Vercel rewrites alone cannot run live rooms. JSON users are keyed by device IDs, with nested profile, mission history and room participation. These IDs are guest identifiers, not authenticated accounts. No admin authorization or seven-theme registry was found. axis-theme.css supplies the current look. No K.O.A.Q. selector exists in this revision. Preserve the six campaign missions, settings, profile storage and avatar paths.

Plan and baseline
1. Remove the indefinite 55/82.41/110 Hz oscillator bank started by AudioManager.init and three state entries. The stop method was unused and omitted the modulation oscillator. The later ensureContext override and unlock listeners could resume while muted.
2. Replace fixed seating, SET_ACTIVE_PLAYERS, input ownership, two score slots and opposing-player arithmetic in server.js. Keep the existing screen simulation, controller A/B/C and ROOM_JOIN flow.
3. Generalize MarsRoverMission, MarsRoverScene and HUD together. The rover is built from meshes with flight materials. Assets under public/models serve other missions. Camera 2 used a preview rectangle and players 3/4 had hidden lobby cards.
4. Integrate quiz routing and isolated events into the same service. Keep answers server-side. Test actual sockets, responsive layouts and production build.
