import { sharedWords, layerName } from "@bibliothecadao/types";
import { blocked, completed, describeOrders, failed } from "./evidence.mjs";
import { readUntil } from "./wait.mjs";
import { holdingsStep, labPayPickerStep, purchasesStep } from "./pay-proof.mjs";
import { phoneWalletsStep } from "./phone-wallets.mjs";
import {
  aspectPreselectedStep,
  islandGamesStep,
  cosmeticsLoadStep,
  invitePopupStep,
  realmCardStep,
  supplyBuyStep,
  walletScreensStep,
} from "./player-screens.mjs";
import { shopRequestStep } from "./shop-request.mjs";
import { walletSendStep } from "./wallet-send.mjs";
import { nativeOathConstants } from "../../../../contracts/l3/world-native/schema/balance.gen.ts";
import { wordAt, wordTemplateAt } from "../words-table.mjs";
import {
  ACTION_STEPS,
  DEMOLISH_ACTION_STEPS,
  NATURE_PLACES_STEPS,
  DEPLOY_ACTION_STEPS,
  ENTER_ON_THE_MAP_STEPS,
  FIGHT_ACTION_STEPS,
  FIGHT_LOST_STEPS,
  FRAME_BUDGET_STEPS,
  FRAME_CENSUS_STEPS,
  LAB_DOUBLE_CLICK_STEPS,
  RESEARCH_ACTION_STEPS,
  SETTLE_ACTION_STEPS,
  REPEATED_REFILL_STEPS,
  SHOP_ACTION_STEPS,
  SPIRE_ACTION_STEPS,
  mergeActionSteps,
  transferActionSteps,
} from "./steps/actions.mjs";
import { BLITZ, BLITZ_BURST_STEPS, BLITZ_MAP, BLITZ_ORDER_STEPS, BLITZ_SPECTATOR_STEPS } from "./steps/blitz.mjs";
import {
  DAY_2_OUT_OF_REACH,
  LAB_SEASON_OPENS_STEPS,
  RECORDED_DAY_2,
  labDayLaterNoSummarySteps,
  labDayTurn,
  labDayTurnAsleepSteps,
  labDayTurnSteps,
} from "./steps/day-turn.mjs";
import { STORES_GAME } from "./steps/stores.mjs";
import { FIRST_WIN_SETS } from "./steps/first-win.mjs";
import { LAB_AMBUSH_STEPS, LAB_AMBUSHED_DAY_STEPS } from "./steps/ambush.mjs";
import {
  ASPECT_SETTLE_INVITED_STEPS,
  ASPECT_SETTLE_STEPS,
  BATTLE_TARGET_STEPS,
  DAILY_QUEST_SETS,
  DAILY_QUEST_STEPS,
  DISCOVERED_SPIRE_STEPS,
  FAR_PLACE_STEPS,
  HUD_DEVICE_STEPS,
  HUD_SHEET_STEPS,
  LAB_AFTER_BATTLE_STEPS,
  LAB_FROM_HOME,
  LAB_HIGH_GROUND_STEPS,
  LAB_HOVER_ZOOM_STEPS,
  LAB_LAYERS_STEPS,
  LAB_BEASTS_STEPS,
  LAB_MAP_SITES_STEPS,
  LAB_REINFORCE_STEPS,
  LAB_CAMP_FAR_STEPS,
  LAB_CAMP_FIGHT_STEPS,
  LAB_SUPPLY_POST_STEPS,
  LAB_ACHIEVEMENTS_STEPS,
  LAB_CART_STEPS,
  LAB_VEIL_BOSS_STEPS,
  LAB_VEIL_STEPS,
  LAB_VISIT_STEPS,
  LAB_WAY_DOWN_STEPS,
  LAB_WHEAT_SHORT_STEPS,
  LAYER_LOOK_STEPS,
  PLAYER_PAGE_STEPS,
  RELIC_FORECAST_STEPS,
  ringsSteps,
  SCOUT_DEPLOY_STEPS,
  SHARE_CARD_STEPS,
  SITE_EFFECT_STEPS,
  TOWN_DEPLOY_STEPS,
  VEIL_WATER_STEPS,
  WHATS_NEW_STEPS,
  everyStock,
  labCosmeticsSteps,
  labMergeSteps,
  labReenterSteps,
  realmHeightStep,
  reloadUntilPlayable,
  staminaEffectSteps,
} from "./steps/lab.mjs";
import {
  DEEP_ARMY_BATTLE_STEPS,
  DEEP_BATTLE_TARGET_STEPS,
  DEEP_LOOK_STEPS,
  DEEP_TAKE_STEPS,
  EVERY_DEEP_SITE,
  OATH_SLOTS_STEPS,
  deepBoardSteps,
  HELD_SITE_POISON,
  deepSiteKindsVisible,
  deepSitesSteps,
  grownGatesMatch,
  armySkinSteps,
  mapSignsSteps,
  oathDiscardSteps,
  raceBoardSteps,
  raceEndSteps,
  showDeepBoard,
  showUnrolledSite,
} from "./steps/lab-deep.mjs";
import {
  MAP_FRAME_STEPS,
  OWNERSHIP_RING_STEPS,
  PLAYER_STEPS,
  SPECTATOR_STEPS,
  UNANSWERED_ORDER_STEPS,
  armyManagementSteps,
  cosmeticsEquipSteps,
  moveAcrossRelease,
} from "./steps/play.mjs";
import { buildQuestSteps, s1RehearsalSteps, s1TestnetSteps, seatThen } from "./steps/season-one.mjs";
import { TRANSLATED_PAGE_STEPS } from "./steps/translated.mjs";
import {
  BUILD_BARRACKS_STEP,
  DEEP_LAYER,
  DEPLOY,
  ENTER_ON_MAP,
  enterOnMap,
  FRONTIER,
  FRONTIER_MAP,
  HUD_WORDS,
  LAB_SETTLE,
  LAB_SPIRE,
  LAB_SPIRE_STEPS,
  PICKED_ARMY,
  PLAYABLE_WAIT_MS,
  PLOT_CANDIDATES,
  SCENE_WAIT_MS,
  SHEET_NAME,
  sheetStandsRight,
  SHEET_WAIT_MS,
  armySelected,
  attackFromTheSiteCard,
  battleTargetSteps,
  chooseLayerUnlessShown,
  dockArmyName,
  exploreBesideArmy,
  explored,
  firstEntrySteps,
  frozenSunStillMapSteps,
  goTo,
  inScene,
  isIn,
  labSpireGame,
  deployOnTheKeptPlaceStep,
  oathPickSteps,
  onADesktop,
  openPlace,
  openTheArmyPanel,
  openThePlaceMenu,
  pickArmy,
  plateSteps,
  pressOnceDrawn,
  pressPlace,
  pressSpire,
  putAwayTheWalletStep,
  realmLoadSteps,
  selectTheReadiestArmy,
  skipTheTutorial,
  stillMapSteps,
  waitFor,
} from "./steps/shared.mjs";
import { untilClicked } from "./wallet-sheet.mjs";
import {
  GAME_SESSION_MOVES,
  IDLE_AWAYS,
  LAB_PAGE_PERF_STEPS,
  LIVE_SESSION_MOVES,
  OTHER_DEVICE_MOVES,
  PLAYER_SESSION_MOVES,
  awaySteps,
  entrySteps,
  memorySessionSteps,
  perfSessionSteps,
  reloadWatchSteps,
  reloadsInARow,
  resumeSteps,
} from "./steps/watching.mjs";
import { LAUNCHER_SWITCH_STEPS } from "./steps/launcher.mjs";
import { ownWalletBalancesStep, walletBalancesStep } from "./wallet-balances.mjs";

