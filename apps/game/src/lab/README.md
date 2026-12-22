# Lab tools

A lab proof that starts its own client does it through `scripts/lib/dev-client.mjs`: `pnpm dev` on a port the system
picks, stopped whatever happens, or the server `--base-url` names. Proofs of pages that need no dev server take a base
URL and use `scripts/prove-run.mjs`.

App painting comparison: `/lab/kit/app-art` shows Season and Blitz Results beside their existing reference art. Follow
each page link to see the painting on its real component with local app fixtures.

## Rooms

Open `/lab` in the dev environment: it opens on Kit → HUD sheet. The header's first row holds the rooms and the two
switches; the second row holds the room's pages and, when a page has several, its views. `src/lab/rooms.ts` lists every
room, page and view; the header and the routes are drawn from it, and every page loads only when opened. A lane adds a
page by adding its entry there.

- **Game** (Blitz, Frontier, Eternum) writes `mode` into the address and opens the page again in that game. It is
  offered only on a page that draws more than one game, and a page that draws Frontier opens on Frontier.
- **Device** (Both, Desktop, Phone) writes `device`: on the HUD sheet and on HUD → In game.
- Changing pages unmounts the previous page and its renderer, and a page reopens where it was left. The Eternum Lab link
  exits to the game home page. `capture=1` keeps the page's full viewport and removes the header.

`lab-app.tsx` owns the header, boot state and viewport; pages own their controls and renderer lifecycles. App fixtures
restore their network and identity overrides when you leave them.

| Room   | Page                                    | Views and address                                                                                   | Users                                                   |
| ------ | --------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Kit    | HUD sheet                               | Sheet `/lab/kit` (every HUD element in every state; Game and Device), Tokens `/lab/kit/tokens`      | Owner; `hud:capture`, `hud:check`                       |
| Kit    | App sheet                               | Sheet `/lab/kit/app`, Shell kit `/lab/kit/shell`, Paintings `/lab/kit/app-art`                      | Owner; `prove:app`                                      |
| Kit    | Icons                                   | Catalog `/lab/kit/icons`, Resources `/lab/kit/resource-icons`, Chest tiers `/lab/kit/reward-chests` | Owner; `icons:prove`                                    |
| Kit    | Words                                   | `/lab/kit/words`                                                                                    | Owner                                                   |
| HUD    | In game                                 | `/lab/hud` (`show`, `device`, `mode`): see HUD room below                                           | Owner; `capture:hud-lab`, `prove:windows`, `prove:chat` |
| HUD    | App pages                               | `/lab/app/:screen/*`                                                                                | Owner; `prove:app`, `prove:shell`                       |
| Game   | Spire, Realm upgrade, Painted buildings | `/lab/game?scenario=spire`, `realm`, `painted-buildings`: the game itself on a lab chain            | Owner; `playtest --steps lab-spire`                     |
| Game   | Day end                                 | `/lab/day-end`                                                                                      | Owner; `prove:day-end`                                  |
| Art    | Biomes                                  | `/lab/biomes`: every layer, biome, army, beast, structure and site on the game's renderers          | Art; owner; `scripts/icons/render-models.mjs`           |
| Art    | Motion                                  | `/lab/motion` (`subject`, `clip`, `biome`): every rigged troop and beast, each of its animations    | Art; owner; `prove:motion`                              |
| Studio | Set                                     | `/lab/studio`: see Film studio below                                                                | Reels; `studio:record`                                  |

`/lab/kit/standings` shows the Blitz player list. Open a player, then press Players to return; on desktop the list stays
beside the card. `pnpm --dir apps/game prove:app <base-url> <out-dir> phone` includes this path. The retired long-format
tribe fixture is removed.

`/lab/game?scenario=deep` opens at the size-one Heart. Select Army 1 beside the allied Altar, then open the site's card.
`deep-grown` opens at size three with a different gate assignment. `deep-settling` shows a prepared growth day whose
sites are still rolling, and `deep-crowded` puts armies at the gate. Run
`pnpm --dir apps/game playtest:landing lab-deep lab-deep-grown lab-deep-settling lab-deep-crowded` for desktop and
phone. The site card reads its pay from the site's ring and the native rule rows.

With Important notifications enabled, a rival-held Deep site can send one opportunity alert per site and game day.
Opening it selects the site's map coordinate. `build.sh test-deep-alerts` drives the real notifier worker through a
confirmed rival change, a timed loss boundary, a reinforcement before retry, restart deduplication and foreground
suppression; its same forecast tests retain the attacker through every guard slot.

