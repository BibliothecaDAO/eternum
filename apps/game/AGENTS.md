# Agent Instructions for Game Client

## Patch notes

Players read what changed in the inbox's News, its patch notes, one file per release under `content/patch-notes/`,
written by the patch notes' editor at each release (that folder's `AGENTS.md`). A change does not add an entry of its
own: say what a player meets in its pull request, and the editor takes it from there.

## Design rules

What a player sees follows these five rules. Each says where the code holds it today and, plainly, where it does not
yet. A change that moves a surface away from a rule is refused in review like a bug; a change that closes a gap deletes
it from here.

1. **A side keeps its colour on every surface.** To a playing viewer their own things are green, an ally's blue and
   everyone else's red, nobody's included. Blitz and Frontier treat every other player as an enemy, tribe or not
   (`src/ui/features/world/components/bottom-right-panel/minimap-markers.test.ts`). A watching viewer has no side: each
   player takes their seat's colour and nobody's things are grey (`watchedSide`, `src/utils/entity-ownership.ts:121`;
   `seatSide`, `src/tokens.ts:772`). The side comes from `sideOf` (`src/utils/entity-ownership.ts:57`), its colour from
   `SIDE_COLOURS` and `SIDE_HEX` (`src/tokens.ts:763`). Today the map's labels and plates and their stamina bars
   (`plateTint`, `src/three/map-plates/map-plate-model.ts`), the minimap's borders and ownership marks
   (`src/ui/design-system/hex-marker.tsx:9`; the paintings inside keep their own colours) and army paths
   (`src/three/managers/army-path-colour.ts:9`) read it. The playtest's `--steps blitz-plates` and `frontier-plates`
   check the labels only. Not yet: the guard stamina bar off the map is coloured by the stamina left
   (`src/ui/features/military/components/guard-stamina-bar.tsx:11`), the battle screen's survival bars by the troops
   left, for both sides (`src/ui/features/military/battle/battle-lab/outcome-strip.tsx:20`), and portraits carry no side
   (`HudPortrait`, `src/ui/design-system/kit/hud-elements.tsx:2322`).
2. **Buildings and resting Frontier beasts face the camera; armies face their walk and beasts turn toward attackers only
   during battle.** The map's camera never turns (`enableRotate: false`, `src/three/constants/rendering.ts:15`), so
   buildings and resting Frontier beasts show their front to the camera, from the south, and are authored with their
   front on +Z. Armies face their walking direction (`src/three/utils/unit-facing.ts:12`) and keep their last walking
   yaw when they stop (`src/three/managers/army-manager.ts:1203`). In battle, armies and Frontier beasts turn to face
   each other (`src/three/characters/clip-troops/clip-troop-army-layer.ts:116`,
   `src/three/structures/rigged-beasts.ts:297`, `src/three/managers/structure-manager.ts:2164`); when the fight ends,
   both rigged and static Frontier beasts return to camera-facing yaw `0`. Today a structure's models are handed
   together to `resolveStructureRotationY` (`src/three/managers/structure-manager.ts:1559`), which gives zero yaw to any
   set holding a settlement (realm, village, camp, cleared site), a Frontier beast, a rift or a skin of one of them, and
   keeps the turn it was given otherwise (`src/three/structures/structure-orientation.ts:14`). A Frontier beast alone or
   with a ruin therefore faces the camera at rest (`src/three/structures/structure-orientation.ts:14`), and a rift is
   never turned, so its rocks and sparks stay on the breach its tile carves. Not yet: a bank is turned 120° before the
   resolver is asked (`src/three/managers/structure-manager.ts:1545`), and every other set keeps the one-of-six turn
   drawn from its tile (`:1550`): hyperstructures, fragment mines and ruin landmarks standing alone. A zero yaw faces
   the camera only when the asset's front is on +Z: check it on a capture of the model.
3. **The player owns the camera and the input.** The camera moves only for a reason `CameraNavigation` names
   (`src/three/scenes/worldmap-camera-target.ts:20`): the map's first view, an address or a link, the minimap, a
   shortcut key, a HUD control that shows an army or its Spire, a spire's view switch, and the on-screen keyboard
   opening for an order: Deploy's amount typed on a phone frames the order's tile in the map left above the sheet, and a
   phone's Spire card brings back the Spire and its army when it covers them. Any other tap or selection on the map and
   every order (explore, move, attack, build, deploy, claim) leave the camera where the player put it;
   `src/three/scenes/worldmap-camera-stays.test.tsx` holds it for Frontier's and Blitz's orders and allows the
   keyboard's framing and the covered Spire's alone. One panel stands at a time: among Frontier's HUD surfaces, the
   map's selection card and the deploy order, opening one puts the others away (`useOnePanel`,
   `src/ui/features/frontier/hud/one-panel.ts:37`). A computer's chat is no panel: it stands under whichever is open
   until its own bar folds it, and on a phone it is a page like the others. The playtest's `hud-layout` step fails a HUD
   part drawn over another. A notice over the map stands long enough to read, then goes by itself. An army's loss has
   none: the map shows it fall and its count reach 0, and its place in the row turns to Deploy. Pages outside a match,
   such as Results, are left by their own buttons (`placeUnderHead`, `src/launcher/place-frame.ts`). Not yet: Frontier's
   day turn. A summary that is shown covers the map and takes every press until Continue, which Back presses too
   (`src/ui/features/frontier/rollover/day-end-screen.ts:46`, `src/hooks/store/use-day-end-store.ts:115`), and the day's
   turn then brings the camera onto the realm's new site, with or without a summary
   (`src/ui/features/world/components/expeditions/expedition-rollover.tsx:75`). The playtest's `lab-day-*` and
   `lab-season-opens` steps below require both, so a change to it changes the summary's input, its dismissal, the
   camera's move and those steps together.
4. **The bar is a shipped commercial strategy game.** Art, models, icons, screens, video and onboarding are judged side
   by side with what ships today and with the games this one stands beside (Age of Empires, Heroes of Might and Magic,
   Civilization), at the sizes a player meets them: icons at HUD size, screens on a desktop and a phone. A change that
   loses to what ships does not land. New art follows the lore, and a screen speaks through pictures (icons, paintings,
   background art), never words alone. This is a review standard, not a check; the lab's painting comparison draws a
   painting on its real component beside the art it replaces (`src/lab/README.md:18`). Icon delivery follows
   `scripts/icons/AGENTS.md`.
5. **Validate in the lab, then wire into the game.** A new screen, model, icon or flow is built and judged in the lab
   (`/lab`, `src/lab/README.md`) before the game uses it. A lab page mounts the production components on real assets,
   with real or recorded game data or representative native-fact fixtures, never a lab-only copy. A choice between
   options is made on a lab page that shows each option as stills, desktop and phone, beside what ships; only the option
   picked is wired into the game. Stills compare options; motion and interaction are proven by their temporal captures
   (`docs/architecture/animation-evaluation.md:103`, from the repository root) and by the playtest.

## CRITICAL Git Rules for Parallel Agents CRITICAL

Multiple agents may work on different files in the same worktree simultaneously. You MUST follow these rules:

### Committing

ONLY commit files YOU changed in THIS session ALWAYS include fixes #<number> or closes #<number> in the commit message
when there is a related issue or PR NEVER use git add -A or git add . - these sweep up changes from other agents ALWAYS
use git add <specific-file-paths> listing only files you modified Before committing, run git status and verify you are
only staging YOUR files Track which files you created/modified/deleted during the session

### Forbidden Git Operations

These commands can destroy other agents' work:

git reset --hard - destroys uncommitted changes git checkout . - destroys uncommitted changes git clean -fd - deletes
untracked files git stash - stashes ALL changes including other agents' work git add -A / git add . - stages other
agents' uncommitted work git commit --no-verify - bypasses required checks and is never allowed

### Safe Workflow

```bash
# 1. Check status first
git status

# 2. Add ONLY your specific files
git add packages/ai/src/providers/transform-messages.ts
git add packages/ai/CHANGELOG.md

# 3. Commit
git commit -m "fix(ai): description"

# 4. Push (pull --rebase if needed, but NEVER reset/checkout)
git pull --rebase && git push
```

### If Rebase Conflicts Occur

Resolve conflicts in YOUR files only If conflict is in a file you didn't modify, abort and ask the user NEVER force push

## Playtest: the one command that proves client work

