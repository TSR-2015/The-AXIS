# Project: THE AXIS Landing Page Alignment & Curvature

## Architecture
- **Three.js Scene Engine**: `src/core/Engine.js`, `src/scene/LandingEarthScene.js`, `src/camera/CameraManager.js`
- **State Management**: `src/managers/GameStateManager.js` managing transition into `LANDING` mode
- **UI & Viewport Layout**: `index.html`, `src/ui/landing.css`, `src/ui/axis-theme.css`, `src/ui/CosmicBackground.js`
- **Build Pipeline**: Vite + Rollup bundler (`npm run build`)

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Reference Planetary Dome Curvature & Scale | Calibrate LandingEarthScene group scale (1.04), position (0, -44.5, 0), Earth radius 32, FOV 45, bottom limb cuts (~15% and ~85%) | M1 | prompt_draft.md |
| 2 | CTA Button Apex Gap (~30px–40px) | Adjust hero stage padding and typography margins so button bottom sits 30px–40px above atmosphere apex | M1 | prompt_draft.md |
| 3 | 3D Starfield Native Geometry Occlusion | Ensure PointsMaterial depthTest: true and Earth mesh depthWrite: true natively occlude background stars behind planetary geometry | M1 | prompt_draft.md |
| 4 | Atmospheric Rayleigh Cyan Rim Glow | Verify back-face additive cyan rim shader wraps upper silhouette without clipping | M1 | prompt_draft.md |
| 5 | Zero-Gap Full Viewport Framing (100vw / 100vh) | Zero outer chassis borders, zero margins, no scrollbars, clean floating top nav, centered typography | M1 | prompt_draft.md |
| 6 | Visual & Build Verification | Live visual DevTools inspection matching media_1791471613104.png and npm run build zero errors | M2 | prompt_draft.md |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| 1 | M1: Curvature, Framing & Layout Alignment | Implement and verify exact Three.js parameters (scale 1.04, position 0, -44.5, 0), CTA button gap (~30px–40px), starfield occlusion, and zero-gap chassis layout | none | DONE |
| 2 | M2: Visual Verification & Build Integrity | Conduct live Chrome DevTools visual verification against media_1791471613104.png, test suite / build checks (npm run build = 0 errors), adversarial review, and forensic integrity audit | M1 | DONE |

## Code Layout
- `src/scene/LandingEarthScene.js` — Three.js landing Earth geometry, shaders, starfield mesh, group scale & position
- `src/managers/GameStateManager.js` — Camera position (0, 0, 50), lookAt (0, -6, 0), landing scene mounting
- `src/ui/landing.css` — Hero stage padding, typography margins, button spacing, zero-gap chassis styles
- `index.html` — Landing DOM structure, floating top navigation, hero actions
- `package.json` — Vite build toolchain

## Interface Contracts
### GameStateManager ↔ LandingEarthScene
- `LandingEarthInstance.init(scene)`: mounts group `landing_earth_group` with scale 1.04, position (0, -44.5, 0)
- `LandingEarthInstance.show() / hide()`: controls visibility of landing Earth group
- `LandingEarthInstance.update()`: rotates crust and cloud layer continuously