### HUD room

HUD → In game lists every state and part the lab draws for the game switched to: Frontier's HUD as the game mounts it
(`/lab/kit/unified/frontier`, `frontier-army`), the Frontier HUD lab's states by moment (`/lab/kit/hud/<state>`), then
its parts; Blitz's HUD as mounted (`/lab/kit/unified/<view>`) and its parts (guidance, build order, building on a plot,
construction cards, deploy, panels, area D, windows, chat). The picked one (`show`) is drawn in a desktop frame (1440
× 900) and a phone frame (390 × 844) side by side, or one of them (`device`). Each frame is the state's own address with
`capture=1` at that size, so the phone's layout and CSS are the game's own; "open alone" opens it in the lab.

## Run and verify

From the repository root, start the real client:

```sh
pnpm --dir apps/game dev --host 127.0.0.1 --port 4179
```

The day end has its proof: the game's rollover turns the day on the lab's clock (the ordinary turn, both clocks at once,
the block clock past the black's longest hold, a later arrival) on a desktop and a phone, a still at each beat, what the
rollover did to the map and in which phase, Space's skip, Continue, a drag on the map on the new day, and no page or
console error (a refused GPU frame is only a console line):

```sh
pnpm --dir apps/game prove:day-end --out <fresh-dir>
```

The HUD's style sheet has its own capture: every `/lab/kit` element (or those named, by the name in its header) as its
own PNG in a new run directory, with the proof record beside them:

```sh
pnpm hud:capture <evidence-dir> https://127.0.0.1:4179 "Button" "Ring badge"
```

`--page <path>` captures another lab page's sheet elements the same way (`/lab/kit` by default). Each capture also
checks that no ring badge is drawn over another badge or a neighbouring ring; the run is incomplete when one is.

The route and cleanup tests cover every tool URL, nested fixture routes, query restoration, capture layout and
restoration of real network/identity behavior:

```sh
pnpm --dir apps/game test src/lab/lab-app.test.tsx src/shell/lab/app-lab.test.tsx
```

### Frontier sound

Run `pnpm --dir apps/game playtest:landing --width 1 lab-actions lab-layers lab-visit` for desktop and phone.

- In `/lab/game?scenario=actions`, select the Knight, Explore and Move. Selection and Explore each start a voice line.
  The Move line and the movement start at the same audio time.
- In `/lab/game?scenario=spire`, choose Hollow for down and Surface for up. Enter the Realm board from Hollow for up.
  The board and Surface share a rank, so going between them is silent in both directions.
- In `/lab/game?scenario=visit`, tap built plots and the central keep on the visited and home boards.

The transcripts record each effect’s id, file and audio start time. The browser mutes its output.

## Facets icons

The Facets catalog at `/lab/kit/icons` uses production artwork and the shared renderer. It includes size, family and
search controls, action buttons, all nine soldier portraits and interactive hex minimap badges. Run
`pnpm icons:prove <evidence-dir> https://127.0.0.1:<port>` to exercise it alongside the HUD and shell fixtures.

## HUD sheet · Map context, 3D

At `/lab/kit`, scroll to **Map context → 3D map overlays → Open 3D comparison**. Five visible tabs compare Today with
Blitz, Frontier and Eternum on four shipped terrain strips: hex states, paths/order anchors, ownership/minimap colours,
strategic markers and sites/fog. Close the comparison to release its renderer. Unopened sections allocate no world. The
query records `chapter=hexes|routes|ownership|strategic|sites`; `rendererMode=webgpu-force-webgl` selects WebGL.

The 3D scope consumes the HUD sheet's `HUD_SHEET` ownership and `HUD_MODES` accents in `src/tokens.ts`. The DOM half
(bubbles, deploy picker, order line and plates) belongs to the same section. No production scene uses `MAP_SHEET` yet.
The [inventory](sheet-map/inventory.md) records colours, widths, alpha and motion, including absent and inert states.

Start the client, drive the section and five tabs and retain both backend captures with one command (free port):

```sh
pnpm --dir apps/game prove:map-context --out <fresh-evidence-directory>
```

The runner stops its own server and browser, and never removes evidence. For a server already owned by you, pass
`--base-url https://127.0.0.1:4199`. It drives visible controls, checks specimen counts and native terrain, and records
screenshots and a JSON transcript. It uses the existing isolated browser driver when the shared browser is occupied.
`inventory.mjs <fresh-json-path>` records the 20 source files' hex-literal colour counts and hashes.

## Film studio

`/lab/studio` is a set for shooting the reels on the game's own renderer, with a lens (depth of field, the one offscreen
pass left): the biomes lab's hexless land, light and weather (`src/three/debug/lab-world.ts`), a realm and its guard, a
Hyperstructure foundation and two armies facing each other, under a sky and haze only the studio draws
(`src/three/debug/lab-sky.ts`). Every moment plays through the production code: the tower through
`HyperstructureModel.setConstructionAt`, each fight from its battle's troop counts through the world map's combat bridge
(`WorldmapCombatPresentation.replayIndexed`, which plays it on the fight player, falls included; two of the line's
defenders are beasts fighting as the map's do), the tiers through one realm kit's four levels (`realmModelIndex`), one
level on screen at a time, the lightning through the weather runtime. Armies are drawn as the world map draws them
(`studio/armies.ts`). A take stands only its own subjects on the set; Reset stands them all but the lone explorer and
the season's end, whose takes alone lay the Mist.

- **Takes:** one of `takes()`. Each resets the set and plays its camera path with its cues on time. `?take=<name>` plays
  one when the set is up; `[data-take]` reads `idle` again when it ends.
- **Frame:** 16:9 or 9:16 (`frame=portrait`). Each take has a framing per ratio (`takePath`), not a crop.
- **Camera:** drag orbits, right-drag pans, the wheel zooms; W/A/S/D move, Q/E turn, R/F tilt, Z/X zoom. Lens sets the
  field of view, Lens blur the depth of field, focused on what the camera looks at. Mark key adds the current view to a
  path, Play runs it, Copy the path puts it on the clipboard as JSON.
- **Clean frame:** H, or `clean=1&capture=1`, hides the lab's header and the panel.
- **Light:** time of day, weather, world speed (0.25× to 2×, a slowed world films as slow motion, camera and all).
- **Script:** `window.__studio`: `take(name)`, `path({keys, cues})`, `record({take, frame, fps, sink})`,
  `trigger(name, args)` (one of `triggers()`), `pose(partial)` (`target`, `distance`, `tilt`, `turn`, `fov`, `bokeh`),
  `places()`, `troops(...)`, `time({scale})`, `light(name)`, `weather(name)`, `clean(on)`, `reset()`, `status()`.
- **Record:**
  `pnpm --dir apps/game studio:record --take <name|all> --frame <landscape|portrait|all> --fps 30 --out <fresh-dir>`
  starts the dev client, opens the set held (`hold=1`: the world's clock stands still until the take starts), steps the
  take frame by frame on a fixed clock and a seeded random, and encodes each to `<take>-<frame>.mp4` (H.264, CRF 14)
  with `transcript.json`. Rerun it for the same clip; recordings are evidence, never committed.

`/lab/game?scenario=battle-target` sends Archers through two attacks on a melee beast; `deep-battle-target` faces
Knights in a guard slot. Select the army, open the site card and Attack twice. The landing playtest's
`lab-battle-target` and `lab-deep-battle-target` drive those paths on desktop and phone, compare the exact preview and
resulting facts with the native-tested `frontier-marks.txt` receipts, and retain screenshots. Site cards show the
guard's Melee/Ranged mark from its troop fact. These are lab proofs.

Frontier town: open the Realm, tap a free plot and choose Range or Conscription Camp from City, or Rations Depot from
Kingdom. The Range produces Archers for Deploy. Tap the Camp or Depot to buy its next tier: Camp increases all troop
buildings’ output; Depot reduces deployment and reinforcement wheat. Each is unique and construction buys its first
tier. Logistics remains on the Supply Yard. The painted-buildings lab includes every town building.

The landing playtest's `lab-town` opens `/lab/game?scenario=town` on desktop and phone, selects Archers in Deploy, then
deploys 400. It checks the new army, the 200 Archers left, and the 280 wheat left after the first Depot tier. This is a
lab proof; the native command suite proves Range production and both town research ladders.

`/lab/game?scenario=oath-battle-target` repeats the map attack with Power and Giants. A Deep garrison holds no Oaths.
The landing playtest's `lab-oath-battle-target` checks the preview and the result against `oath-damage.txt` on desktop
and phone, retaining screenshots. The ordinary Oath pick and held slots show the three effects from generated contract
constants. These are lab proofs.