`pnpm --dir apps/game playtest` builds the client as players get it (`vite build` into its own
`.context/playtest-builds/<run>` directory), serves it with `vite preview` on a port the system picks (so runs at once
never share one), plays the newest live game of its steps' mode (Frontier by default) in a browser on the machine's GPU
(Vulkan; headless Chrome would otherwise render on SwiftShader), and releases everything it started. Run it from a
stopped client and reuse it; extend its steps rather than writing another runner: the step lists are `STEP_SETS` in
`scripts/client-playtest/steps.mjs`, their steps in `scripts/client-playtest/steps/`, a family's own beside the ones
families share (`shared.mjs`). The build needs no RPC key.

- **What it owns.** One owner holds the build, the preview, each browser with its DevTools connection and temporary
  profile, and releases them last-acquired first, each awaited, on every exit. The client counts as served only once its
  own preview announced its address, still runs, and that address answers. No runner or flow kind serves on a fixed
  port: `scripts/client-playtest/client-server.test.mjs` fails on one. A preview that dies cancels the run.
- **Cancelling.** SIGINT or SIGTERM stops a client build in progress at once, otherwise cancels at the next checkpoint,
  and unwinds through the same path as a normal end: the current step is kept with what it attempted and the error, the
  run's transcript and `summary.json` are written, and everything is released.
- **The page's size.** 1920 by 1080 unless `--viewport <width>x<height>` asks for another (`390x844` plays a phone, with
  a phone's touch: under 1024 wide `(pointer: coarse)` matches, as `capture:hud-lab` and every `runProof` proof shoot
  their phone sizes). On the map, the `hud-layout` step reads every part the HUD draws and judges it as the lab's layout
  check does (`scripts/client-playtest/hud-layout.mjs`): each part whole on the page, none over another, none with
  content past its edge, every control reachable where it is in view (a row scrolled out of its panel is not seen, so
  not tested), at most seven parts in each region, and on a desktop the minimap.
- **As a spectator** (default), from a fresh browser profile (cold cache): enter on the map (a Frontier session opens
  there), the HUD's layout, map idle, pan (WASD), zoom out and in, the season (its board drawn, then closed: from a
  desktop's Season pennant or a phone's Menu), visits to the board's second and third realms in turn (each by Visit, its
  realm, then the map on it, in the same page, that realm selected and the camera on it), then a minute of watching.
  Home beside Spectating leaves the match. Realm stays locked until a watched realm loads. A spectator Realm link stays
  on the map when the season has no realms.
- **As a player** (`--player <email>`), entering through home's **Play** and the games' **Enter**, a link to its own
  game, with the browser's own clicks, and past a new day's summary (Continue): enter on the map (a realm with no
  Barracks yet must open on the Realm first, then the map is pressed), select the army with the most stamina, open and
  close production, the next order's life (below), explore twice (tap a tile beside the army, then tap it again; on a
  desktop, right-click the tile whose hover offers Explore), then the next order dropped by leaving the map. Orders use
  the map's default zoom; the army must be deployed. The next order is a phone's: on a desktop an order goes from the
  map at once, so its steps are blocked there; play them with `--viewport 390x844`.
- **Saved player state.** Pass `--storage-state /private/player-storage.json` with `--player` to restore and renew an
  existing dev identity. If that state is signed out, the run refuses before sending an email code. So does every run
  inside a flow job, flag or not: sign in outside the job first. Without `--player` the file only seeds the page's
  storage, a returning player's settings for one.
- **Saved passkeys.** Pass `--passkeys /private/passkeys.json` with `--player` to put that device's saved passkeys
  (DevTools' virtual authenticator credentials, as the default wallet's dev test keeps them) on the run's page, so the
  player's Realms wallet confirms without a person; the file is written back at the end with its sign counts and is
  never copied into the evidence. A passkey works only on the origin it was made on (`--base-url`).
- **The Realms wallet's Send.** `--steps s1-wallet-send --send <token>:<amount>:<address>` with `--player` and
  `--passkeys` plays a signed-in player's own pages and enters no game: the wallet page (`/profile#wallet`), Send, the
  token, the address and the amount, Review, then Confirm with the passkey. It records the wallet's nonce and every
  balance its page reads, from the page's own RPC, before and after, what the confirm stage showed (the fee line among
  it), the calls the paymaster built and signed, and screens at Confirm and after. With `--send-held` the signed send is
  answered at the network as the identity Worker refusing it (422, proven not sent) and never leaves the browser: the
  step passes only when it carried the passkey's signature, the page shows it not sent, keeps nothing to send again, and
  the nonce and every balance stayed. Without it the send goes, and the step waits for its receipt and records its hash
  and Voyager link. A real send moves funds on mainnet: run it only with the owner's go.
- **A signed-in player's own screens.** With `--player`, `--steps s1-wallet-screens` opens the wallet page and reads the
  holdings from Send beside the top bar's LORDS chip, which only a computer's size draws (a balance held must never read
  0), types the wallet's own address into Send (refused as its own), then Max to another address and Review, reading the
  network fee line, and cancels: nothing is signed. `--steps s1-wallet-balances` connects another wallet once, a test
  wallet the page announces as MetaMask at a public funded address, then opens the Shop ten times, each a fresh page,
  and goes to pay for Fragments from it: the checkout must open on its balances with no picker, and its Switch wallet
  must open the picker. Then ten times from the player's own wallet: each first read must list its tokens and come to a
  payable one (blocked when the wallet holds too little), and nothing is paid. Each open records every request on the
  way and when a balance, every balance and a payable token first showed, in ms from the press, with their median and
  spread. `--steps shop-request` buys an Oath Reroll pack at dev's shop up to the wallet's request and no further: a
  stand-in Starknet wallet with no keys, at dev's own treasury address so its public balance covers the price, records
  the request and refuses it. It must be one LORDS transfer of the quoted price to dev's treasury, and the refusal must
  lead back to the shop with no payment kept; it runs on dev alone, in a `frontier-` game. `--steps phone-wallets` needs
  no player: at the lab's shop it opens the wallet sheet as an iPhone, then as an Android phone, and takes MetaMask and
  Rabby to Open in app: each must open its own link where a phone can follow it, and no wallet without a phone link may
  be listed. It keeps the links and opens no app; run it with
  `--viewport 390x844 --base-url https://play.dev-realms.party --client-at-origin`, an origin Privy answers.
  `--steps s1-cosmetics-load` opens Cosmetics and reads every skin's standing each 100 ms for 12 s: a standing drawn and
  then changed fails it. `--steps s1-realm-card` enters the game and reads its realm card: it must name its Faction and
  keep its Order's name to the hover, which it opens. `--steps s1-supply-buy` enters the game on whichever view it
  opens, opens the Shop and buys one Oath Reroll with Fragments: the shop must say it was bought and its card's held
  count, in words, rise by one. `--steps enter-each-game` presses every Enter Games offers, one after the other,
  founding nothing: each must open its own game, on its match or on Create your Realm. `--steps s1-aspect-step` enters
  the Games page's game with an account that has no realm in it and reads the Faction step without founding: exactly one
  Faction must be preselected, and it reports how long after the Factions were drawn. `--steps s1-invite-popup` enters
  the game once, reads the account's counted game opens and goes back to Home: before the last no invite popup may open
  there, on the last it must, and its Invite friends must open Referrals. Run it three times, at least ten minutes
  apart, on an account that has not seen it: a run sooner after the last counted open counts none and is blocked.
- **This checkout at a deployed origin.** `--client-at-origin` with `--base-url <origin>` builds this checkout and has
  its files answer for that origin in the run's page only (DevTools interception from a worker thread, service workers
  bypassed): a navigation gets its `index.html`, every file the build holds is served, and `/api`, other origins and
  anything the build lacks go to the deployed origin. What is bound to the origin (a passkey, host-only cookies) works
  as for a player, while the deployed client stays as it is. The transcript's `clientAtOrigin.served` counts the files
  served from the build.
- **Two players.** `--ally <email>` (with `--ally-storage-state <file>`) signs a second account in beside `--player`, in
  its own browser on its own profile, its code file `ally-sign-in-code`; it waits on the home page. A step marked
  `as: "ally"` plays in that page, every other step in the player's. Only a step list with such steps takes `--ally`,
  and it refuses to run without one.
- **A test account's daily quest.** `--steps daily-quest` with `--player`, `--chain-id` and `--game-id` takes the
  player's seat in a live game (founding if they have none), plays the quest its panel names (deploys, explores, hunts a
  guard or builds a Barracks) until it is done, and claims it; a run on a quest already claimed sends nothing. It plays
  at a desktop size and stops at a phone's.
