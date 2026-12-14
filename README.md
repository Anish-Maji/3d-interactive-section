# Baaz Ecosystem — Interactive 3D Stage

Interactive Three.js hero stage showcasing Baaz Mobility's **Gen 2.0** and **Gen 1.0** ecosystems with physical studio lighting, VSM soft shadows, cached GTAO, AgX filmic color grading, Center-Stage inspection, Hawkeye digital construct mode, and real-time voxel generation morphing.

## Quick Start

```bash
npm install
npm run dev      # Start local Vite dev server
npm test         # Run node unit tests (scripts/rendering.test.js)
npm run build    # Production bundle in dist/
npm run preview  # Preview production bundle locally
```

### Runtime Controls & Query Flags

| Shortcut / Flag | Behavior |
|---|---|
| Hover (2s) / Tap | Focus product spotlight; Center Stage on Scooter, Swap Station, Battery |
| Click / Tap hero | Open navigation confirmation (`handleProductSelect`) |
| `G` key / Toggle pill | Switch between **Gen 2.0** and **Gen 1.0** ecosystems |
| `D` key or `?debug` | Lazy-load the calibration & layout Debug Menu |
| `?benchmark` (dev only) | Open the in-browser frame / GPU timer benchmark panel |

## Embedding API

[`createBaazEcosystemStage`](src/main.js) mounts into any container element and returns a disposable handle:

```js
import { createBaazEcosystemStage } from './src/main.js';

const stage = await createBaazEcosystemStage(document.getElementById('baaz-stage'), {
  demoMode: false, // false navigates window.location.href unless onNavigate is provided
  routes: {
    scooter: '/products/scooter',
    swapStation: '/products/swap-station',
    battery: '/products/battery',
    phone: '/products/hawkeye',
  },
  onNavigate(product, targetUrl) {
    // Optional SPA router hook
  },
});

// Cleanly tears down WebGL resources, listeners, observers, and DOM nodes on unmount:
stage.destroy();
```

## Architecture & Performance Design

- **Hardware Quality Tiers (`src/config/quality.js`)**: Resolves `high`, `medium`, or `low` presets from touch capability, device memory/cores, WebGL renderer string, and max texture size—scaling DPR pixel budgets, VSM shadow resolution/blur samples, GTAO scale/sample count, bloom resolution, planar mirror resolution, and morph particle budgets without degrading visual fidelity.
- **Single-Loop rAF & Adaptive DPR (`src/main.js`)**: Enforces at most one queued `requestAnimationFrame` callback (`inFrame` + `rafId` guard), idles cleanly when settled, off-screen (`IntersectionObserver`), hidden (`visibilitychange`), or on WebGL context loss, and steps `motionDpr` smoothly within tier bounds on sustained heavy frames across both desktop and mobile.
- **Early-Z Preserving Morph & Slide Swapping (`src/scene/GenerationMorphEffect.js`, `src/scene/loadModels.js`)**: Keeps resting PBR materials `discard`-free for hardware Early-Z/HSR, swaps to shared `|genmorph` shader clones strictly during the 0.8s morph sweep, precompiles both off-screen via `renderer.compileAsync`, updates VSM shadows discretely at start/midpoint/completion, and compacts active `InstancedMesh` voxel/spark counts per frame.
- **Cached Passes & Dirty Gating**:
  - `CachedGTAOPass` (`src/scene/CachedGTAOPass.js`) reuses stationary AO, ignores sub-epsilon camera jitter, throttles parallax-only updates, and snaps immediately when camera motion settles.
  - Floor `Reflector` (`src/scene/createStage.js`) pauses during mobile morph sweeps and refreshes only when camera probes exceed texel tolerance, settled after throttle, or transforms change.
  - Static Hawkeye meshes are merged by material (`src/scene/createPhoneStand.js`), Swap Station / Gen 1.0 static meshes batch via `WEBGL_multi_draw`, `InteractionManager` (`src/interaction/InteractionManager.js`) caches raycasts against camera view/pointer changes, and `TagOverlay` (`src/ui/TagOverlay.js`) mutates DOM text nodes in place without forced reflows.

## Production 3D Assets (`public/models/`)

All shipped GLBs use Draco Edgebreaker geometry compression with embedded KTX2 (Gen 2.0) or WebP (Gen 1.0) textures:

| Asset | Size | Triangles | Notes |
|---|---:|---:|---|
| `scooter.glb` | 2,044 KB | 209,812 | Rigged with 2 `ParkToUpright` animation tracks |
| `swap-station.glb` | 1,790 KB | 182,651 | Uses `EXT_mesh_gpu_instancing` |
| `battery.glb` | 660 KB | 74,369 | Pairs with `textures/Battery_normal.webp` |
| `scooter-v1.glb` | 568 KB | 95,643 | Gen 1.0 scooter |
| `swap-station-v1.glb` | 250 KB | 69,203 | Gen 1.0 swap station |
| `battery-v1.glb` | 111 KB | 16,392 | Gen 1.0 battery (instanced as trio) |

## Project Layout

```text
public/
  decoders/          # Draco & Basis/KTX2 WASM decoders
  env/               # 512x256 studio HDRI + RectAreaLight LTC LUTs
  fonts/             # VT323 + Basement Grotesque fonts
  models/            # Draco-compressed Gen 2.0 & Gen 1.0 GLBs + Battery_normal.webp
scripts/
  rendering.test.js  # Node unit tests for batching, GTAO cache, LTC LUTs, quality tiers
src/
  config/            # Product specs, layout profiles, tag contours, quality tiers
  dev/               # Dev-only GPU timer benchmark helper
  interaction/       # Cached raycast hover/drag manager & mobile tilt sensor
  scene/             # Stage, lights, post-processing, outlines, morph & digital shaders
  styles/            # Responsive desktop + mobile portrait styles
  ui/                # Tag callouts, cursor progress ring, lazy-loaded DebugMenu
```
