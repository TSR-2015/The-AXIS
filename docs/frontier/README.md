## Cinematic Frontier review

Base 955f7be. Keep in draft. The branch disables Vercel Git previews for codex/frontier-game. The SEO work stays separate in [#1](https://github.com/TSR-2015/The-AXIS/pull/1).

[Art direction](ART.md) · [Offline comparison](compare.html) · [Initial home](qa-before/home-1366.jpg) · [New home](qa-final/home-1366.jpg) · [Archive](qa-final/archive.jpg) · [Live 2v2](qa-final/shared-413.jpg) · [Results](qa-final/results.jpg)

### Review paths

- index.html, src/main.js and src/ui/frontier.css retain the emblem and DOM navigation. Play opens Solo or Multiplayer. The quiz uses its own entry. The in-game menu, archive, profile, records, quiz, controller and Operations use updated styles. Existing campaign state and progress are retained. DriverPreferences stores key swaps, palette, instrument contrast and paint under axis.driver.
- Host selects format and mode, then PC screen or This device. MultiplayerManager sends SET_CONTROLLERS_VIEW. Classic retains the three 5,000-point regions and hut. FrontierRound and server.js implement Expedition, Rover Rush, Cosmic Heist and Last Signal. FRONTIER_INPUT and phone controls feed a server tick. FRONTIER carries the current objectives, positions, inventories, effects, score and results. TEAM_VOICE is opt-in. Replays store poses only.
- Controller buttons A and B choose camera and scoop, C confirms. Keyboard defaults are P, S, C. Q uses a pickup, G pings and H assists. Expedition requires a wreck photo and two scans before banking. Teammates who scan within five seconds earn a 10% bonus on a subsequent deposit. Heist scores deposited value. Rush requires eight gates and a return. Last Signal requires extraction to score. Ties favor earlier attainment then share placement.
- MarsRoverScene, MarsSurface, FrontierArena and SurveyMap handle terrain, hardware, route markers, obstacles, lighting, tracking and viewport rendering. The comparison page works locally after LFS checkout. Run git diff --name-only 955f7be HEAD for the complete file list.

### Local verification

Reviewed dependencies and ran npm ci --no-audit, npm run build and npm test. All 44 tests and 11 defense endings passed. The rover chunk is still about 796 kB minified. No missing objects in the local LFS checkout. The existing SEO worktree built and both SEO tests passed.

With Chrome and playwright-core available through AXIS_PLAYWRIGHT, run node scripts/frontier-browser.mjs qa-final, node scripts/frontier-room.mjs --shared --lab, node scripts/frontier-room.mjs --rush and node scripts/frontier-benchmark.mjs. Room tests run Express with a temporary data directory and synthetic voice. Checked QR enlargement and close, join URL, spectator code, follow and overhead, controller movement, 3 and 4 concurrent shared drivers, team assignments, 2 personal views, Rush finish, replay skip and lobby return. The added 100 and 200 ms outbound delays yielded 251 and 267 ms to first observed movement on the last run. Earlier cold runs reached 628 ms. This includes automation and rendering.

Four local Chrome 360 × 800 runs loaded 7,650,736 resource bytes each after lazy loading, down from 14,081,180. Nearest-rank p75 LCP was 324 ms, layout shift sum 0, longest interaction proxy 96 ms. No network throttling, external requests blocked. Field INP and mobile production percentiles remain unknown.

### Cooperative play and race tuning

[Phone terminal](qa-final/terminal.jpg) · [Four-driver room](qa-final/shared-413.jpg)

For 2v2 Expedition, photograph the wreck, drive to the assigned terminal and ping the symbol shown for your teammate. Enter the symbol they send back. Both correct entries must occur within five seconds while the rovers are at separate terminals. A wrong answer locks the keypad for two seconds. After a 60-second disconnect, sample at the terminal for a solo override. Scan together at the excavation site for a deposit bonus. Pass cargo within 10 metres. Tow a damaged or depleted teammate for up to 12 seconds. Brake or steer the towed vehicle to release.

The server simulates movement and acknowledges input sequences. Personal cameras extrapolate pending inputs up to 220 ms. Navigation accounts for tunnel walls and the closed bridge. Tested all 360 seed angles for site placement, five seeds with actual drive input, and all seven shift themes for expiry. The tunnel option gives a boost inside the south tunnel. New signal grants a scanner effect in Last Signal. Double deposits is exclusive to Expedition.

Run node scripts/frontier-balance.mjs --circuit for 80 automated races with rotated seats and 20 seeds. All produced finishers. Circuit is the default. Sprint remains available for a one-lap game. Wins share ties and median times are for winning runs only.

| Rover | Circuit wins | Median seconds |
|---|---:|---:|
| Pathfinder | 21 | 190.8 |
| Titan | 16 | 195.9 |
| Nova | 19 | 206.3 |
| Atlas | 24 | 185.1 |

### GPU sample

Intel UHD Graphics 0x468B, Chrome ANGLE D3D11, 1366 × 768, DPR 1. Seed 12, scripted approach, scoop and storm, 200 measured frames per configuration. Classic baseline spawn 40 frames, 16.6/19.9 ms and 65 calls, a different workload. About 2 MiB of inspected texture data excluding targets, environment and driver allocations. Over-budget counts are frame intervals above 33.34 ms.

| Preset | Views | Median ms | p95 ms | Over budget | Peak calls | Worst frame |
|---|---:|---:|---:|---:|---:|---:|
| Low | 1 | 16.7 | 17.5 | 0 | 122 | 57 |
| Low | 4 | 16.7 | 20.5 | 0 | 333 | 189 |
| Balanced | 1 | 16.7 | 17.5 | 0 | 148 | 15 |
| Balanced | 4 | 20.0 | 26.0 | 0 | 359 | 79 |
| High | 1 | 16.7 | 19.8 | 0 | 148 | 142 |
| High | 4 | 21.2 | 24.8 | 0 | 359 | 84 |

### Release gaps

The live scene uses procedural materials. It still differs from the reference, particularly at cliff edges, in atmospheric lighting and on distant geometry. Some campaign interiors and quiz states retain legacy elements. The crew challenge uses shared-screen clues. Voice relies on direct connectivity. Classic retains its host simulation. Bot races do not establish human balance. The browser runs used local Express and desktop Chrome with synthetic audio. No physical phone thermal run, physical QR scan, complete per-control accessibility audit, sustained memory profile, production header check or Search Console validation. Vercel alone cannot stand in for the persistent room process during testing.

### Rollback

Close the draft and retain main. For local comparison use a separate checkout at 955f7be with LFS hydrated and an isolated DATA_DIR. Do not overwrite player data.