- **Season 1 rehearsal.** `--steps s1-rehearsal` plays Season 1 on the dev chain, `--player` hosting and `--ally` the
  friend, in the Frontier game the dev calendar's phase made (preset 7):
  `pnpm --dir apps/game playtest --steps s1-rehearsal --player <host> --ally <friend> --chain-id <dev chain> --game-id <game> --base-url https://play.dev-realms.party --client-at-origin --iterations 1 --renderer-modes webgpu-force-webgl`.
  The host founds and copies their invite link on Referrals; the friend opens it, founds in that Faction (its card
  tagged Invited, recorded as `tagged`), reads it as their own, sends an army into the mist, attacks a site beside it as
  the host does below and builds a Barracks (the Build sheet's offers and their prices are recorded as `offers`); the
  host builds a Barracks, sends an army into the mist, attacks a site beside one of its armies (revealing up to six
  tiles to find one) and chooses the first card of an Oath pick the fight opens, its cards' texts recorded (one left
  standing by an earlier run is answered first). A surface attack is pressed only on a card that forecasts a win ("You
  will win"); when no site beside its armies forecasts a win (a loss, a guard that survives, or no forecast read), the
  account deploys its troops at home once with Max and searches on. Then the host enters the Deep through its Spire once
  the realm knows Spire lore, attacks an open site's beast, and checks that the site belongs to their Faction with empty
  garrison slots. The native lifecycle suite measures garrison catch-up and verifies the settled payouts. The friend
  then enters the Deep, attacks a rival's guard and takes an empty site, which exist only when another Faction holds a
  site or a site's guards died. An account whose dock is empty (a new day ends every army) first deploys an army of at
  most 500 of its troops at home, keeping the rest for that raise; Max keeps the wheat the army burns revealing its bar,
  so a raised army explores on. With an army out, the host's page must offer no Refill and no shop, and an Oath pick no
  Redraw, while the game's rules as the page holds them (`window.__eternumFragmentSpends()`) enable none of BuySeal,
  BuyStamina and RerollOath: the mask the contract refuses them by ("command disabled"). Without Spire lore the Deep
  steps are blocked with the Spire's own row. `--steps s1-testnet` plays the host alone in a testnet game entered from
  its Play card: founding, an army sent, and the same Fragment spends check. An action passes only when its receipt from
  the chain's node is confirmed, succeeded and not refused by the game (`scripts/client-playtest/chain-receipts.mjs`,
  which also records each play's l2 gas and event count); what the game does not offer yet is blocked with what the page
  said, and a rerun in the same game passes the foundings already made.
- **Signing in.** Each player keeps a profile under `.context/playtest-profiles/<email>`; agent-browser is handed it on
  every command (it relaunches on a temporary profile for a command that omits it). Each run opens the home page first:
  a signed-in player's nameplate shows them and the run goes on at once; a signed-out one presses **Sign in** and signs
  in as a player does: the email, Send code, then the code. The runner reads no mail: it prints
  `{"signInCode": {"email", "writeTo"}}` on stderr and waits up to 10 minutes for the code from the sign-in mail in that
  file, which it deletes once read. An account that asks to claim a name is refused: a run never sets up an account.
- **The next order's life**, each step with the army's first order held in flight at the network (DevTools pauses its
  `starknet_addInvokeTransaction` send while the step acts, then lets it reach the node or, for refused, answers it as
  the node refusing the transaction, a JSON-RPC validation failure, without it reaching the node): a tile tapped beside
  the first runs once the first applies (run), a second tap replaces it (replaced), Cancel and Escape drop it, a refused
  first order drops it (refused), and leaving the map drops it (deselect).
- **An order with no answer.** `--steps order-unanswered` (with `--player`, at `--viewport 390x844`) opens the map,
  takes the readiest army (deploying one from the dock when no tile beside it offers an order), taps a tile and Enter,
  then fails its send at the network as a lost connection: the step passes only when the page says the order got no
  answer within the answer window and 15 s, and records when the client ended the order and when its words showed.
- **Coming back to an idle tab.** `--steps resume-idle` (a spectator) leaves the tab on the map hidden 15 min (its
  window minimized), then asleep 15 min (minimized, offline and frozen); each return must hear Herald's heads again
  within its 60 s watch, the last within 5 s of its end. `--steps resume-idle-player` (with `--player`) does the same
  and explores after each return; `resume`, `resume-long` and `other-device` are the same returns at other lengths.
- **The game.** Each step list names its game's mode (Frontier, or Blitz for `--steps blitz-orders`): the newest live
  game of that mode, or `--chain-id`/`--game-id` (refused if it is not a listed game of that mode). Before the first
  step the run asserts the route is in that game, and refuses to send any order elsewhere.

Every step checks what a player would then see and is judged completed, blocked (the game refused, for a reason a player
meets too: a short cost, no army) or failed:

- scenes: the route's scene, the scene the renderer last drew and the lit place agree (a reloaded page must stay on the
  scene, else the control is pressed again);
- pan: the view changed past the animated floor that map-idle records;
- zoom: the camera distance grew from where it was, then shrank;
- sheets: Menu or Production opened, then closed;
- army: the readiest army's button is pressed;
- explore: Explore was offered and pressed, the client's record has a hash, an applied outcome and its rendered marker,
  and the explored tile visibly changed between a screenshot before Enter and one after;