const PICKED_ARMY_SHOWN = `JSON.stringify((() => {
  const inTray = document.querySelector("[data-picked-army]");
  const docked = document.querySelector('[aria-label="Armies"] button[aria-pressed="true"]');
  const name = inTray?.dataset.pickedArmy ?? docked?.getAttribute("aria-label") ?? null;
  const details = inTray?.querySelector('button[aria-label="' + name + ': details"]');
  return {
    selected: name !== null,
    detailsShown: Boolean(details ?? document.querySelector('[data-kit-sheet][aria-label="' + name + '"]')),
  };
})())`;

export const STEP_SETS = {
  ...FIRST_WIN_SETS,
  "army-stock": {
    game: FRONTIER,
    steps: [
      ...FRONTIER_MAP.opening,
      { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
      BUILD_BARRACKS_STEP,
    ],
  },
  "army-management": { game: FRONTIER, steps: armyManagementSteps() },
  "s1-rehearsal": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: s1RehearsalSteps(),
  },
  "s1-testnet": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: s1TestnetSteps(),
  },
  "daily-quest-build": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: buildQuestSteps(),
  },
  "s1-purchases": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: seatThen(purchasesStep),
  },
  "s1-pay-picker-lab": { game: FRONTIER, steps: [labPayPickerStep] },
  "s1-holdings": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: seatThen(holdingsStep),
  },
  "s1-wallet-send": { game: { home: true }, steps: [walletSendStep] },
  "s1-wallet-screens": { game: { home: true }, steps: [walletScreensStep] },
  "s1-wallet-balances": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: [...seatThen(walletBalancesStep), ownWalletBalancesStep],
  },
  "shop-request": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: seatThen(shopRequestStep),
  },
  "phone-wallets": { game: { home: true }, steps: [phoneWalletsStep] },
  "s1-cosmetics-load": { game: { home: true }, steps: [cosmeticsLoadStep] },
  "s1-supply-buy": { game: FRONTIER, steps: [supplyBuyStep] },
  "s1-realm-card": { game: FRONTIER, steps: [realmCardStep] },
  "s1-invite-popup": { game: FRONTIER, steps: [invitePopupStep] },
  "islands-games": { game: { home: true }, steps: [islandGamesStep] },
  "s1-aspect-step": { game: { home: true }, steps: [aspectPreselectedStep] },
  "launcher-switches": { game: { home: true }, steps: LAUNCHER_SWITCH_STEPS },
  spectator: { game: FRONTIER, steps: SPECTATOR_STEPS },
  "map-frames": { game: FRONTIER, steps: MAP_FRAME_STEPS },
  player: { game: FRONTIER, steps: PLAYER_STEPS },
  "stale-release": {
    game: FRONTIER,
    steps: [
      ...FRONTIER_MAP.opening,
      {
        name: "stale-release-move",
        play: moveAcrossRelease,
        watchMs: 10_000,
        verify: ({ played, actionLatency, window }) => {
          if (!played.army || !played.target) return blocked("no adjacent Move offered", played);
          if (!played.firstSent || !played.applied) return failed("release boundary was not exercised", played);
          const orders = describeOrders({ armyTrace: actionLatency.armyMovement, ...window });
          return played.stale
            ? completed({ orders, cost: played.cost, message: played.message })
            : failed("the held move did not report stale release", { orders, ...played });
        },
      },
    ],
  },
  actions: { game: FRONTIER, steps: ACTION_STEPS },
  "order-unanswered": { game: FRONTIER, steps: UNANSWERED_ORDER_STEPS },
  "ownership-rings": { game: FRONTIER, steps: OWNERSHIP_RING_STEPS },
  "blitz-orders": { game: BLITZ, steps: BLITZ_ORDER_STEPS },
  "blitz-spectator": { game: BLITZ, steps: BLITZ_SPECTATOR_STEPS },
  "blitz-burst": { game: BLITZ, steps: BLITZ_BURST_STEPS },
  "blitz-plates": { game: BLITZ, steps: plateSteps(BLITZ_MAP, { selectArmy: false }), devOverlays: true },
  "blitz-plates-player": { game: BLITZ, steps: plateSteps(BLITZ_MAP, { selectArmy: true }), devOverlays: true },
  "frontier-plates": { game: FRONTIER, steps: plateSteps(FRONTIER_MAP, { selectArmy: false }), devOverlays: true },
  "frontier-plates-player": {
    game: FRONTIER,
    steps: plateSteps(FRONTIER_MAP, { selectArmy: true }),
    devOverlays: true,
  },
  "lab-spire": { game: LAB_SPIRE, steps: LAB_SPIRE_STEPS },
  "lab-site-effects": { game: labSpireGame("site-effects"), steps: SITE_EFFECT_STEPS },
  "lab-stamina-mist": { game: { ...LAB_SPIRE, lab: "stamina-mist" }, steps: staminaEffectSteps(false) },
  "lab-stamina-wind": { game: { ...LAB_SPIRE, lab: "stamina-wind" }, steps: staminaEffectSteps(true) },
  "lab-layers": { game: labSpireGame("ethereal-depths"), steps: LAB_LAYERS_STEPS },
  "lab-way-down": { game: labSpireGame("ethereal-depths"), steps: LAB_WAY_DOWN_STEPS },
  "lab-layer-looks": { game: { ...LAB_SPIRE, lab: "ethereal-depths" }, steps: LAYER_LOOK_STEPS },
  "lab-deep-looks": { game: labSpireGame("deep-grown"), steps: DEEP_LOOK_STEPS },
  "lab-rings-surface": { game: labSpireGame("rings-surface"), steps: ringsSteps(0) },
  "lab-rings-veil": { game: labSpireGame("rings-veil"), steps: ringsSteps(1) },
  "lab-rings-hollow": { game: labSpireGame("rings-hollow"), steps: ringsSteps(2) },
  "lab-ethereal-1": { game: { ...LAB_SPIRE, lab: "ethereal-depths" }, steps: LAB_VEIL_STEPS },
  "lab-spire-on-water": { game: labSpireGame("spire-on-water"), steps: VEIL_WATER_STEPS },
  "lab-merge-loses-training": {
    game: labSpireGame("merge-loses-training"),
    steps: labMergeSteps(() => wordTemplateAt("transferTroops.mergeQuestion", ["1,498", "2,517 Knights"])),
  },
  "lab-merge-keeps-tapped": { game: labSpireGame("merge-keeps-tapped"), steps: labMergeSteps(null) },
  "lab-supply-post": { game: labSpireGame("supply-post"), steps: LAB_SUPPLY_POST_STEPS },
  "lab-veil-boss": { game: labSpireGame("veil-boss"), steps: LAB_VEIL_BOSS_STEPS },
  "lab-achievements": { game: labSpireGame("achievements"), steps: LAB_ACHIEVEMENTS_STEPS },
  "lab-cart": { game: labSpireGame("cart"), steps: LAB_CART_STEPS },
  "lab-whats-new": { game: labSpireGame("whats-new"), steps: WHATS_NEW_STEPS },
  "lab-wheat-short": { game: labSpireGame("wheat-short"), steps: LAB_WHEAT_SHORT_STEPS },
  "lab-beasts": { game: labSpireGame("beasts"), steps: LAB_BEASTS_STEPS },
  "lab-map-sites": { game: labSpireGame("map-sites"), steps: LAB_MAP_SITES_STEPS },
  "lab-reinforce": { game: labSpireGame("reinforce"), steps: LAB_REINFORCE_STEPS },
  "lab-actions": { game: labSpireGame("actions"), steps: ACTION_STEPS },
  "lab-enter-on-the-map": { game: labSpireGame("actions"), steps: ENTER_ON_THE_MAP_STEPS },
  "frame-budget": { game: labSpireGame("actions"), steps: FRAME_BUDGET_STEPS },
  "frame-census": { game: labSpireGame("actions"), steps: FRAME_CENSUS_STEPS, devOverlays: true },
  "lab-actions-spire": { game: LAB_SPIRE, steps: SPIRE_ACTION_STEPS },
  "lab-double-click": { game: { ...LAB_SPIRE, lab: "camp" }, steps: LAB_DOUBLE_CLICK_STEPS },
  "lab-actions-merge": { game: labSpireGame("merge-loses-training"), steps: mergeActionSteps() },
  "lab-actions-transfer": { game: labSpireGame("merge-loses-training"), steps: transferActionSteps() },
  "lab-battle-target": { game: labSpireGame("battle-target"), steps: BATTLE_TARGET_STEPS },
  "lab-deep-battle-target": { game: labSpireGame("deep-battle-target"), steps: DEEP_BATTLE_TARGET_STEPS },
  "lab-deep-take": { game: labSpireGame("deep-take"), steps: DEEP_TAKE_STEPS },
  "lab-deep-army-battle": { game: labSpireGame("deep-army-battle"), steps: DEEP_ARMY_BATTLE_STEPS },
  "lab-oath-battle-target": {
    game: labSpireGame("oath-battle-target"),
    steps: battleTargetSteps(attackFromTheSiteCard, "Map", true),
  },
  "lab-actions-oath-pick": {
    game: labSpireGame("oath-pick"),
    steps: [...oathPickSteps(false), deployOnTheKeptPlaceStep],
  },
  "lab-actions-oath-replace": { game: labSpireGame("oath-replace"), steps: oathPickSteps(true) },
  "lab-oath-slots": { game: labSpireGame("oath-slots"), steps: OATH_SLOTS_STEPS },
  "lab-town": { game: labSpireGame("town"), steps: TOWN_DEPLOY_STEPS },
  "lab-scouts": { game: labSpireGame("scouts"), steps: SCOUT_DEPLOY_STEPS },
  "lab-actions-deploy": { game: labSpireGame("actions"), steps: DEPLOY_ACTION_STEPS },
  "lab-actions-research": { game: labSpireGame("research"), steps: RESEARCH_ACTION_STEPS },
  "lab-actions-shop": { game: labSpireGame("shop"), steps: SHOP_ACTION_STEPS },
  "lab-actions-refills": { game: labSpireGame("refills"), steps: REPEATED_REFILL_STEPS },
  "lab-daily-quest": { game: labSpireGame("quest"), steps: DAILY_QUEST_STEPS },
  ...DAILY_QUEST_SETS,
  "lab-far-place": { game: labSpireGame("far-place"), steps: FAR_PLACE_STEPS, devOverlays: true },
  "lab-relic-forecasts": { game: labSpireGame("relics"), steps: RELIC_FORECAST_STEPS },
  ...Object.fromEntries(
    [
      ["deep", "Deep"],
      ["day", "Map"],
      ["dusk", "Map"],
    ].flatMap(([scene, place]) => [
      [
        `lab-army-skins-${scene}`,
        { game: labSpireGame(`army-skins-${scene}`), steps: armySkinSteps(place, true), devOverlays: true },
      ],
      [
        `lab-army-skins-${scene}-none`,
        { game: labSpireGame(`army-skins-${scene}-none`), steps: armySkinSteps(place, false), devOverlays: true },
      ],
    ]),
  ),
  "lab-map-signs": { game: labSpireGame("map-signs"), steps: mapSignsSteps("Map") },
  "lab-map-signs-snow": { game: labSpireGame("map-signs-snow"), steps: mapSignsSteps("Map") },
  "lab-map-signs-deep": { game: labSpireGame("map-signs-deep"), steps: mapSignsSteps("Deep") },
  "lab-map-signs-new": { game: LAB_SPIRE, steps: mapSignsSteps("Map") },
  "lab-map-signs-dawn": { game: labSpireGame("map-signs-dawn"), steps: mapSignsSteps("Map") },
  "lab-map-signs-dusk": { game: labSpireGame("map-signs-dusk"), steps: mapSignsSteps("Map") },
  "lab-map-signs-deep-new": { game: labSpireGame("deep"), steps: mapSignsSteps("Deep") },
  "lab-map-signs-deep-baned": { game: labSpireGame("map-signs-deep-baned"), steps: mapSignsSteps("Deep") },
  "lab-race": { game: labSpireGame("race"), steps: raceBoardSteps() },
  "lab-realm-world": {
    game: labSpireGame("realm-world"),
    steps: [
      {
        name: "world-screen",
        watchMs: 3_000,
        play: async ({ browser, extraScreenshot }) => {
          await skipTheTutorial(browser);
          await reloadUntilPlayable(browser);
          await putAwayTheWalletStep(browser);
          await readUntil(
            () => browser.read(`document.querySelectorAll('[aria-label="Armies"] button').length`),
            (armies) => armies > 0,
            SCENE_WAIT_MS,
          );
          const shot = extraScreenshot("world");
          const menuOpened = openThePlaceMenu(browser);
          const worldHud = browser.read(`(() => ({
            places: [...document.querySelectorAll('[aria-label="Places"] button')].map((button) => button.getAttribute('aria-label') || button.textContent?.trim()),
            menuButton: Boolean(document.querySelector('button[data-hud-menu][aria-label="${HUD_WORDS.menu}"]')),
            questChip: Boolean(document.querySelector('[data-daily-quest-chip]')),
            depthSwitch: Boolean(document.querySelector('[data-surface-deep-switch]')),
            realmWorld: [...document.querySelectorAll('[aria-label="${wordAt("mapView")}"] :is([role="tab"], [aria-pressed])')].map((tab) => tab.getAttribute('aria-label') || tab.textContent?.trim()),
            armies: document.querySelectorAll('[aria-label="Armies"] button').length,
            desktopStores: [...document.querySelectorAll('section[aria-label="Realm"] [aria-label="Stores"] [data-store]')].map((tile) => tile.dataset.store),
            realmCard: Boolean(document.querySelector('section[aria-label="Realm"]')),
            placePill: Boolean(document.querySelector('[data-place-pill]')),
          }))()`);
          if (menuOpened) browser.press("Escape");
          return { shot, worldHud };
        },
        verify: ({ seen, played }) => {
          const base = inScene("map", layerName(3))({ seen, played });
          if (base.status !== "completed") return base;
          const h = played.worldHud;
          const realm = wordAt("realm");
          const mapView = wordAt("mapView");
          const hasAllLayers = sharedWords.layerNames.every((name) => h.realmWorld.includes(name));
          const ok = onADesktop()
            ? h.realmCard &&
              h.places.includes(HUD_WORDS.research) &&
              h.places.includes(HUD_WORDS.season) &&
              h.places.includes(HUD_WORDS.feed) &&
              h.places.includes(HUD_WORDS.settings) &&
              !h.places.includes(HUD_WORDS.chat) &&
              !h.places.includes("Relics") &&
              h.questChip &&
              everyStock(h.desktopStores) &&
              h.depthSwitch &&
              h.realmWorld.includes(realm) &&
              hasAllLayers &&
              !h.realmWorld.includes("World") &&
              h.armies > 0
            : h.placePill &&
              h.menuButton &&
              h.questChip &&
              h.depthSwitch &&
              hasAllLayers &&
              h.armies > 0 &&
              h.places.join() ===
                [realm, `${mapView}, ${layerName(3)}`, HUD_WORDS.research, HUD_WORDS.season, HUD_WORDS.chat].join();
          return ok
            ? completed(played)
            : failed("World view must render the full approved HUD parts for this viewport", played);
        },
      },
      {
        name: "world-selected-army",
        watchMs: 1_500,
        play: async ({ browser, extraScreenshot }) => {
          const army = browser.read(dockArmyName(1));
          await pickArmy(browser, army);
          const { selected, detailsShown } = await readUntil(
            () => browser.read(PICKED_ARMY_SHOWN),
            (shown) => shown.selected && shown.detailsShown,
            SHEET_WAIT_MS,
          );
          return {
            selected,
            detailsShown,
            shot: extraScreenshot("world-selected"),
          };
        },
        verify: ({ played }) =>
          played.selected && played.detailsShown
            ? completed(played)
            : failed(
                "Selecting the first army on World must highlight it and show its army panel or picked row",
                played,
              ),
      },
      {
        name: "realm-screen",
        watchMs: 2_000,
        play: async ({ browser, extraScreenshot }) => {
          await pressPlace(browser, "Realm");
          await waitFor(browser, (seen) => isIn(seen, "Realm", "hex"), SCENE_WAIT_MS);
          const idleUnobstructed = onADesktop()
            ? true
            : browser.read(`!document.querySelector('section[aria-label="Realm"]')`);
          const shot = extraScreenshot("realm");
          if (!onADesktop()) {
            browser.read(
              `(() => { const chip = document.querySelector('[data-frame-realm]'); if (!chip) return false; chip.click(); return true; })()`,
            );
          }
          await readUntil(
            () => browser.read(`Boolean(document.querySelector('section[aria-label="Realm"] [data-realm-castle]'))`),
            Boolean,
            PLAYABLE_WAIT_MS,
          );
          const realmHud = browser.read(`(() => ({
            stocks: [...document.querySelectorAll('section[aria-label="Realm"] [aria-label="Stores"] [data-store]')].map((tile) => tile.dataset.store),
            hasCastleHead: Boolean(document.querySelector('section[aria-label="Realm"] [data-realm-castle]')),
            hasDepthSwitch: Boolean(document.querySelector('[data-surface-deep-switch]')),
            hasDeploy: [...document.querySelectorAll('[aria-label="Armies"] button')].some((button) => (button.getAttribute("aria-label") ?? button.textContent.trim()) === ${JSON.stringify(DEPLOY)}),
          }))()`);
          const hasRealmPanel = browser.read(`Boolean(document.querySelector('section[aria-label="Realm"]'))`);
          if (!onADesktop()) {
            browser.read(
              `(() => { const chip = document.querySelector('[data-frame-realm]'); if (!chip) return false; chip.click(); return true; })()`,
            );
            await readUntil(
              () => browser.read(`!document.querySelector('section[aria-label="Realm"]')`),
              Boolean,
              SHEET_WAIT_MS,
            );
          }
          return {
            idleUnobstructed,
            realmHud,
            hasRealmPanel,
            shot,
          };
        },
        verify: ({ seen, played }) =>
          seen.scene === "hex" &&
          played.idleUnobstructed &&
          played.hasRealmPanel &&
          played.realmHud.hasDeploy &&
          played.realmHud.hasCastleHead &&
          everyStock(played.realmHud.stocks)
            ? completed(played)
            : failed("Realm view must render with the realm card's rank and every stock, and Deploy", {
                seen,
                played,
              }),
      },
      {
        name: "realm-build-sheet",
        watchMs: 1_500,
        play: async ({ browser, extraScreenshot }) => {
          let sheet = null;
          for (const offset of [
            [0, -110],
            [-85, -55],
            [85, -55],
            [0, -70],
            ...PLOT_CANDIDATES,
            [85, 55],
            [-85, 55],
            [0, 110],
          ]) {
            browser.tap(offset);
            sheet = await readUntil(
              () => browser.read(SHEET_NAME),
              (name) => name !== null,
              SHEET_WAIT_MS,
            );
            if (sheet === "Build") break;
            if (sheet !== null) browser.press("Escape");
          }
          const placed = await readUntil(
            () => ({
              inRightRail: !onADesktop() || browser.read(sheetStandsRight("Build")),
              realmPanelShown: browser.read(`Boolean(document.querySelector('section[aria-label="Realm"]'))`),
            }),
            (shown) => shown.inRightRail && shown.realmPanelShown === onADesktop(),
            SHEET_WAIT_MS,
          );
          return { sheet, ...placed, shot: extraScreenshot("realm-build") };
        },
        verify: ({ played }) =>
          played.sheet === "Build" && played.inRightRail && played.realmPanelShown === onADesktop()
            ? completed(played)
            : failed(
                "Pressing an empty plot must open Build in the right rail while Realm stays visible on desktop",
                played,
              ),
      },
      {
        name: "deploy-sheet",
        watchMs: 1_500,
        play: async ({ browser, extraScreenshot }) => {
          browser.press("Escape");
          await readUntil(
            () => browser.read(SHEET_NAME),
            (name) => name === null,
            SHEET_WAIT_MS,
          );
          await pressOnceDrawn(browser, "button", DEPLOY, SHEET_WAIT_MS);
          const sheet = await readUntil(
            () => browser.read(SHEET_NAME),
            (name) => name === DEPLOY,
            PLAYABLE_WAIT_MS,
          );
          const readDeployHud = () =>
            browser.read(`(() => ({
            troopCards: [...document.querySelectorAll('[data-kit-sheet] [aria-label="Troop type"] button')].map((b) => b.getAttribute("aria-label")),
            hasSize: Boolean(document.querySelector('[data-kit-sheet] [data-size-row] input[type="range"]')),
            deployEnabled: Boolean(document.querySelector('[data-kit-sheet] button[aria-label=${JSON.stringify(DEPLOY)}]:not([disabled])')),
            inRightRail: ${sheetStandsRight(DEPLOY)},
          }))()`);
          const deployHud = await readUntil(
            readDeployHud,
            (hud) => hud.troopCards.length >= 3 && hud.hasSize && hud.deployEnabled,
            SHEET_WAIT_MS,
          );
          return {
            sheet,
            deployHud,
            shot: extraScreenshot("deploy"),
          };
        },
        verify: ({ played }) =>
          played.sheet === DEPLOY &&
          played.deployHud.troopCards.length >= 3 &&
          played.deployHud.hasSize &&
          played.deployHud.deployEnabled &&
          (!onADesktop() || played.deployHud.inRightRail)
            ? completed(played)
            : failed("Deploy sheet must open at full stack with troop cards, its size row and enabled Deploy", played),
      },
    ],
  },
  "lab-panels": {
    game: labSpireGame("panels"),
    steps: [
      {
        name: "panel-research",
        watchMs: 3_000,
        play: async ({ browser, extraScreenshot }) => {
          await skipTheTutorial(browser);
          await reloadUntilPlayable(browser);
          await openPlace(browser, HUD_WORDS.research);
          const ready = await readUntil(
            () =>
              browser.read(`JSON.stringify({
                open: Boolean(document.querySelector('section[aria-label="${HUD_WORDS.research}"]')),
                rows: document.querySelectorAll('section[aria-label="${HUD_WORDS.research}"] [data-node]').length,
              })`),
            (state) => state.open && state.rows > 0,
            SHEET_WAIT_MS,
          );
          return { ...ready, shot: extraScreenshot("research") };
        },
        verify: ({ played }) =>
          played.open && played.rows > 0
            ? completed(played)
            : failed("Research drawer must open with its rows visible", played),
      },
      {
        name: "panel-feed",
        watchMs: 0,
        play: async ({ browser, extraScreenshot }) => {
          await openPlace(browser, HUD_WORDS.feed);
          const ready = await readUntil(
            () =>
              browser.read(`JSON.stringify({
                open: Boolean(document.querySelector('[data-kit-sheet][aria-label="${HUD_WORDS.feed}"]')),
                rows: document.querySelectorAll('section[aria-label="${HUD_WORDS.feed}"] [data-feed-line]').length,
              })`),
            (state) => state.open && state.rows > 0,
            SHEET_WAIT_MS,
          );
          return { ...ready, shot: extraScreenshot("feed") };
        },
        verify: ({ played }) =>
          played.open && played.rows > 0
            ? completed(played)
            : failed("Feed drawer must open with stories visible", played),
      },
      {
        name: "panel-chat",
        watchMs: 0,
        play: async ({ browser, extraScreenshot }) => {
          await openPlace(browser, HUD_WORDS.chat);
          const ready = await readUntil(
            () =>
              browser.read(`JSON.stringify({
                open: Boolean(document.querySelector('[data-chat-pane]')),
              })`),
            (state) => state.open,
            SHEET_WAIT_MS,
          );
          const shot = extraScreenshot("chat");
          await untilClicked(browser, `[data-chat-pane] button[aria-label="${HUD_WORDS.close}"]`);
          const closed = await readUntil(
            () => browser.read(`document.querySelector('[data-chat-pane]') === null`),
            Boolean,
            SHEET_WAIT_MS,
          );
          return { ...ready, closed, shot };
        },
        verify: ({ played }) =>
          played.open && played.closed
            ? completed(played)
            : failed("Chat must open from its place and close by its own button", played),
      },
      {
        name: "panel-menu",
        watchMs: 0,
        play: async ({ browser, extraScreenshot }) => {
          const target = onADesktop() ? HUD_WORDS.settings : HUD_WORDS.menu;
          if (onADesktop()) browser.clickTab(HUD_WORDS.settings);
          else browser.tapPlace(HUD_WORDS.menu);
          const ready = await readUntil(
            () =>
              browser.read(`JSON.stringify({
                open: Boolean(document.querySelector('[aria-label="${target}"]:not(button)')),
                rows: [...document.querySelectorAll('section[aria-label="Menu"] button[aria-label]')].map((row) => row.getAttribute('aria-label')),
                places: [...document.querySelectorAll('[aria-label="Places"] button')].map((button) => button.getAttribute('aria-label')),
              })`),
            (state) => state.open && (onADesktop() || state.rows.length > 0),
            SHEET_WAIT_MS,
          );
          return { ...ready, target, shot: extraScreenshot("menu") };
        },
        verify: ({ played }) =>
          played.open &&
          (onADesktop() ||
            (played.rows.includes(HUD_WORDS.feed) &&
              played.rows.includes(HUD_WORDS.settings) &&
              played.places.includes(HUD_WORDS.research) &&
              played.places.includes(HUD_WORDS.chat)))
            ? completed(played)
            : failed("Menu or Settings must open from its control", played),
      },
      {
        name: "panel-settings",
        watchMs: 0,
        play: async ({ browser, extraScreenshot }) => {
          const isOpen = (label) =>
            browser.read(`Boolean(document.querySelector('[role="dialog"][aria-label="${label}"]'))`);
          if (!isOpen(HUD_WORDS.settings)) await openPlace(browser, HUD_WORDS.settings);
          await readUntil(() => isOpen(HUD_WORDS.settings), Boolean, SHEET_WAIT_MS);
          browser.click(wordAt("settings.graphics"));
          const ready = await readUntil(
            () =>
              browser.read(`JSON.stringify({
                qualities: [...document.querySelectorAll('[role="tablist"][aria-label="${wordAt("settings.quality")}"] [role="tab"]')]
                  .map((tab) => tab.textContent),
              })`),
            (state) => state.qualities.length > 0,
            SHEET_WAIT_MS,
          );
          const shot = extraScreenshot("settings");
          browser.run(["press", "Escape"]);
          await readUntil(() => isOpen(HUD_WORDS.settings), Boolean, SHEET_WAIT_MS);
          browser.run(["press", "Escape"]);
          return { ...ready, shot };
        },
        verify: ({ played }) =>
          played.qualities.length > 0
            ? completed(played)
            : failed("Settings must open Graphics with its Quality choices", played),
      },
    ],
  },
  "lab-translated": { game: labSpireGame("actions"), steps: TRANSLATED_PAGE_STEPS },
  "lab-hud-sheets": { game: labSpireGame("panels"), steps: HUD_SHEET_STEPS },
  "lab-share-cards": { game: labSpireGame("panels"), steps: SHARE_CARD_STEPS },
  "lab-player-page": { game: labSpireGame("panels"), steps: PLAYER_PAGE_STEPS },
  "lab-race-expired": { game: labSpireGame("race-expired"), steps: raceEndSteps("expired") },
  "lab-race-finishing": { game: labSpireGame("race-finishing-2"), steps: raceEndSteps("finishing") },
  "lab-race-finished": { game: labSpireGame("race-finished"), steps: raceEndSteps("won") },

  "lab-discovered-spire": { game: labSpireGame("discovered-spire"), steps: DISCOVERED_SPIRE_STEPS },
  "lab-oath-decline": { game: labSpireGame("oath-replace"), steps: oathDiscardSteps() },
  "lab-oath-vitriol": {
    game: labSpireGame("oath-vitriol"),
    steps: [
      ...oathPickSteps(false, "Deep").slice(0, -1),
      ...deepSitesSteps(
        HELD_SITE_POISON - nativeOathConstants.VITRIOL_TROOPS_PER_TICK,
        EVERY_DEEP_SITE.slice(0, 1),
      ).slice(3),
    ],
  },
  "lab-deep": { game: labSpireGame("deep"), steps: deepSitesSteps() },
  "lab-deep-rings-1": {
    game: labSpireGame("deep"),
    steps: deepBoardSteps("rings-1", ({ day }) => day?.size === 1, showDeepBoard),
  },
  "lab-deep-grown": {
    game: labSpireGame("deep-grown"),
    steps: deepBoardSteps("size-2", (board) => grownGatesMatch(board) && deepSiteKindsVisible(board, 2), showDeepBoard),
  },
  "lab-deep-settling": {
    game: labSpireGame("deep-settling"),
    steps: deepBoardSteps("settling", (board) => board.day?.size === 2 && board.rings.length === 13, showUnrolledSite),
  },
  "lab-deep-spire-settling": {
    game: labSpireGame("deep-spire-settling"),
    steps: [
      enterOnMap(sharedWords.layerNames[2], chooseLayerUnlessShown(sharedWords.layerNames[2])),
      ...LAB_SPIRE_STEPS.slice(1, 3),
      {
        name: "spire-deep-row-settling",
        play: pressSpire,
        watchMs: 0,
        verify: ({ played: { state } }) =>
          state.depths.some((row) => row.depth === DEEP_LAYER && row.enabled && Boolean(row.line))
            ? completed(state)
            : failed("A settling Deep must offer Enter from the Spire", state),
      },
    ],
  },
  "lab-deep-crowded": {
    game: labSpireGame("deep-crowded"),
    steps: deepBoardSteps("crowded-gate", (board) => board.occupants[1] === PICKED_ARMY && board.day?.size === 1),
  },
  "lab-no-lords": {
    game: labSpireGame("upkeep"),
    steps: [
      { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
      {
        name: "no-lords-controls",
        play: async ({ browser }) => {
          const panel = await openTheArmyPanel(browser);
          const controls = browser.read(
            `JSON.stringify([...document.querySelectorAll("button")].map(button => button.getAttribute("aria-label") ?? button.textContent.trim()).filter(label => /^(Withdraw|Deposit LORDS|LORDS )|LORDS$/.test(label)))`,
          );
          return { panel, controls };
        },
        watchMs: 0,
        verify: ({ played }) =>
          played.panel?.sheet === played.panel?.army && played.controls?.length === 0
            ? completed(played)
            : failed("Army panel missing or retired LORDS controls present", played),
      },
    ],
  },
  "lab-stores": STORES_GAME,
  "lab-actions-demolish": { game: labSpireGame("upkeep"), steps: DEMOLISH_ACTION_STEPS },
  "lab-nature-places": { game: labSpireGame("nature-places"), steps: NATURE_PLACES_STEPS },
  "lab-actions-settle": { game: LAB_SETTLE, steps: SETTLE_ACTION_STEPS },
  "lab-aspect-settle": { game: { ...labSpireGame("aspect-settle"), entersFromHome: true }, steps: ASPECT_SETTLE_STEPS },
  "lab-aspect-settle-invited": {
    game: { ...labSpireGame("aspect-settle-invited"), entersFromHome: true },
    steps: ASPECT_SETTLE_INVITED_STEPS,
  },
  "lab-actions-fight": { game: labSpireGame("fight"), steps: FIGHT_ACTION_STEPS },
  "lab-actions-fight-lost": { game: labSpireGame("fight-lost"), steps: FIGHT_LOST_STEPS },
  "lab-hud-devices": { game: labSpireGame("map-sites"), steps: HUD_DEVICE_STEPS },
  "lab-after-battle": { game: labSpireGame("after-battle"), steps: LAB_AFTER_BATTLE_STEPS },
  "lab-visit": { game: labSpireGame("visit"), steps: LAB_VISIT_STEPS, devOverlays: true },
  "lab-reenter": { game: LAB_FROM_HOME, steps: labReenterSteps() },
  "lab-cosmetics": { game: { ...labSpireGame("wonder-skin"), entersFromHome: true }, steps: labCosmeticsSteps() },
  "lab-camp-fight": { game: labSpireGame("camp-fight"), steps: LAB_CAMP_FIGHT_STEPS },
  "lab-ambush": { game: labSpireGame("ambush"), steps: LAB_AMBUSH_STEPS, devOverlays: true },
  "lab-ambush-archers": { game: labSpireGame("ambush-archers"), steps: LAB_AMBUSH_STEPS, devOverlays: true },
  "lab-ambushed-day": { game: labDayTurn("day-later-ambushed"), steps: LAB_AMBUSHED_DAY_STEPS },
  "lab-camp-far": { game: labSpireGame("camp-far"), steps: LAB_CAMP_FAR_STEPS },
  "lab-hover-zoom": { game: labSpireGame("after-battle"), steps: LAB_HOVER_ZOOM_STEPS, devOverlays: true },
  "lab-hover-zoom-pair": { game: labSpireGame("merge-loses-training"), steps: LAB_HOVER_ZOOM_STEPS, devOverlays: true },
  "lab-high-ground": { game: labSpireGame("high-ground"), steps: LAB_HIGH_GROUND_STEPS, devOverlays: true },
  "lab-day-turn": { game: labDayTurn("day-turn"), steps: labDayTurnSteps(RECORDED_DAY_2) },
  "lab-day-later": { game: labDayTurn("day-later"), steps: labDayTurnSteps(RECORDED_DAY_2) },
  "lab-day-turn-slow": { game: labDayTurn("day-turn-slow"), steps: labDayTurnSteps(RECORDED_DAY_2) },
  "lab-day-later-short": { game: labDayTurn("day-later-short"), steps: labDayTurnSteps(DAY_2_OUT_OF_REACH) },
  "lab-painted-buildings": {
    game: { ...LAB_SPIRE, lab: "painted-buildings" },
    steps: [
      { name: "painted-map", watchMs: 10_000, verify: inScene("map") },
      { name: "painted-board", play: goTo("Realm", "hex"), watchMs: 10_000, verify: inScene("hex") },
      { name: "return-to-map", play: goTo("Map", "map"), watchMs: 3_000, verify: inScene("map") },
    ],
  },
  "lab-realm-height": {
    game: { ...LAB_SPIRE, lab: "realm-height" },
    steps: [realmHeightStep],
    devOverlays: true,
  },
  "lab-day-turn-asleep": { game: labDayTurn("day-turn-asleep"), steps: labDayTurnAsleepSteps() },
  "lab-day-later-quiet": { game: labDayTurn("day-later-quiet"), steps: labDayLaterNoSummarySteps },
  "lab-day-later-played-on": { game: labDayTurn("day-later-played-on"), steps: labDayLaterNoSummarySteps },
  "lab-season-opens": { game: labDayTurn("season-opens"), steps: LAB_SEASON_OPENS_STEPS },
  entry: { game: FRONTIER, steps: entrySteps() },
  "lab-entry": { game: { ...LAB_SPIRE, lab: "painted-buildings" }, steps: entrySteps("painted-buildings") },
  "lab-realm-load": { game: { ...LAB_SPIRE, lab: "painted-buildings" }, steps: realmLoadSteps("painted-buildings") },
  "blitz-realm-load": { game: BLITZ, steps: realmLoadSteps() },
  "still-map": { game: FRONTIER, steps: stillMapSteps(FRONTIER_MAP) },
  "lab-still-map": { game: { ...LAB_SPIRE, lab: "painted-buildings" }, steps: stillMapSteps(FRONTIER_MAP) },
  "still-map-frozen-sun": { game: FRONTIER, steps: frozenSunStillMapSteps(FRONTIER_MAP), devOverlays: true },
  "blitz-still-map": { game: BLITZ, steps: stillMapSteps(BLITZ_MAP) },
  "blitz-still-map-frozen-sun": { game: BLITZ, steps: frozenSunStillMapSteps(BLITZ_MAP), devOverlays: true },
  "perf-session": { game: FRONTIER, steps: perfSessionSteps(LIVE_SESSION_MOVES) },
  "player-perf-session": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: [...firstEntrySteps(), ...perfSessionSteps(PLAYER_SESSION_MOVES)],
  },
  "player-reloads": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: [...firstEntrySteps(), ...reloadsInARow()],
  },
  "player-memory-session": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: [...firstEntrySteps(), ...memorySessionSteps(PLAYER_SESSION_MOVES)],
  },
  "cosmetics-equip": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: cosmeticsEquipSteps(),
  },
  "lab-perf-session": {
    game: { ...LAB_SPIRE, lab: "painted-buildings" },
    steps: perfSessionSteps(GAME_SESSION_MOVES, "painted-buildings"),
  },
  "biomes-lab-perf": { game: { page: "/lab/biomes?armies=1&beasts=1&structures=1" }, steps: LAB_PAGE_PERF_STEPS },
  "reload-watch": { game: FRONTIER, steps: reloadWatchSteps(LIVE_SESSION_MOVES) },
  resume: {
    game: FRONTIER,
    steps: resumeSteps([
      { name: "hidden-5min", asleep: false, ms: 5 * 60_000 },
      { name: "asleep-5min", asleep: true, ms: 5 * 60_000 },
      { name: "asleep-30min", asleep: true, ms: 30 * 60_000 },
    ]),
  },
  "resume-idle": { game: FRONTIER, steps: resumeSteps(IDLE_AWAYS) },
  "resume-idle-player": {
    game: FRONTIER,
    steps: [
      ENTER_ON_MAP,
      ...IDLE_AWAYS.flatMap((away) => [
        ...awaySteps(away),
        { name: `select-army-${away.name}`, play: selectTheReadiestArmy, watchMs: 3_000, verify: armySelected },
        { name: `explore-${away.name}`, play: exploreBesideArmy, watchMs: 6_000, verify: explored },
      ]),
    ],
  },
  "resume-long": { game: FRONTIER, steps: resumeSteps([{ name: "asleep-2h", asleep: true, ms: 120 * 60_000 }]) },
  "other-tab": {
    game: FRONTIER,
    steps: resumeSteps([
      { name: "other-tab-10min", asleep: false, ms: 10 * 60_000, elsewhere: OTHER_DEVICE_MOVES, inAnotherTab: true },
    ]),
  },
  "other-device": {
    game: FRONTIER,
    steps: resumeSteps([
      { name: "hidden-10min", asleep: false, ms: 10 * 60_000, elsewhere: OTHER_DEVICE_MOVES },
      { name: "asleep-30min", asleep: true, ms: 30 * 60_000, elsewhere: OTHER_DEVICE_MOVES },
    ]),
  },
  "lab-reload-watch": { game: { ...LAB_SPIRE, lab: "painted-buildings" }, steps: reloadWatchSteps(GAME_SESSION_MOVES) },
};
