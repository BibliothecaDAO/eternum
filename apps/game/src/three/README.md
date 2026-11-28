# Three.js client

This folder contains Eternum's browser renderer: the world map, settlement view, HUD, managers, effects, and renderer
instrumentation.

## Quick start

- Install dependencies at the repository root with `pnpm install`.
- Run the client with `pnpm --dir apps/game dev`.
- Exercise the maintained WebGL2 fallback with `pnpm --dir apps/game dev:webgpu:force-webgl`.

`GameRenderer` is created by the app shell and mounts into `#main-canvas`.

## Renderer contract

The game has one rendering stack: Three's `WebGPURenderer`. It selects native WebGPU when available and its maintained
WebGL2 backend otherwise. `webgpu-force-webgl` forces that fallback for testing; it is not a second scene or effects
implementation.

Player rendering has two modes, defined in `render-profile.ts`:

- **Quality** is the default full-rate mode.
- **Battery** changes only when work happens: it paces idle frames, samples distant animation less often, lowers the
  shadow-refresh floor, and narrows background prefetch.

Both modes use the same pixel ratio, model counts, materials, effects, shadows, and other visual values. A still frame
must be identical between them.

## Key entry points

- `game-renderer.ts`: renderer bootstrap, controls, frame loop, and top-level runtime ownership.
- `renderer-backend-runtime.ts`: initializes the WebGPU/WebGL2-fallback backend and handles device-loss recovery.
- `renderer-backend.ts`: the required backend contract shared by the game and renderer labs.
- `renderer-effects-runtime.ts`: applies the shared visual profile and reports environment support.
- `scene-manager.ts`: switches scenes and owns transition ordering and input-surface handoff.
- `scenes/hexagon-scene.ts`: shared camera, lighting, fog, shadow refresh, input, and visibility behavior.
- `scenes/worldmap.tsx`: chunked world traversal rendered from the session spatial projection.
- `scenes/hexception.tsx`: settlement view and lazy building preview.
- `scenes/hud-scene.ts`: renderer-owned HUD overlay.

## Frame flow

The top-level frame reads like this:

1. Apply Quality/Battery pacing at the single animation-loop boundary.
2. Update controls and the active scene.
3. Drain the shared frame-budget queue for terrain and entity presentation work.
4. Render the active scene through the shared backend.
5. Render HUD and label overlays.

Input immediately leaves Battery idle pacing. Camera movement selects already-synchronized projection data and may
prepare retained render pages; it does not fetch current game truth.

## World state and chunking

Current game facts live in the native fact store. `WorldSpatialProjection` derives render-ready spatial indexes from the
native fact store and is owned by the game-sync runtime. The world map reads that projection for visible tiles,
structures, armies, and chests. Scene managers own presentation resources only; they are not alternative state stores.

Chunk geometry and retention policy live in the `worldmap-chunk-*` and `warp-travel-*` modules. A camera crossing:

1. resolves the next retained render area;
2. prepares projected terrain pages through the frame-budget queue;
3. presents the new terrain atomically;
4. updates entity managers from projection bounds;
5. schedules bounded directional prefetch.

Quality and Battery use the same visible area. Battery only narrows work prepared ahead of the camera.

## Resource ownership

The cosmetic catalog and FX caches own their source geometry and textures. Consumers own the materials they clone or
tint and their own instance buffers. `ProceduralTerrain` owns page geometry, TSL materials, frontier surfaces, and
global prop instance pools; `terrain/terrain-prop-asset-cache.ts` loads the 5 shipped leaf-card flora GLBs
(`public/models/terrain-flora/{birch,broadleaf,conifer,rainforest-canopy,shrub}.glb`) and builds the remaining 17
terrain flora and layer prop archetypes procedurally at runtime via `terrain/flora-kit.ts`. Renderer teardown clears
scene-owned terrain first, then cosmetic, environment, and material caches.

Important shared owners include:

- `terrain/procedural-terrain.ts` for page presentation, surface sampling, and resource disposal;
- `terrain/terrain-prop-asset-cache.ts` for the cached hybrid flora catalog (5 leaf-card GLBs + 17 runtime procedural
  archetypes in `terrain/flora-kit.ts`);
- `cosmetics/asset-cache.ts` for cosmetic GLTFs and textures;
- `managers/fx-manager.ts` for ref-counted built-in FX textures;
- `utils/material-pool.ts` and the instanced attribute/matrix pools.

Do not dispose cosmetic- or FX-cache-owned geometry or textures from a scene manager.

## Performance and diagnostics

- `terrain/terrain-page-worker.ts` prepares deterministic transferable buffers away from the render thread;
- `frame-budget-work-queue.ts` schedules atomic presentation and surrounding scene work.
- `shadow-refresh-policy.ts` refreshes shadows only for sun, content, or camera-cell changes.
- `perf/renderer-gpu-telemetry.ts`, `stats-recorder.ts`, and world-map diagnostics provide DEV-only measurement.
- `compact-entity-label-renderer.ts` and `PathRenderer` share or retain GPU resources to avoid per-entity draw/material
  churn.

Keep DEV instrumentation out of production paths and preserve the forced-WebGL smoke whenever renderer ownership or
effects code changes.

The normal player entry does not load the graphics GUI. Use `?dev=1` to load debug controls; `GameRenderer` owns their
single root and disposes it on teardown. Use `?dev=0` to disable the persisted debug preference.

## Chunk lab

`/lab/chunks` exercises the shared renderer without authentication. Select Baseline, Dense, or Stress and use Reset
Camera to return to the fixture's initial view. The route supports the same `rendererMode` query as the game.

With the client running, verify both backends with the maintained smoke command:

```sh
pnpm --dir apps/game exec node scripts/run-renderer-debug-smoke.mjs --base-url https://127.0.0.1:4179 --scenarios baseline,dense,stress --output /tmp/chunk-native.json
pnpm --dir apps/game exec node scripts/run-renderer-debug-smoke.mjs --base-url 'https://127.0.0.1:4179/?rendererMode=webgpu-force-webgl' --scenarios baseline,dense,stress --output /tmp/chunk-fallback.json
```

The check reads rendered pixels through a canvas copy, verifies fixture metrics, and checks backend health and browser
errors. `readRendererDebugSnapshot` and `evaluateRendererDebugSmokeResult` also support browser-tool runs of this gate.

All development tools share the [lab entry and feature map](../lab/README.md).