- next order: the order bar showed it queued while the first order was in flight, the army trace shows its steps in the
  expected sequence (queued, then run or dropped for the step's reason), the expected orders were sent with a hash and
  confirmed, and one that ran is the tile last queued; a queued tap that never left fails.

```bash
pnpm --dir apps/game playtest --iterations 3
pnpm --dir apps/game playtest --player <email>
pnpm --dir apps/game playtest --base-url https://127.0.0.1:4174 --iterations 1   # a client you already serve
```

Games (`/play`, home's **Play**) is three gates standing in the sea: Frontier's under its star, Blitz's and Eternum's
closed in fog until they open. A player with a Realm sees it through Frontier's gate: the match loads behind the fog
from the moment Games opens, its address already the Realm's (`/g/<chain>/<game>/hex`), held until **Enter**
(`src/launcher/gate/crossing.ts`), which flies through the gate into the Realm. Enter pressed before the Realm shows
goes to the mist with its bar on a phone, then opens onto the map; a computer stays at the gate and flies through. A
phone that opens a match by its link waits under the first screen and builds no gate. The mist of that first screen
(`src/three/thick-cloud.ts`, colours `MIST_COLORS`) covers the page at loading and into or out of a match, never between
two places of the launcher: `Launcher.goTo` has no way to it while a place stands (`launcher.test.ts` holds it for each
way). The camera flies instead, through the Spire to the gates and back, and waits before a door until what is behind it
is built. With less motion, and between lands no door joins, one picture turns softly into the next. A place whose code
does not come within 15 seconds leaves the land standing, with Try again over it. A player with none sees the meadow
their Realm is founded on. With more than one game open, two arrows on the middle sign pick the game Enter opens.
Everything about how the fog clears is `src/three/launcher/fog-dispel.ts`.

Every landing plays the short list `LANDING_PLAYS` (`scripts/run-landing-playtest.mjs`) through one flow kind,
`build.sh playtest-landing`: `pnpm --dir apps/game playtest:landing` builds and serves the client once, checks that
build's installed-app files (`scripts/verify-pwa-build.mjs`, their byte budget included), then plays each scene once, on
one screen size, in its own fresh browser by the playtest above. Every one plays what a player does (a first win, an
Oath, a fight, a refill, a way down), never how a screen is laid out, and the list holds sixteen at most: a new play
takes the place of another. As many run at once as the memory free at the start holds
(`scripts/client-playtest/free-memory.mjs`: the machine's, or what is left under its jobs' ceiling when that is less),
one at least, and never more than `--width` (default one for every two cores). Each leaves its evidence and `run.log` in
`<run>/<scene>/<viewport>/` (`<scene>-webgpu/` when it plays on WebGPU) and every verdict in `<run>/verdicts.json`. It
fails (exit 1) naming each play that failed. A change to the ponds or the nature places plays `lab-nature-places` by
name, which no landing plays. Scene names play those alone: `pnpm --dir apps/game playtest:landing lab-oath-slots`, on
every screen each is made for (`SCENARIO_VIEWPORTS`).

On Create your Realm, Home leaves before founding. Choose a Faction to open Choose your Order, then choose an Order and
confirm. `pnpm --dir apps/game playtest:landing lab-aspect-settle` exercises the choice.

Play `pnpm --dir apps/game playtest:landing lab-meadow lab-pet-win` for the pet collection. From a Pasture open the
collection, pick a beast and press Back to Pasture. View pets returns the same way. From the Castle or the map notice
the button names that destination instead.

At Low it plays every place on WebGPU (`lab-low-budget`), where a shader the engine refuses fails the play, and the map
and Home on WebGL2 (`lab-low-floor`), what the weakest phones draw with. Both hold the drawing budget.

`lab-translated` plays the actions game on a page translated from the map on: the translator of
`translation-resilience/simulator` runs in its own world beside the page, as a browser's does, and adds ` [fr]` to every
text, so a text that differs from what the game last drew, that mark aside, is stale. The words are longer and the HUD's
controls move: press them by name, never at a fixed point. It opens Research, Season, Today, the Shop and an army,
enters and raises the realm, hovers every Build card and builds; the error screen or one stale text fails the step.
`installTranslationResilience` (`src/main.tsx`, and `apps/web/src/router.tsx`) is what keeps those pages alive.

Options: `--channel web|play|app-store` (default web: the app the client is played in, launched as that app launches the
site, `src/runtime/distribution-channel.ts`: `play` opens the run's page with `?channel=play`, `app-store` appends
`RealmsApp/ios` to the browser's user agent before any page opens and fails the run unless the booted page carries it
with no service worker registered), `--renderer-modes webgpu-auto,webgpu-force-webgl` (default both), `--iterations`
(default 3), `--device-scale 2` (the page drawn at that device pixel ratio, as a retina laptop or a phone, so the
renderer's pixel ratio cap applies, or below one, as a page zoomed out), `--gpu low-power` (the page on the machine's
integrated GPU, a phone's class of GPU: the one device `vulkaninfo --summary` calls integrated, refused when there is
none or more than one; the browser is launched seeing only that GPU through Mesa's Vulkan device selection, and a run
that drew on another fails), `--cdp <DevTools address>` (a browser already running, its GPU and window set where it
started, played in a tab of its own that the run closes, the browser left running; a phone's Chrome is reached by
`scripts/phone-browser.sh <adb serial> -- <command>`, which attaches to the Chrome already open on it, never opening a
tab, and on any exit closes every tab not open when it started and removes its forward; it is known by its page's touch
points and played at the run's viewport at the phone's own pixel ratio, tapped with DevTools touch;
`scripts/remote-browser.sh <ssh host> <port> --gpu <vendor:device> -- <command>` starts one headless on another
machine's GPU, tunnels its DevTools here and the port of a client you serve (the command's `--base-url`) there; both
hand the address to the command in `PLAYTEST_CDP`, which the playtest and `playtest:perf` take as their `--cdp`),
`--steps frame-budget` (the lab's actions game, each player action its own frame window: the map still, panned, zoomed,
the army picked, an explore, a move, each HUD sheet held open, the realm still, a level, a building, back on the map;
`pnpm --dir apps/game playtest:perf --plan frame-budget` plays it with `--steps frame-census` and `lab-day-turn` on each
renderer and prints each step's frame, script and GPU time, draws, triangles, long frames, programs and heap falls as
median [min-max] over runs), `--steps frame-census` (the same game with the dev overlays: on the map and in the realm,
each part of the scene and each part of those, the output pass and the pixel ratio turned off then on, the scene
rendered back to back until the GPU finished both ways, its CPU and whole cost per frame ranked by what each saves;
`playtest:perf --plan frame-census` weighs both renderers over three runs, a change's before and after),
`--network 20,40` (Chrome shapes the page's link to that many Mbit/s and that round trip in ms, so a load is timed as a
player's connection serves it), `--chain-id` and `--game-id`, `--steps ownership-rings` (the map unselected, the
player's realm selected with its owner's holdings ringed, held and panned, then cleared: the rings' frame cost; each
phase checks the selection and ring count the page reports in `window.__eternumMapSelection`, and fails on a build that
does not report them), `--steps blitz-orders` (a seated player in a Blitz game, entered from Games by **Enter**: the
world map, Tab to select the readiest army, then orders by right-click on a tile whose hover tooltip offers Move or
Explore, each held at the network while the selection is read: the army stays selected through an order's confirmation
and is offered orders from its new tile, the tile panel's selected hex on that tile, a second order goes without
selecting it again, a refused one leaves it selected where it stood, and one deselected with Escape while its order is
in flight is not selected again; the army's id, hex and order count come from the same report), `--steps blitz-burst` (a
seated Blitz player's orders as fast as keys allow: each army Tab lands on gets a tile whose tooltip offers Move or
Explore, then every army is taken with Tab and ordered with a right-click back to back through DevTools input, nothing
held; each order is timed from the click the client recorded to its send's answer, Herald's status and its army moving
(a move) or its reveal rendered (an explore, which may leave the army in place), from
`__armyMovementLatencyTraceEntries`; needs two armies that can act), `--steps blitz-spectator` (the spectator's map
steps in a Blitz game: the world map, idle, pan, zoom, a minute of watching; the matched frame-time run for Blitz),
`--steps blitz-plates` (the map's labels in a Blitz game as a spectator sees them, opened with the dev overlays so the
page reports its world: read at the map's zoom, the farthest and the closest, the tiles round the centre hovered one by
one, and at each zoom a click at each label in view, with the label layer shown then hidden, failing on any label not
drawn in its side's colour (the page's own green, blue and red; to a spectator, each player's seat colour, one per seat,
no two alike, nobody's grey), any label that takes a pointer, a click at a token or an open plate that selects another
tile than the same click with the labels hidden, any label whose foot reaches below its thing's model top or whose span
is not over its thing, as the renderer places the thing, any token, plate or order line over or within 4px of another,
or an opened plate that does not cover the token read for its thing before the hover; `--steps blitz-plates-player`
takes the readiest army with Tab first, so each hovered tile shows its order line; `--steps frontier-plates` and
`frontier-plates-player` the same in a Frontier game, entered on its map), `--steps still-map` (a Frontier spectator's
map with nothing pressed, its frames recorded for 6 s at the default view and again at the closest, the camera distance
read and required to be the closest, into `<step>-frames/` with `<step>-changes.png`, each pixel's share of frame pairs
it changed in: what a still view shimmers with, to compare two builds on the same view; `--steps blitz-still-map` the
same in a Blitz game; `--steps lab-still-map` the same on the lab's built Kingdom,
`/lab/game?scenario=painted-buildings`, whose map has herds; `--steps still-map-frozen-sun` and
`--steps blitz-still-map-frozen-sun` first tick the dev tools' Override Time to hold the sun, and open the page with the
dev overlays on, as the plate lists do), `--steps lab-spire` (no live game: the lab's spire game,
`/lab/game?scenario=spire`, the game's own route, scenes, HUD and client on a fixture held in the tab, whose player's
signed commands are recorded in `window.__labChain` and answered as the contract applies them; the spire's army picked
from the dock, beside which the map must offer Enter the Veil (a spire leads one layer down) and say that the army
cannot come back up; one press: the EnterDepth command signed for that army, and the army on its realm's Veil, shown
there; play it at `--viewport 390x844` too), `--steps lab-layers` (`/lab/game?scenario=ethereal-depths`: the depth tab's
menu lists each unlocked Ethereal depth while Surface is the tab beside it; the Hollow and Surface each at the realm's
own map, then the realm from the Hollow and back), `--steps lab-way-down` (the same game: Surface Spire, Veil, Hollow,
its centre, the Deep, and the tabs between), `--steps lab-layer-looks` (the same game with land explored at every depth:
each layer's ground and mist at the play camera and four notches closer, entered through the list of views; the evidence
for a layer's look), `--steps lab-deep-looks` (the shared Deep at the play camera, pulled back to where its ground ends
and its mist goes on, and close), `--steps lab-merge-loses-training`, `--steps lab-merge-keeps-tapped` and
`--steps lab-after-battle` (the same game with two of the realm's armies merged through **Merge troops**, under with and
without a lost Stamina level (the target always survives; a lost Stamina level must be confirmed once more), or with the
owner's army after its fight standing on the camp it cleared: each army's tile, found under its token, hovered with
nothing selected must open that army's plate, and an emptied tile none), `--steps lab-reinforce`
(`/lab/game?scenario=reinforce`, the army beside home: the realm selected from its tile, the army right-clicked for
**Reinforce** (at a phone's width a finger taps the realm and holds the army, through DevTools' touch input), Max and
Reinforce sent; the chain's answer must move at least 404 troops, pay one knight and 2 wheat for each, and leave at
least 192 wheat at home: Max keeps the wheat its 5 reveals burn, and the realm's production only adds to what Max may
move), `--steps lab-visit` (`/lab/game?scenario=visit`, the painted Kingdom's game with a neighbour's Kingdom on the
Season board, built in another order: Visit from the board, Leave, and Visit and Leave again, each arrival failing on
another realm drawn, a building laid out without its model attached, shown and loaded, or a HUD panel past the screen's
edge; each board swept point by point, each hovered then tapped, a visit failing on a building's card that names another
building than its hover or offers more than its close, an open plot's card, or any command signed, and home failing on
such a card or on no open plot opening Build), `--steps lab-reenter` (`/lab/game?scenario=from-home`, the spire's game
opened on the home page: entered by Play then Enter, the view changed seven times and left from the Realm by two Backs,
the Map then Home, then by Settings → Leave game (Menu first on compact screens), and entered again each time: each
leave failing short of Home, on a page loaded again or with the game's label layer still mounted, each return on the
map's labels or plates read on entry missing, and every entry, here and in `lab-cosmetics`, on a first screen that
lifted over a Home whose land is not in the picture, or before Games stood, or before a picture its bar asked for was
there, and on a launcher place the player had to wait for, all but the gate, where the match loads behind Frontier's fog
until Enter, and, after a match, what a phone gave back for it, which is never Home, and Games only when the match held
more than its limit as the mist lifted; the lab's account is known 0.6 s after the page, as on a real server; at a
phone's width the page is a small phone, Chrome on Android with 2 GB that links shaders one at a time, which holds no
more graphics than `phone-graphics-budget.json` allows as its first screen lifts and in the match, Games given back over
the limit for the lifted mist (the file gives a computer's card a little more, because it unpacks the figures' colour
pictures to BC7 at twice a phone's ETC2); play it at `--viewport 390x844` too), `--steps lab-cosmetics`
(`/lab/game?scenario=wonder-skin`, a Wonder realm entered from home: leave the map, equip the base skin from home's
Skins (X closes it on phones), re-enter to see the base model and mark, then press Auto to restore automatic selection
and enter again to see the Wonder model and mark again; on the way the Shop, signed in, must fill the page down to the
bar with its first row's prices in sight, on a phone at 360, 384 and 390 wide, and on a phone page of 360×590 each place
is read on landing and fails on a control that is covered, or on Home, Games, Season or Skins showing under 80 px of its
land; `build.sh playtest-cosmetics` plays both desktop and phone), `--steps lab-round-trips` (from Home into the lab's
match and back, five times: at each return the heap after a garbage collection, the page's nodes and listeners, and the
GPU's memory as three.js counts it, failing when the last return holds over 10 MB more heap or 5 MB more GPU memory than
the first; the nodes also count the buttons the test tool pressed, which it keeps, so they are recorded and not judged),
`--steps lab-low-budget` (Home as a small phone draws it at Low, then Games, Season, Skins and the Shop, each entered
from Home, then the match's map and its Realm: each fails when its middle frame at rest draws more triangles or more
draws than `LOW_BUDGET` allows, `scripts/client-playtest/steps/low-budget.mjs`; every landing plays it),
`--steps lab-hud-devices` (`/lab/game?scenario=map-sites`, the map's share of the page on a device: at rest, the army
picked, its panel, a site's card, the Menu and Chat, a computer's beside the map and once folded, a phone's, which
covers the page, once closed, each read by hit-testing a grid 8 px apart for where the map's canvas is the first thing a
press reaches and which HUD part takes each other point, with the share above a phone's keyboard; run it at each
device's size with `--viewport`), `--steps lab-camp-fight` (`/lab/game?scenario=camp-fight`, the owner's army beside the
camp before its fight: the army picked from the HUD must bring the camera onto it; then, on a phone with the camp first
panned under where its card opens, tap the camp to frame both counts above the forecast. On desktop, right-click the
camp without moving the camera. Press **Attack** to keep that view, the chain's BattleGuard answered, the camp gone, the
army at its forecast; play it at `--viewport 390x844` too), `--steps lab-hover-zoom` (the army after its fight, with
nothing selected and the dev overlays on, at each wheel step from the closest zoom to the farthest: each army's token
must stand over its own model, and the pointer on its model at its feet, middle and top must open its plate;
`--steps lab-hover-zoom-pair` the same with the realm's two armies side by side, the merge game's),
`--steps lab-high-ground` (`/lab/game?scenario=high-ground`, the spire's game on snow, bare rock and tundra, its army at
the edge of the revealed land, with the dev overlays on: the army picked, every tile it is lit on, the ones it may
explore on the fog's floor among them, must lie on its ground, never under it nor 0.06 over it, and the army must stand
on its own ground, never under it nor 0.06 over it), `--steps lab-day-turn`, `--steps lab-day-later`,
`--steps lab-day-turn-slow` and `--steps lab-day-later-short` (the same game on Frontier's day 2 ending,
`/lab/game?scenario=day-turn` in the session or `scenario=day-later` before it opened, over prod's recorded history of
that day, the map opened where the realm stood on day 2: the summary's totals must be the recorded player's own day 2
(slow: history answers only after the moment went on, and the summary opens then; short: a page of stories late in day 2
leaves its start unread, and the card shows dashes and says why), and Continue must bring the camera onto the realm's
day-3 site), `--steps lab-day-later-quiet` and `--steps lab-day-later-played-on` (day 2 not played, or the player
already played on in day 3 on another device: no summary, and the day's end still brings the camera onto the day-3
site), `--steps lab-season-opens` (a player in the season 30 s before its first day, their realm founded but on no site
yet: the map must draw with no error, then day 1's turn must play, with no summary, and leave the camera on the realm's
first site), `--steps lab-day-turn-asleep` (the owner's phone, at `--viewport 390x844`: a minute before day 2 ends the
tab's window is minimized and the page frozen, its WebGL context lost and Herald's stream silent with its socket open,
then brought back past the end; on WebGL the page must boot again and the map draw, its middle band no more than half
black past what it was, the loss's two error lines its outcome; on WebGPU, whose device this machine keeps, the silent
stream must be dropped and resumed; then the summary and Continue as above), `--steps lab-realm-load` (the lab's built
Kingdom, `/lab/game?scenario=painted-buildings`, its realm view as first met: the map held still, the first press of
Realm, the realm held still, back to the map, Realm again, and the realm reopened with `&scene=hex`; each step reports
its downloads by kind with their bytes on the wire, the GPU work its frames asked for (pipelines and shaders compiled,
bytes uploaded), long frames, the frames where the drawn scene changed and the scene marks `scene:<name>:requested` and
`scene:<name>:presentable`; the boot reports the same as `bootWindow`), `--steps blitz-realm-load` (the same on the
newest live Blitz game, the realm's address loaded again), `--steps entry` (the game entered from a fresh profile, then
the same address loaded again from the HTTP cache, each followed by 10 s still on the map read for what keeps running:
frame callbacks, repeating timers and timers of 100 ms or more by the code that scheduled them, elements restyled by
script, running CSS animations, canvases, full-screen layers a player cannot see, the boot shell and the GPU memory
held, and the first seconds of play from one continuous frame record from the drop of the doorway (frames over 33 ms and
the worst frame in the 5 s after it, the time to the first second of frames at or under 20 ms, each counting the frame
that crosses its end; a record whose frames do not reach from the drop through the window is refused as incomplete, and
the record is kept in the transcript beside its judgment, `doorwayFrames`); the reload's entry milestones are kept),
`--steps lab-entry` (the same on the lab's built Kingdom, needing no live game), `--steps map-frames` (the spectator's
map only: entered, idle, pan, zoom), `--model-override <dir>` (the models under `<dir>`, at their path below
`public/models`, served in place of the deployed ones whatever their content hash, a spectator's or a lab game's only;
`node scripts/client-playtest/heavier-models.mjs --triangles 4|16 --textures 2 --out <dir> <model>…` writes such copies
with each triangle split into four and each KTX2 texture at twice its size), `--profile-steps <step,…>` (a `.cpuprofile`
of each named step, and of the boot for `boot`; profiled steps' timings are not comparable with unprofiled ones),
`--out <root>` (default `.context/playtest`), `--trace` (a Chrome trace of each run's boot, from before the game page
opens to the world being interactive), Paths are taken from where the command is run.

`--steps actions` and `--steps lab-actions` (click to result: a player's actions, each timed from its press to the frame
that draws its result, in a live Frontier game with `--player`, or in the lab's game, `/lab/game?scenario=actions`,
whose chain answers each command 300 ms after it is sent: on the map, explore and move, each on a tile beside the army
aimed from where the army stands on screen (its token, as the map places it, lowered to its tile; a phone taps the tile
twice, and picks the army again from its dock, on a phone above the place bar, when a tap selects something else); in
the realm, level up (the keep's Castle sheet, Upgrade) and build (the outermost open plot above the castle, Build), then
the browser's own Back onto the map in the same page, and in the lab, whose game opens by its link, once more to Home;
`--steps lab-actions-merge`, two armies merged from the transfer card (pressed, then confirmed),
`--steps lab-actions-transfer`, 500 troops sent from the same card to the other army, `--steps lab-actions-spire`, Enter
the Veil pressed beside the army on the map; `--steps lab-actions-fight`, the camp beside the army attacked from its
card; `--steps lab-actions-fight-lost`, the same attack costing the army its life (`scenario=fight-lost`): nothing may
open, and no army may stay selected; `--steps lab-actions-deploy`, a new army from the dock's Deploy (Max, then Deploy),
then Research, locked Conscription and Upgrade the Castle to open the castle card on the realm board;
`--steps lab-actions-research`, Well lore researched from Research (`scenario=research`); on `scenario=upkeep` (LORDS
held, the army short of stamina), `--steps lab-actions-demolish`, a first-ring building's Delete then Confirm delete,
`--steps lab-stores` (`scenario=stores`), a City's three troop kinds filling one store, the Kingdom refused, a Donkey
Stable raising both Wheat and Labor limits, the Kingdom paid and the Stable deleted, each store's card read (tap a store
on the Realm card); and `--steps lab-actions-settle`, a season entered by a player not yet settled (`scenario=settle`,
which opens on the home page: the run's first step is home's Play then the games' Enter, timed through the doorway's
SettleSeason to the game on the founded realm, and the boot is waited for after it). Each step declares the game command
it sends (`sends`) and fails in the lab when its press sent another. Each names its exact result: the renderer's mark
once the frame drawing it was rendered (`presented:<result>`, `src/three/presented-results.ts`: the explored tile's
ground, once half its fog has swept away, the army's walk, the deployed army drawn, the merged army leaving the map,
that building on that plot or leaving it, that Shrine or Well leaving its tile; or, for a scene drawn under a cover,
once the paint without the cover: the game uncovered as its doorway leaves), or a page condition: the Castle sheet
naming exactly the next level, each army a fight or transfer changed showing exactly the count the chain answered, the
Well lore node researched, the army's panel reading the stamina refilled to or naming the tier bought, the purse reading
the LORDS left; another target's result is not the action's. Each is cut where the client records its way: handled (the
press to the command), sent (signed and answered by the RPC), confirmed (the chain and Herald, to the pre-confirmed
diff), applied (the diff's facts in the store) and drawn (to the result). A step completes only with every mark reached
and every frame from the press to the result observed. `--capture-results` also records the page's frames and fails a
step unless, in its result's region of the screen, the pixels that show it appear at its mark (not a frame before, not
absent three frames after, counting the page's own frames, so a slow frame is one frame; the screen at a moment is the
last frame sent by then); an explore names its tile's ground as its target instead, which must read explored (its mean
grey past half the way from its fog to its last look) within that window, whatever changed round it; a season's entry
names the screen's lower third, below the doorway's steps, which turns from the doorway's painting to the map; a
demolished building's proof is open (the Build sheet's ghost fills its plot next, and the proof reads the plot's last
look), so a capture run fails it. A result's place past the screen's edge fails the step. The frames around it are kept.
Each run writes `click-to-result.md`, each action's segments and total as median (min–max) over its quiet runs),
`--headed`.

Each invocation writes to a new directory, `<root>/<time>-<role>`, and never into an existing one:

- `summary.json`: the source it was built from (commit, branch, changed files), the client it served, the game, the
  gate, boot metrics from clean boots and completed steps' metrics from runs on a quiet machine (run count, median, min,
  max) with each step's verdict counts, and every record left out of those populations with its reasons. A failed start
  or a cancel writes it too, with the stage and the reason.
- `<role>-<mode>-<run>-transcript.json`: the game entered, the boot's milestones and every request with its span, the
  cache state, each step's numbers (frame intervals, long animation frames with their scripts, input-to-paint latency,
  every press with its time, draw calls, retained heap, each Herald message to the frame after it), what it saw and its
  verdict, the vertices each frame drew, its script time in frame callbacks and its GPU time from first submit to the
  GPU's work done (headless Chrome holds frames to 60 Hz, so these, not the interval, show a frame's cost under 16.7
  ms), the WebGPU memory held at each step's end (textures and buffers, from their creation to their destroy), the
  client's own action timelines, every JSON-RPC POST to a node (by host: the shard's, the L2's) and each CORS preflight
  sent before one, with whether its connection was reused and how it was answered (HTTP status, the node's JSON-RPC
  error), the machine's load average sampled every 5 s, and the raw probe data (the boot's included).
- `<role>-<mode>-<run>-NN-<step>.jpg` after every step (plus `-before.jpg` where a step compares views),
  `<role>-<mode>-<run>-failed.jpg` where a run stopped, `<role>-<mode>-<run>-console.log`, and `client.log` (the build
  and the preview).

The gate fails (exit 1) on no run played, a failed start or a cancel, a run that did not boot cleanly or threw, a step
not played or failed, entry or world-interactive over 30 s, browser errors (only the lines naming the one transaction a
step had refused are kept apart, as `provokedErrors`), or a `webgpu-auto` run that drew with WebGL2; in a browser joined
by `--cdp`, a phone's, that fallback is a warning once it gives its reason. The machine's load does not fail a run: it
only keeps a loaded run's timings out of the summary's medians. A step blocked in a lab game fails too, since its scene
offers every step; blocked in a live game it is a warning, and so is a page reload during a step, with its cost.

Walk away from the Realm on the Surface or toward the centre on the Veil and Hollow. The light cools, growth bends and
the wind rises through three rings. Select an army and check the destination marks in `FEATURE-MAP.md`. On Low the
ground and growth carry the change alone. On higher settings a gust sweeps past the army on entering greater danger. The
release sets the ring width. Only the minimap draws the inner lines. In `src/three/terrain/`, `map-rings.ts` draws the
moving outer edge, `terrain-fog-field.ts` and `terrain-mist-node.ts` shade the Dark, and `terrain-material.ts` lights
the revealed ground. `src/three/structures/beast-layer-material.ts` blends the feet of discovered beasts into the mist.
`/lab/game?scenario=rings-surface`, `rings-veil` and `rings-hollow` stand an army and beasts in the Dark:
`pnpm --dir apps/game playtest:landing lab-rings-surface lab-rings-veil lab-rings-hollow` explores twice there, checks
that the tile left behind closes and that the second order says how much larger the guards are, then zooms out.

The shared Deep is reached through the spire's Deep entry or the map layer menu. Select a field army, then a Deep site:
its card offers Attack against a beast or a rival Faction's garrison, or Take for an empty site; to a player of the
holder's Faction beside it, Guard and Withdraw move troops between the army and a slot. A site's garrison slots are
fought highest first. `--steps lab-deep` opens the real map beside a Bane altar an ally garrisons, visits each site and
frames the ring. The lab snapshot is `/lab/game?scenario=deep`; its current facts also drive the site binding's
component tests.

The race board opens from Season, or by selecting a fixed Faction hyperstructure in the Deep. It reads heights, Glory,
the Boon bars and the winner from native facts. `--steps lab-race` exercises the production board on a scoped snapshot,
recording standings and member screenshots on desktop and phone. After a finish the match leaves for its victory place:
`--steps lab-race-finished` and `--steps lab-race-expired` check them. Their lab snapshots are `/lab/game?scenario=race`
and `race-finished`. Contract payment, bane and finish behavior is checked by the native lifecycle suite; the lab
fixtures prove its presentation.

## Browser Testing with `agent-browser` Skill

Use this runbook when validating spectator/game flow in a real browser session.

### Login-First Workflow

Use this workflow before capturing screenshots or validating account-specific game UI:

1. Start the game client with a supported Node runtime. The local shell may pick Node 21.x, which Vite rejects; prefer
   Node 20.19+ or 22.12+. The committed `.env` points the dev server at the live lab stack; no env setup is needed.

```bash
npx -y node@20.19.0 $(which pnpm) --dir /path/to/repo/apps/game dev --host 127.0.0.1 --port 4174
```

When debugging Three.js, world-map rendering, or graphics state, enable the graphics debug mode by opening the app with
`?dev` once (the browser keeps it; `?dev=0` clears it). No build setting turns it on.

If `npx` reports duplicate workspace names from the monorepo, run the command from `/tmp` and pass the absolute `pnpm`
path as shown above.

2. Open a headed browser on the app shell (the home page) with a persistent profile. If the player is already logged in,
   continue immediately. If no wallet/account is visible, ask the user to log in themselves. Do not ask for credentials.

   A test account on dev signs in with an emailed code once, then never again: every code spends the email quota real
   players' codes share. After the first sign-in, enter a game once, then save the browser's state with Playwright's
   `context.storageState({ path })` to a file outside the repository, and restore it in every new browser with
   `context.setStorageState(path)` before opening the app (save it again at the end of a session, so its 30-day cookie
   renews). The state holds the dev session cookie, host-only on the dev host so it never reaches production, and the
   device key (`realms:device-key`), so the restored browser is the same signed-in device and no code is sent.

```bash
mkdir -p .context/agent-browser-login-profile
pnpm --dir apps/game exec agent-browser --session game-check \
  --profile "$PWD/.context/agent-browser-login-profile" \
  --headed open https://127.0.0.1:4174/ --ignore-https-errors
```

3. Check whether the UI shows the user's wallet/account, for example `RASCHEL0...`, and local storage has a real
   `eternum_account_store.state.accountName`. If both are already present, do not wait for the user; proceed to the live
   game.

4. Enter by **Play** on the home page, then **Enter** on Games. This is a live, playable game where the logged-in
   account is registered. Use spectate or review only if the user explicitly asks for it or no playable registered game
   exists.

5. For requests about UI "in the game" or "current live game", enter the live match first and use in-game controls. Do
   not use shell routes such as `/results` unless the user explicitly asks for the results page.

6. Known in-game controls:
   - In-game players: the name chip in the top bar opens the `Players` window.
   - Production window: selected realm left panel `PRODUCTION` card, then `MODIFY`.
   - Army view: press `Tab` to cycle/select a player army through the world-map shortcut logic.

### Prerequisites

1. Install workspace deps from repo root:

```bash
pnpm install --frozen-lockfile
```

2. Ensure workspace packages consumed by `apps/game` are built:

```bash
pnpm run build:packages
```

3. Start game client on a fixed port:

```bash
# If local node is already >=20.19
pnpm --dir apps/game dev --host 127.0.0.1 --port 4173

# If local node is older (common in CI/agents), force a compatible runtime:
npx -y node@20.19.0 $(which pnpm) --dir apps/game dev --host 127.0.0.1 --port 4173
```

### Spectator Smoke Test (Autonomous)

Run these commands in a separate shell while dev server is running:

```bash
# Open local client
pnpm --dir apps/game exec agent-browser --session spectator-check --headed open https://127.0.0.1:4173 --ignore-https-errors

# Inspect and enter spectate flow
pnpm --dir apps/game exec agent-browser --session spectator-check snapshot -i
pnpm --dir apps/game exec agent-browser --session spectator-check find text "Spectate" click
pnpm --dir apps/game exec agent-browser --session spectator-check wait 2500

# Assertions
pnpm --dir apps/game exec agent-browser --session spectator-check get url
pnpm --dir apps/game exec agent-browser --session spectator-check eval "Boolean(document.getElementById('main-canvas'))"
pnpm --dir apps/game exec agent-browser --session spectator-check get count "text=Unable to Start"
pnpm --dir apps/game exec agent-browser --session spectator-check console
pnpm --dir apps/game exec agent-browser --session spectator-check errors
```

Expected pass signals:

1. URL contains `/g/` and `spectate=true`.
2. `main-canvas` exists (`true`).
3. `Unable to Start` count is `0`.

Known environment caveat:

1. In headless virtualized environments, `THREE.WebGLRenderer` may fail with `Error creating WebGL context`.
2. When this happens, capture screenshot + console/errors logs and treat the run as infra-blocked, not app-pass.

### Artifacts

Capture a full-page screenshot and copy to workspace artifacts:

```bash
pnpm --dir apps/game exec agent-browser --session spectator-check screenshot --full
mkdir -p .context/spectator-browser
cp ~/.agent-browser/tmp/screenshots/<latest-file>.png .context/spectator-browser/spectator-map-full.png
```

Optionally collect console diagnostics:

```bash
pnpm --dir apps/game exec agent-browser --session spectator-check console
pnpm --dir apps/game exec agent-browser --session spectator-check errors
```

## Painted icon contract

Use `Icon` with an `IconMeaning`, `SvgIcon` inside SVG, and `iconUrl` only for texture or DOM APIs. Resource, troop,
Order and building inputs resolve through the central meaning helpers. Action buttons derive their icon from the action
ID. Do not choose an unrelated action's art: Transfer is the Ivory pack donkey (`transfer`), distinct from the Donkey
resource (`donkey`); Move is the boot, Production the anvil, and Settings the wheel. Do not add icon paths or
independent icon components.

Construction card artwork uses `BuildingThumbnail`: a render of the current building GLB, not a semantic icon. Its
source and image hashes live in `asset-sources/building-thumbnails.json`; regenerate after a model changes with
`scripts/render-building-thumbnails.mjs`. Actions and resource costs on those cards still use `Icon`.

| Rule                                           | Enforcement                                                          |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| Named artwork, no arbitrary image path         | `IconMeaning`, the renderer's props and `scripts/catalog-guards.mjs` |
| Distinct Transfer/Move and Production/Settings | `scripts/icons/validate.test.mjs` reproduces both rejected mappings  |
| Every resource and reviewed painting exists    | `pnpm icons:check`, client build and client CI                       |

`--steps stale-release --viewport 390x844` holds a real signed Move at the network and writes
`<step>-release-ready.json` in the run's evidence directory. It deploys an army and explores if necessary before that
marker; take the first game snapshot after preparation. On a quiescent dev game, apply the reviewed compatible release,
take the second snapshot, then create `<step>-release-applied.json`. The step releases the original invoke, captures its
refusal and UI, observes submission attempts for ten seconds, and writes `<step>-release-observed.json` with nonce
before/after and actual fees from included receipts (a validation refusal has no inclusion fee). It retains no signature
or account address in those measurements and never fabricates an RPC reply or applies a release. Use a fresh evidence
directory for each run; the handshake expires after three minutes.

The discovered-Spire path is `/lab/game?scenario=discovered-spire`: select the realm's first army, then press Enter the
Hollow beside it on the map; a tap on the Spire opens its card, which tells where the Faction lands in the Deep.
`pnpm --dir apps/game playtest:landing lab-discovered-spire` drives that path at desktop and phone sizes, asserts that
only the next layer is offered and checks the command, new occupancy and camera arrival.

In `/lab/game?scenario=deep-army-battle`, pick the army and its rival. The forecast compares survivors and losses while
both map counts stay on their tiles. Drag the map under the forecast, close it to cancel or press Attack.
`lab-deep-army-battle` checks the drag and the exchange. In the army panel, press Help beside the troop count for unit
details.

An army's other orders stand off the map: its panel, which a computer opens when the army is picked on the map or its
banner, holds Show Spire while it is away from its Spire, its Refill at any stamina (`/lab/game?scenario=refills`), its
Oaths a line each, and its four relics, each opened by a press. On a phone the panel replaces the banners until closed.
Beside an open Spire, Enter stands on the map by the picked army, on both screens (`src/three/map-plates/army-key.ts`),
and nowhere else but the Spire's own card. `lab-army-keys` presses Enter the Veil there, then Refill in the panel.

The stamina effects paths are `/lab/game?scenario=stamina-mist` and `stamina-wind`: select the realm's first army, open
its panel, read its bar and Full in timer. `pnpm --dir apps/game playtest:landing lab-stamina-mist lab-stamina-wind`
drives both recorded-effect fixtures at desktop and phone sizes. Native lifecycle tests prove Explore settlement and
quorum timing.

The Great Hall is the player's own place, `/profile`, opened by the player's name in the top bar. On Home a press on the
castle opens Skins on Castle, and on a soldier Skins on Army (`/cosmetics#army`). Seven trophies stand in it, one for
each place achievements are earned, stone at nothing, then bronze, silver at half its steps and gold at all of them;
each press opens that trophy's achievements (`/profile#surface`), its best step of every season with the season that
reached it, and a step not seen yet is marked New until its trophy is left. The table of seasons (`/profile#seasons`)
holds a shield for Season 0 and for Season 1, the highest rank, and the highest and all-time Glory. The tabs over the
hall open You, Wins, Wallet and Friends. Its states in the lab are `/lab/app/hall-nothing/profile`, `hall-half`,
`hall-new`, `hall-everything`, and `first-visit` signed out.

A player's page is `/p/<their Realms id in base 36>` (`src/shell/profile/player-route.ts`), opened from a Season board's
row; no page address carries an account or 0x-hex. `--steps lab-player-page` opens the lab's running Season
(`/lab/app/season-running/season?field=20`), taps a rival's row with the mouse and fails unless that player's page opens
showing their name, at a base-36 key: no 0x, and too short to hold an address.

A step of the entry that stops moving for a minute (its boot phase, or the map's share of models loaded) says so under
the doorway with Try again, which loads the page again (`src/ui/features/game-entry/doorway/entry-stall.ts`). A founding
the game took never says so while the browser is online: it waits its turn, however long, and a second founding refused
because the home already stands takes the player in.

A new player's first lessons: `/lab/game?scenario=first-ten`. A lesson leaves the screen while a foe is picked, a fight
runs or Victory plays (`usePicked`). On mobile the tutorial and quest also step aside while a sheet, drawer or the
Layers menu is open. Closing it restores the tracker. `lab-first-ten` plays them in order on a laptop and a phone, at
every landing: Barracks, Deploy, the first enemy, the first win, the quest, the Spire and the Veil's boss, going on with
the same army after its win as a player does.

The Veil's boss: `/lab/game?scenario=veil-boss` stands the day's boss, worn down by earlier fights, beside the realm's
army in the Veil. `lab-veil-boss` opens it, checks its name and troops, attacks it from its card, checks the army's
troops against the forecast and opens the Outpost it leaves. Native lifecycle tests prove its points, its payout and
nightfall.

Outposts: `/lab/game?scenario=supply-post`, select the Outpost beside the realm's first army in the Veil, with nothing
or that army selected (the player's own Outpost takes the click from a selected army): the map lights the armies beside
it as it does for the realm, and its panel names the realm stock it draws from, when it ends and those armies;
right-click (a phone holds) that army or tap its row for the realm's Reinforce sheet, Max, then Reinforce.
`lab-supply-post` checks the signed Outpost ID and resulting army and home balances, retaining the Outpost,
reinforcement sheet and response evidence.

Scouts are raised in Deploy by selecting Scouts from the troop choices, then a count and an open army slot. The Scouts'
Lodge opens at City and produces the separate Scout stock; it has no Scouting research. `--steps lab-scouts` uses
`/lab/game?scenario=scouts` to choose and deploy 400 Scouts, retaining the submitted command, army and balance changes
on desktop and phone. Native tests prove the ten-stamina reveal and combat damage.

Exact combat: `/lab/game?scenario=battle-target` puts Knights beside a camp. `lab-battle-target` selects and attacks
twice through the card, recording each command, army, guard and last-target fact on desktop and phone.
`lab-deep-battle-target` checks the same path against a rival Deep guard. Native tests check both exchanges, rejection
and removal. The die, Charge and Battle skill no longer modify either forecast or settlement.

Oath slots are one research row at the castle, for every army: one slot is free, the second opens at a City and the
third at a Kingdom. An army deploys with the Oaths its place kept from an army lost that day, shown in Deploy; the next
day every place holds none. An army's panel shows the slots it keeps from creation. `/lab/game?scenario=oath-slots` and
`lab-oath-slots` buy the second slot through Research, check that its exact price is paid in Essence alone, and deploy
an army with two slots beside the older one with one. These are lab proofs; native tests cover that an army keeps the
slots it was created with.

An earned Oath offers three cards, drawn at random from the Oaths no army, kept place or Deep guard of the Realm holds
that day, and blocks that army's commands until answered. It waits as a shrine on the army's token (after the clear's
Victory burst at the fight) and opens when the army is picked. Choose a card and Swear it with the gold button; with
full slots, choose the held Oath it replaces, which asks first, naming the Oath lost and the Oath sworn, or Discard the
pick for no reward. Close, Escape, Back or an outside press returns to the map. Select the marked army to reopen its
waiting pick. Each card has one Reroll button with its price (an owned Oath Reroll is used before Fragments; none in the
Deep): it asks first, then replaces that card with an Oath neither held nor shown, and marks only that card New while
the others keep theirs. The banner names the army and slot. Owned Oath Rerolls appear above the cards. The question
stands in place of the pick's buttons until its Cancel, or its verb's answer is applied. An offer rerolled under Release
33 reads as spent, with no card marked New. The playtest rerolls the first card before it chooses.
`pnpm --dir apps/game prove:hud <base-url> <out-dir> oath-pick,oath-replace-rerolls` shoots the pick, a reroll and a
replace with their questions, on a phone and a desktop. `lab-actions-oath-pick` and `lab-actions-oath-replace` play
`/lab/game?scenario=oath-pick` and `oath-replace`, recording the signed choice and resulting held Oath. Each path opens
Delete, checks the Oath loss warning, cancels to retain the army, then confirms and checks the army and Oath record
disappear. The freed slot drops to 0 stamina and keeps the army's Oaths: the step opens Deploy on it and picks another
troop. Native tests cover Shrine uses, persistence, deletion and the next army on that slot; these browser proofs use
recorded offers. `lab-oath-decline` checks discarding an offer retains held Oaths and grants no stamina.

Vitriol changes the Deep's field army loss to its generated rule value. `/lab/game?scenario=oath-vitriol` and
`lab-oath-vitriol` choose it through the Oath panel, read the reduced field drain, and visit one Deep site on desktop
and phone. Native command tests prove the old rate settles before a choice or replacement and the new rate applies only
to later ticks; shared vectors check exact troop counts in the contract and client.

The prize and stamina Oaths act where their card says, and the client reads each from the same generated rule: Detection
makes the next reveal sure to find something after a shorter run of empty reveals, Brilliance raises a reveal's pay,
Rage a cleared site's pay on its card, Anger lowers the attack's stamina on the site card and the quick preview, Titans
adds to the bar at once and to its maximum, Enlightenment shortens the bar's Full in timer, and the Fox lowers a
reveal's stamina on the dock. Native tests and the shared vectors `tests/fixtures/oath-prizes.txt` and
`oath-stamina.txt` hold the contract and the client to the same numbers.

The fight Oaths change the one forecast every attack surface reads (`forecastAttack`): Skill deals 30% more on the
attack that leaves the bar under 10, Fury gives back half of an attack's cost when it beats its target, and Perfection
pays 50% more on the site card when the forecast clears the last guard with under 15% lost.
`tests/fixtures/oath-fight.txt` and the combat formula tests hold the contract and the client to the same rules.

The Twins add 30% of the damage of the attacker's largest own army beside it, current today, to each attack, in whole
troops. `tests/fixtures/oath-twins.txt` holds the contract and the client to the same share; the Twins' command test (in
`tests/world/src/tests/oaths.cairo`) finds the companion through a real attack, and `attack-forecast.test.ts` finds the
same one in the forecast.

A band at a personal depth holds an Oath: its site card shows "Oath" (the Shrine's painting) beside its pay. The guard's
troops tell a band (Archers) from a herd, as the contract does when it opens a pick on the clear.
`/lab/game?scenario=beasts` stands both beside the first army.

The map HUD's stills: `pnpm --dir apps/game prove:hud <base-url> <out-dir> [scenario,...]` (against a running dev
server, or `build` for the client as players get it, built and served for the run) opens `/lab/game?scenario=spire` (a
new player's realm) and `scenario=hud-crowded` (six armies, every store past 100,000, on a day with a Boon and a Bane)
and `scenario=hud-deploy` (999,999 Knights to deploy), each on a Galaxy S22+ at its pixel ratio (384×832 and 384×740), a
360×740 phone and a 1440×900 desktop, writes a still of each, judges each as the playtest's `hud-layout` step does and
fails when a phone's top-bar store runs into the day clock, or when the shop has no entry (a phone's Menu, a desktop's
Shop place) or is a place on a phone; on hud-crowded it then shoots Today opened and closed, the Shop and the Menu; on a
phone's `hud-deploy` it opens Deploy and a 336 px keyboard over its amount, and fails when the sheet does not sit on the
keyboard, leaves the map less than `keyboard-min-map` above it, or cuts the amount short. `match-chat` opens Settings,
its About Realms unfolded, then Chat with a 20-letter name, a mention, a reply and a shared place, presses a message,
types with the keyboard up and fails when a step does not show what it opens, a word is cut short or the field stands
under the keyboard.

Language opens from the globe row at the top of Settings, at home and in a match. The browser's first supported language
applies until the player chooses one. Run `pnpm --dir apps/game prove:hud build <out-dir> languages` to press the flags
by native language name in the launcher and open Settings on the match HUD, checking that the selection survives entry,
the page stays live and words fit on phone and desktop. The tablet samples English, German, Japanese and Russian.
