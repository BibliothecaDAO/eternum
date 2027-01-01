import { faultInThePicture } from "../drawn-place.mjs";
import { balanceChange, troopChange } from "../lab-answers.mjs";
import {
  aspectName,
  ASPECT_KNIGHT_SKINS,
  GIFT_ARCHER_SKIN,
  sharedWords,
  BEASTS,
  dailyQuests,
  formatExact,
  formatPoints,
  formatShort,
  layerName,
  TroopType,
  ResourcesIds,
  RESOURCE_PRECISION,
  resourceName,
  questLine,
  VEIL_BOSSES,
} from "@bibliothecadao/types";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json" with { type: "json" };
import siteArmy from "../../../src/ui/features/frontier/sites/site-army.json" with { type: "json" };
import PHONE_GRAPHICS_BUDGET from "../../../src/three/phone-graphics-budget.json" with { type: "json" };
import { REVEALED_TILE_CHANGE_MIN, blocked, completed, failed } from "../evidence.mjs";
import { readUntil, readUntilStill, watchFor } from "../wait.mjs";
import { wordAt, wordTemplateAt } from "../../words-table.mjs";
import { openAchievements, touchAt, VIEWPORT } from "../browser-session.mjs";
import { untilClicked } from "../wallet-sheet.mjs";
import { inThePlace, ENTRY_BUTTON, findGameEntry, linkSaying } from "../player-entry.mjs";
import { boxOfFace, labelCount, labelFace, labelFaces, LABELS_LAYER, tileOfFace } from "../map-labels.mjs";
import { FIGHT_PLACES, OFFERED_FIGHT, visibleFightCounts } from "../offered-fight.mjs";
import { againstTheirThings, PLATES_EXPRESSION } from "../plates.mjs";
import { judgeHudLayout, MAP_LEAST_SHARE } from "../hud-layout.mjs";
import {
  ARMY_BAR,
  ACROSS_THE_PHONE_PX,
  ARMY_SHEET,
  ARMY_SHEET_NAME,
  ARMY_TILES,
  ASPECT_CHOICES,
  armyOffers,
  askedForAnAspect,
  CLOSEST_CAMERA_DISTANCE,
  CLOSEST_DISTANCE_TOLERANCE,
  ESCAPES_TO_DESELECT,
  FARTHEST_CAMERA_DISTANCE,
  FRAMED_WITHIN_HEXES,
  HOVER_POLL_MS,
  HOVER_WAIT_MS,
  HUD_SHEETS,
  HUD_WORDS,
  chatFold,
  hasPlaceMenu,
  openTools,
  LAB_CHAIN_LENGTH,
  LAB_SPIRE_STEPS,
  MERGE_CONFIRM_BUTTON,
  MERGE_STATE,
  MERGE_WAIT_MS,
  NEIGHBOUR_RING,
  PICKED_ARMY,
  PICKED_IN_ROW,
  PLAYABLE_WAIT_MS,
  POINTER_PARKED,
  SCENE_WAIT_MS,
  SHEET_NAME,
  SHEET_WAIT_MS,
  SKIN_WAIT_MS,
  SPIRE_WAIT_MS,
  TILE_BELOW_TOKEN_PX,
  VEIL,
  ZOOM_IN_NOTCHES,
  ZOOM_WAIT_MS,
  armyDeployed,
  armyOnScreen,
  armyEntered,
  arrives,
  attackFromTheSiteCard,
  battleTargetSteps,
  buttonLabelled,
  buttonNamed,
  chooseAspect,
  chooseLayer,
  claimTheDailyQuest,
  clickToResultStep,
  deployFromTheDock,
  enterLayer,
  exactly,
  goTo,
  hexesApart,
  hudParts,
  hudPartsAtRest,
  hudWithANewPart,
  enterOnMap,
  inScene,
  isIn,
  labSpireGame,
  mergeCardOpen,
  offeredDeploy,
  offersItsKnightsOut,
  onADesktop,
  onTheOpenMap,
  onTheRealmsOwnMap,
  ORDER_LINE,
  openDailyQuest,
  openTheBuildSheet,
  openPlace,
  openTheArmyPanel,
  openTheMerge,
  opensAPartBeyond,
  panInto,
  panned,
  panWithKeys,
  parkThePointer,
  pickTheSpireArmy,
  playFromHome,
  pressOnceDrawn,
  readTheArmysWayDown,
  readTheSpireCard,
  regionCentre,
  regionOf,
  sameHex,
  skipTheTutorial,
  spireArmyPicked,
  spireCardOffers,
  spireToThe,
  visitFromTheBoard,
  waitFor,
  zoomCloser,
  zoomTheMap,
  readArmyStep,
  explored,
  exploreBesideArmy,
  meanViewChange,
  tileRegion,
} from "./shared.mjs";
import { panToHex } from "./lab-deep.mjs";
import { follow, goHome, openFromHome } from "./home-doors.mjs";
import { shopShelfStep } from "./shop-shelf.mjs";
import { roundTripsStep } from "./round-trips.mjs";
import { shortPageStep } from "./short-page.mjs";

const HOLLOW = layerName(2);

const SEASON_QUESTS = release.definition.economy.quests.Some;

const QUEST_LABOR_GRANT = String(BigInt(SEASON_QUESTS.labor) * BigInt(RESOURCE_PRECISION));

const QUEST_ESSENCE_GRANT = String(BigInt(SEASON_QUESTS.essence) * BigInt(RESOURCE_PRECISION));

const T2_KNIGHT_STAMINA_MAX = release.definition.rules.troop_stamina_config.stamina_knight_max * 1.2;

export const RELIC_FORECAST_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "activate-relics-and-read-forecast",
    watchMs: 0,
    play: async (context) => {
      const { browser, extraScreenshot } = context;
      await pickTheSpireArmy({ browser });
      const before = await openTheCampsCardUntil(showsBothSides)({
        ...context,
        extraScreenshot: (name) => extraScreenshot(`before-${name}`),
      });
      const beforeText = browser.read(`JSON.stringify(document.querySelector('[data-kit-sheet]')?.textContent ?? '')`);
      browser.press("Escape");
      await openTheArmyPanel(browser);
      const relics = [
        `${sharedWords.tier[1]} ${sharedWords.armyRelicKindNames.Blade}`,
        `${sharedWords.tier[0]} ${sharedWords.armyRelicKindNames.Ward}`,
      ];
      const activate = wordAt("relic.switchOn");
      for (const [index, name] of relics.entries()) {
        browser.run(["find", "role", "tab", "click", "--name", name]);
        browser.run(["find", "role", "button", "click", "--name", `${activate} ${name}`]);
        await readUntil(
          () => browser.read(`window.__labChain?.sent.filter(row => row.command.kind === 'ApplyRelic').length ?? 0`),
          (count) => count === index + 1,
          MERGE_WAIT_MS,
        );
        await readUntil(
          () => browser.read(`Boolean(document.querySelector('[data-relic-slot][aria-selected="true"][data-active]'))`),
          Boolean,
          MERGE_WAIT_MS,
        );
        await extraScreenshot(`relic-${index + 1}`);
      }
      browser.press("Escape");
      const after = await openTheCampsCardUntil(showsBothSides)({
        ...context,
        extraScreenshot: (name) => extraScreenshot(`after-${name}`),
      });
      return {
        before: before.after,
        after: after.after,
        beforeText,
        afterText: browser.read(`JSON.stringify(document.querySelector('[data-kit-sheet]')?.textContent ?? '')`),
        sent: browser.read(`window.__labChain?.sent.filter(row => row.command.kind === 'ApplyRelic') ?? []`),
      };
    },
    verify: ({ played }) => {
      const effects = played.sent
        .flatMap((row) => row.answered ?? [])
        .filter((row) => row.model === "ArmyRelicEffect")
        .map((row) => row.value);
      return played.before.fight.sides.length === 2 &&
        played.after.fight.sides.length === 2 &&
        JSON.stringify(played.before.fight.sides) !== JSON.stringify(played.after.fight.sides) &&
        effects.some((effect) => effect.kind === "Blade" && effect.rank === 2) &&
        effects.some((effect) => effect.kind === "Ward" && effect.rank === 1)
        ? completed(played)
        : failed("switching on Blade and Ward must change the forecast and record both active effects", played);
    },
  },
];

export const BATTLE_TARGET_STEPS = battleTargetSteps(attackFromTheSiteCard, "Map");

export const SCOUT_DEPLOY_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  clickToResultStep(
    "deploy-scouts",
    "CreateExplorer",
    (context) => deployFromTheDock(context, 400, sharedWords.frontierTroopNames[TroopType.Paladin].other),
    scoutsDeployed,
  ),
];

export const TOWN_DEPLOY_STEPS = [
  { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
  clickToResultStep(
    "deploy-archers",
    "CreateExplorer",
    (context) => deployFromTheDock(context, 400, sharedWords.frontierTroopNames[TroopType.Archer].other),
    archersDeployed,
  ),
  readArmyStep(2, { slots: 3, stamina: ARMY_BAR }),
];

const DEPLOYED = 400n * BigInt(RESOURCE_PRECISION);

function scoutsDeployed(context) {
  return troopDeployment(context, "Paladin", ResourcesIds.Paladin, 800n * BigInt(RESOURCE_PRECISION));
}

function archersDeployed(context) {
  return troopDeployment(context, "Archer", ResourcesIds.Archer, 760n * BigInt(RESOURCE_PRECISION));
}

function troopDeployment(context, category, resource, wheat) {
  const answer = (context.actionLatency.chainAnswers ?? []).filter(({ kind }) => kind === "CreateExplorer").at(-1);
  if (!answer) return undefined;
  const army = answer.answered.find(({ model }) => model === "ExplorerTroops")?.value;
  if (
    army?.troops.category !== category ||
    BigInt(army.troops.count) !== DEPLOYED ||
    balanceChange(answer, resource) !== -DEPLOYED ||
    balanceChange(answer, ResourcesIds.Wheat) !== -wheat ||
    balanceChange(answer, ResourcesIds.Knight) !== undefined
  )
    throw new Error("Deployment changed the wrong troops or price");
  return armyDeployed(context);
}

const ASPECT_SETTLES = `JSON.stringify((window.__labChain?.sent ?? [])
  .filter(({ command }) => command.kind === "SettleSeason")
  .map(({ command }) => command.span.slice(1).map((felt) => BigInt(felt).toString())))`;

const FOUNDED_ASPECTS = `JSON.stringify((window.__labChain?.sent ?? [])
  .filter(({ command }) => command.kind === "SettleSeason")
  .map(({ answered }) => Number((answered ?? []).find(({ model }) => model === "HomeAspect")?.value?.aspect)))`;

const INVITED_BY = wordTemplateAt("aspectStep.invitedBy", ["Linden"]);

export const ASPECT_SETTLE_INVITED_STEPS = [
  {
    name: "found-from-the-invite",
    watchMs: 0,
    play: async ({ browser, owner, extraScreenshot }) => {
      await playFromHome({ browser, owner });
      const choices = await readUntil(() => browser.read(ASPECT_CHOICES), askedForAnAspect, PLAYABLE_WAIT_MS);
      const invited = browser.read(`JSON.stringify(document.body.textContent.includes(${JSON.stringify(INVITED_BY)}))`);
      extraScreenshot("invited-aspect-step");
      const order = await chooseAspect(browser, aspectName(2));
      const settles = await readUntil(
        () => browser.read(ASPECT_SETTLES),
        (signed) => signed.length > 0,
        PLAYABLE_WAIT_MS,
      );
      const founded = await readUntil(
        () => browser.read(FOUNDED_ASPECTS),
        (joined) => joined.length > 0 && joined.every(Number.isFinite),
        PLAYABLE_WAIT_MS,
      );
      return { choices, invited, order, settles, founded };
    },
    verify: ({ played }) =>
      JSON.stringify(played.choices.map(({ name }) => name)) === JSON.stringify([2, 1, 3, 4].map(aspectName)) &&
      played.invited &&
      JSON.stringify(played.settles) === JSON.stringify([["1", "0", played.order.order]]) &&
      JSON.stringify(played.founded) === JSON.stringify([2])
        ? completed(played)
        : failed("The invited player must meet Luminary first, their friend named, and found in its Order", played),
  },
];

export const ASPECT_SETTLE_STEPS = [
  {
    name: "found-in-chosen-aspect",
    play: async ({ browser, owner, extraScreenshot, devTools }) => {
      await findGameEntry(browser, owner, SHEET_WAIT_MS * 6, LAB_FROM_HOME);
      const equipped = await equipCastle(browser, "base", wordAt("cosmetics.equip"), '[data-skin="base"]');
      extraScreenshot("base-before-founding");
      if (!equipped.worn) return { equipped };
      await goHome(browser);
      await playFromHome({ browser, owner });
      const choices = await readUntil(() => browser.read(ASPECT_CHOICES), askedForAnAspect, PLAYABLE_WAIT_MS);
      const sent = browser.read(ASPECT_SETTLES).length;
      const choosing = extraScreenshot("aspect-choice");
      if (sent !== 0 || !askedForAnAspect(choices)) return { choices, sent, choosing };
      const order = await chooseAspect(browser, "Havoc");
      const opensOnRealm = await waitFor(browser, (seen) => isIn(seen, "Realm", "hex"), PLAYABLE_WAIT_MS);
      const founded = browser.read(`JSON.stringify(
        (window.__labChain?.sent ?? []).filter(({command}) => command.kind === "SettleSeason")
      )`);
      await devTools.send("Runtime.evaluate", {
        expression: "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))",
        awaitPromise: true,
        returnByValue: true,
      });
      extraScreenshot("starting-home");
      await goTo("Map", "map")({ browser });
      const deploy = await offeredDeploy(browser);
      extraScreenshot("deploy-offered");
      const appearance = await readUntil(
        () => browser.read(REALM_APPEARANCE),
        (shown) => shown.model === "base" && shown.mark?.startsWith("realm-"),
        SKIN_WAIT_MS,
      );
      return { equipped, choices, sent, choosing, order, opensOnRealm, founded, deploy, appearance };
    },
    watchMs: 0,
    verify: ({ played, seen }) => {
      const [founded] = played.founded ?? [];
      const home = founded?.answered.find(({ model }) => model === "HomeAspect")?.value;
      const members = founded?.answered.find(({ model }) => model === "AspectMembers")?.value;
      return played.equipped?.worn &&
        played.sent === 0 &&
        askedForAnAspect(played.choices) &&
        played.opensOnRealm &&
        played.appearance?.model === "base" &&
        played.appearance.mark?.startsWith("realm-") &&
        played.founded?.length === 1 &&
        founded.command.span.slice(1).map(Number).join(",") === `1,0,${played.order?.order}` &&
        Number(home?.home) === 7 &&
        Number(home?.aspect) === 3 &&
        Number(members?.aspect) === 3 &&
        Number(members?.members) === 1 &&
        holdsItsKnightsAtHome(played) &&
        offersItsKnightsOut(played.deploy) &&
        seen.playable &&
        isIn(seen, "Map", "map")
        ? completed(played)
        : failed(
            "The Order chosen inside Havoc must found the home in its Aspect, open its Realm, then its map to deploy",
            played,
          );
    },
  },
];

function holdsItsKnightsAtHome(played) {
  const [founded] = played.founded ?? [];
  const rows = founded?.answered ?? [];
  return (
    !rows.some(({ model }) => ["ExplorerTroops", "RealmSlot", "ArmyDay"].includes(model)) &&
    release.definition.settlement.realms.resources.every(
      ({ resource_type, amount }) => balanceChange(founded, Number(resource_type)) === BigInt(amount),
    ) &&
    balanceChange(founded, ResourcesIds.Essence) === 0n
  );
}

export const DAILY_QUEST_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "collect-daily-quest",
    play: async ({ browser, extraScreenshot }) => {
      const claim = await claimTheDailyQuest({ browser, extraScreenshot });
      if (!claim.ready?.collect) return claim;
      const grants = browser.read(
        `JSON.stringify((window.__labChain?.sent ?? []).filter(({command}) => command.kind === 'ClaimDailyQuest'))`,
      );
      const cart = claim.collected && (await openTheCart({ browser, extraScreenshot })).state;
      return { ...claim, grants, cart };
    },
    watchMs: 0,
    verify: ({ played }) => {
      const [sent] = played.grants ?? [];
      const receipt = sent?.answered.find(({ model }) => model === "LaborGrant")?.value;
      const balances = sent?.answered.filter(({ model }) => model === "ResourceBalance") ?? [];
      const waiting = sent?.answered.find(({ model }) => model === "RealmCart")?.value;
      const stored = 100n * BigInt(RESOURCE_PRECISION);
      const excess = BigInt(QUEST_LABOR_GRANT) - stored;
      return played.ready?.collect &&
        played.collected &&
        played.grants?.length === 1 &&
        Number(sent.command.fields.home) === 7 &&
        Number(sent.command.fields.day) === 0 &&
        Number(receipt?.home) === 7 &&
        Number(receipt?.day) === 0 &&
        receipt?.amount === QUEST_LABOR_GRANT &&
        receipt?.essence === QUEST_ESSENCE_GRANT &&
        balances.length === 2 &&
        balanceChange(sent, ResourcesIds.Labor) === stored &&
        waiting?.labor === String(excess) &&
        played.cart?.sheet === CART &&
        played.cart.text.includes(formatExact(Number(excess) / RESOURCE_PRECISION)) &&
        balanceChange(sent, ResourcesIds.Essence) === BigInt(receipt.essence)
        ? completed(played)
        : failed("Claim must send the exact home/day and display its confirmed reward receipt", played);
    },
  },
];

const runningQuestSteps = (quest) => {
  const line = questLine(
    quest,
    SEASON_QUESTS.base_counts[(quest.id * SEASON_QUESTS.base_counts.length) / dailyQuests.length],
  );
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
    {
      name: "read-daily-quest",
      play: async ({ browser }) => {
        await openDailyQuest(browser);
        return readUntil(
          () =>
            browser.read(`JSON.stringify((() => {
          const panel = document.querySelector('[data-daily-quest]');
          return {
            line: panel?.querySelector('[data-quest-objective]')?.textContent ?? null,
            detail: panel?.querySelector('[data-quest-detail]')?.textContent ?? null,
            claim: [...(panel?.querySelectorAll('button') ?? [])].some((button) => button.textContent === ${JSON.stringify(wordAt("dayBanner.claim"))}),
          };
        })())`),
          (value) => value.line !== null,
          PLAYABLE_WAIT_MS,
        );
      },
      watchMs: 0,
      verify: ({ played }) =>
        played?.line === line && !played.claim
          ? completed(played)
          : failed(`The running quest must read "${line}" and offer no Claim`, played),
    },
  ];
};

export const DAILY_QUEST_SETS = Object.fromEntries(
  dailyQuests.flatMap((quest) => {
    const game = `quest-${quest.name.toLowerCase()}`;
    return [
      [`lab-${game}`, { game: labSpireGame(game), steps: runningQuestSteps(quest) }],
      [`lab-${game}-done`, { game: labSpireGame(`${game}-done`), steps: DAILY_QUEST_STEPS }],
    ];
  }),
);

export function staminaEffectSteps(wind) {
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
    {
      name: "effect-refill",
      play: async ({ browser }) => {
        const panel = await openTheArmyPanel(browser);
        const reading = await readUntil(
          () => readArmyStamina(browser),
          (state) => state.visible,
          SHEET_WAIT_MS,
        );
        return { panel, reading };
      },
      watchMs: 0,
      verify: ({ played }) => {
        const { reading } = played;
        const minimum = wind ? 65 : 55;
        return reading.visible &&
          reading.current >= minimum &&
          reading.current < minimum + 10 &&
          reading.maximum === T2_KNIGHT_STAMINA_MAX &&
          reading.refills
          ? completed(played)
          : failed("Army bar and refill time must reflect the recorded stamina effects", played);
      },
    },
  ];
}

function readArmyStamina(browser) {
  return browser.read(`(() => {
    const sheet = document.querySelector(${JSON.stringify(ARMY_SHEET)});
    const line = sheet?.querySelector('[data-stamina-line]');
    const meter = line?.querySelector('[role="meter"][aria-label="stamina"]');
    const rect = line?.getBoundingClientRect();
    return { current: Number(meter?.getAttribute('aria-valuenow')), maximum: Number(meter?.getAttribute('aria-valuemax')),
      refills: Boolean(sheet?.textContent.includes(${JSON.stringify(wordAt("fullIn"))})),
      visible: Boolean(rect && rect.width && rect.height && rect.top >= 0 && rect.bottom <= innerHeight) };
  })()`);
}

export const DISCOVERED_SPIRE_STEPS = [
  enterOnMap(VEIL),
  LAB_SPIRE_STEPS[1],
  { name: "way-down", play: readTheArmysWayDown, watchMs: 0, verify: armyOffers(HOLLOW) },
  {
    name: "enter-next-layer",
    play: enterLayer(HOLLOW),
    watchMs: 0,
    verify: armyEntered(2),
  },
];

const SHARE_CARDS_PAGE = "/lab/app/home/share/cards";

const SHARE_CARD_FAULTS =
  "document.fonts.ready.then(() => window.__shareCardFaults()).then((cards) => JSON.stringify(cards))";

async function readShareCardFaults({ browser, extraScreenshot }) {
  const game = browser.read("JSON.stringify(location.href)");
  browser.run(["open", `${new URL(game).origin}${SHARE_CARDS_PAGE}`]);
  const offered = await readUntil(
    () => browser.read("JSON.stringify(Boolean(window.__shareCardFaults))"),
    Boolean,
    PLAYABLE_WAIT_MS,
  );
  const cards = offered ? browser.read(SHARE_CARD_FAULTS) : null;
  extraScreenshot("share-cards");
  browser.run(["open", game]);
  await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
  return { cards, faulty: (cards ?? []).filter(({ faults }) => faults.length > 0) };
}

export const SHARE_CARD_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "share-cards",
    play: readShareCardFaults,
    watchMs: 0,
    verify: ({ played }) => {
      if (!played.cards?.length) return failed("the share cards page laid out no card", played);
      if (played.faulty.length > 0)
        return failed(
          `text spills or is drawn over other text on ${played.faulty.map(({ card }) => card).join(", ")}`,
          played,
        );
      return completed(played);
    },
  },
];

const LAB_SEASON_BOARD = "/lab/app/season-running/season?field=20";

const RIVAL_ROW = inThePlace("[data-roster] li:not([data-own]) button");

const PLAYER_KEY_PATH = /^\/p\/(?!0x)[0-9a-z]{1,49}$/;

const RIVAL_ROW_CENTRE = `JSON.stringify((() => {
  const row = document.querySelector(${JSON.stringify(RIVAL_ROW)});
  if (!row || row.querySelector("[aria-busy]")) return null;
  row.focus();
  const box = row.getBoundingClientRect();
  const settled = Math.abs(box.y - (window.__rivalRowAt ?? Infinity)) < 1;
  window.__rivalRowAt = box.y;
  if (!settled) return null;
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), text: row.textContent };
})())`;

const PLAYER_PAGE_SHOWN = `JSON.stringify((() => {
  const name = document.querySelector("[data-player-name]")?.textContent.trim();
  const open = location.pathname.startsWith("/p/") && !document.querySelector('[data-message="lost"]');
  return open && name ? { path: location.pathname, name } : null;
})())`;

async function openARivalsPage({ browser, extraScreenshot }) {
  const game = browser.read("JSON.stringify(location.href)");
  browser.run(["open", `${new URL(game).origin}${LAB_SEASON_BOARD}`]);
  await readUntil(
    () => browser.read(`Boolean(document.querySelector("[data-season-race]"))`),
    Boolean,
    PLAYABLE_WAIT_MS,
  );
  browser.click(wordAt("season.gloryLeaderboard"));
  await readUntil(
    () => browser.read(`Boolean(document.querySelector(${JSON.stringify(RIVAL_ROW)}))`),
    Boolean,
    PLAYABLE_WAIT_MS,
  );
  const board = extraScreenshot("season-board");
  const row = await readUntil(() => browser.read(RIVAL_ROW_CENTRE), Boolean, PLAYABLE_WAIT_MS);
  if (row) browser.run(["batch", `mouse move ${row.x} ${row.y}`, "mouse down", "mouse up"]);
  const page = row ? await readUntil(() => browser.read(PLAYER_PAGE_SHOWN), Boolean, PLAYABLE_WAIT_MS) : null;
  const path = browser.read("JSON.stringify(location.pathname)");
  const shot = extraScreenshot("player-page");
  browser.run(["open", game]);
  await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
  return { row: row?.text ?? null, page, path, board, shot };
}

export const PLAYER_PAGE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "player-page",
    play: openARivalsPage,
    watchMs: 0,
    verify: ({ played }) => {
      if (!played.row) return failed("the Season board drew no rival's row", played);
      if (!played.page) return failed("a rival's row opened no player's page", played);
      if (!played.row.includes(played.page.name))
        return failed(`the player's page names ${played.page.name}, not the player on the row`, played);
      if (!PLAYER_KEY_PATH.test(played.path))
        return failed(`the player's page address ${played.path} is not a base-36 key short of an address`, played);
      return completed(played);
    },
  },
];

async function openSeasonFold(browser, title) {
  const selector = inThePlace("button[aria-expanded]");
  const centre = `JSON.stringify((() => {
    const buttons = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const button = buttons.find((node) => node.textContent.trim().startsWith(${JSON.stringify(title)}));
    if (!button) return null;
    const box = button.getBoundingClientRect();
    return [Math.round(box.x + box.width / 2 - innerWidth / 2), Math.round(box.y + box.height / 2 - innerHeight / 2)];
  })())`;
  const point = await readUntil(() => browser.read(centre), Boolean, PLAYABLE_WAIT_MS);
  if (!point) throw new Error(`No Season row for ${title}`);
  browser.tap(point);
}

const personalProgress = (text) => text.includes(`4.2${wordAt("recap.heightAdded")}`);

export const seasonProgressStep = {
  name: "season-personal-progress",
  watchMs: 0,
  play: async ({ browser, extraScreenshot }) => {
    const game = browser.read("JSON.stringify(location.href)");
    browser.run(["open", `${new URL(game).origin}/lab/app/season-over/results/0x5245414c4d53-3`]);
    const goal = release.definition.economy.race_goal.height;
    const winner = inThePlace(`[data-aspect-id][data-height="${goal}"]`);
    const finished = await readUntil(
      () =>
        browser.read(`Boolean(document.querySelector(${JSON.stringify(winner)})) &&
          getComputedStyle(document.getElementById("boot-shell")).visibility === "hidden"`),
      Boolean,
      PLAYABLE_WAIT_MS,
    );
    if (!finished) throw new Error("The winning Faction did not reach the race goal");
    extraScreenshot("season-factions");
    await openSeasonFold(browser, wordAt("recap.season"));
    const text = await readUntil(
      () => browser.read(`JSON.stringify(document.querySelector('[data-result="read"]')?.textContent ?? "")`),
      personalProgress,
      PLAYABLE_WAIT_MS,
    );
    extraScreenshot("season-personal-progress");
    browser.run(["open", game]);
    await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
    return { text };
  },
  verify: ({ played }) =>
    personalProgress(played.text) ? completed(played) : failed("Season results lost the fractional Progress", played),
};

const openTheRealmsBuildSheet = async (browser) => {
  await goTo("Realm", "hex")({ browser });
  await openTheBuildSheet(browser);
};

export const HUD_SHEET_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  ...[["build", openTheRealmsBuildSheet], ...HUD_SHEETS].map(([name, open]) => ({
    name: `sheet-${name}`,
    watchMs: 0,
    play: async ({ browser, extraScreenshot }) => {
      browser.press("Escape");
      const before = await hudPartsAtRest(browser);
      await open(browser);
      return { before, layout: await hudWithANewPart(browser, before), shot: extraScreenshot(name) };
    },
    verify: ({ played }) =>
      opensAPartBeyond(played.before)(played.layout)
        ? judgeHudLayout(played.layout)
        : failed(`the ${name} sheet did not open`, played),
  })),
];

export const HUD_DEVICE_STEPS = [
  { name: "map", watchMs: 3_000, verify: verifyUncoveredMap },
  { name: "taps-at-rest", play: tapTheCornersAndTheMiddle, watchMs: 0, verify: everyTapReachedTheMap },
  {
    name: "army",
    play: pickTheSpireArmy,
    watchMs: 1_500,
    verify: (context) => (context.played.army ? mapShareRead(context) : blocked("no army picked", context.played)),
  },
  {
    name: "army-panel",
    play: async ({ browser }) => ({ panel: await openThePickedArmysPanel(browser) }),
    watchMs: 0,
    verify: (context) => (context.played.panel ? mapShareRead(context) : blocked("no army panel", context.played)),
  },
  {
    name: "site-card",
    play: ({ browser }) => openASiteCard(browser),
    watchMs: 0,
    verify: (context) => (context.played.card ? mapShareRead(context) : blocked("no site card", context.played)),
  },
  {
    name: "chat",
    play: writeInChat,
    watchMs: 0,
    verify: (context) => {
      const { played } = context;
      if (!played.opened) return failed("Chat did not open from its place", played);
      if (played.written !== CHAT_LINE) return failed(`the field holds "${played.written}"`, played);
      return onADesktop() ? mapShareRead(context) : completed(played);
    },
  },
  {
    name: "close-chat",
    play: closeChat,
    watchMs: 0,
    verify: (context) =>
      context.played.closed
        ? verifyUncoveredMap(context)
        : failed("Chat did not close by its own control", context.played),
  },
  {
    name: "menu",
    play: async ({ browser }) => {
      const before = hudParts(browser.hudLayout());
      openTools(browser);
      await hudWithANewPart(browser, before);
    },
    watchMs: 0,
    verify: mapShareRead,
  },
  {
    name: "taps-after-closing",
    play: async (context) => {
      if (hasPlaceMenu(context.browser)) context.browser.tapPlace(HUD_WORDS.menu);
      else context.browser.press("Escape");
      await hudPartsAtRest(context.browser);
      return tapTheCornersAndTheMiddle(context);
    },
    watchMs: 0,
    verify: everyTapReachedTheMap,
  },
];

const CORNER_REACH = 0.35;
const TAP_REGIONS = { "top left": [0, 0], "top right": [1, 0], "bottom left": [0, 1], "bottom right": [1, 1] };

const outermostMapPoint = ([right, low]) => `JSON.stringify((() => {
  const canvas = document.getElementById("main-canvas");
  const near = [];
  for (let y = 12; y < innerHeight * ${CORNER_REACH}; y += 12)
    for (let x = 12; x < innerWidth * ${CORNER_REACH}; x += 12) near.push([x, y]);
  near.sort((a, b) => a[0] / innerWidth + a[1] / innerHeight - b[0] / innerWidth - b[1] / innerHeight);
  const covers = new Set();
  for (const [x, y] of near) {
    const at = [${right} ? innerWidth - x : x, ${low} ? innerHeight - y : y];
    const top = document.elementFromPoint(at[0], at[1]);
    if (top === canvas) return { at, covers: [...covers] };
    covers.add(top?.cloneNode(false).outerHTML.slice(0, 200) ?? "nothing");
  }
  return { at: null, covers: [...covers] };
})())`;

const HEAR_THE_NEXT_TAP = `(() => {
  window.__tapHeardBy = null;
  addEventListener("pointerup", (event) => { window.__tapHeardBy = event.target.id || event.target.outerHTML.slice(0, 160); }, { capture: true, once: true });
  return true;
})()`;

async function tapTheCornersAndTheMiddle({ browser, extraScreenshot }) {
  const taps = [];
  const middle = [0, Math.round(-VIEWPORT.height * 0.05)];
  for (const [region, corner] of [...Object.entries(TAP_REGIONS), ["middle", null]]) {
    for (let i = 0; i < 3; i += 1) browser.press("Escape");
    const { at, covers } = corner ? browser.read(outermostMapPoint(corner)) : { at: null, covers: [] };
    if (corner && !at) {
      taps.push({ region, at, covers });
      continue;
    }
    browser.read(HEAR_THE_NEXT_TAP);
    browser.tap(corner ? [at[0] - VIEWPORT.width / 2, at[1] - VIEWPORT.height / 2] : middle);
    const heardBy = await readUntil(() => browser.read("JSON.stringify(window.__tapHeardBy)"), Boolean, SHEET_WAIT_MS);
    const hex = browser.read("JSON.stringify(window.__eternumMapSelection?.hex ?? null)");
    taps.push({ region, at, covers, heardBy, hex });
  }
  for (let i = 0; i < 3; i += 1) browser.press("Escape");
  return { taps, shot: extraScreenshot("taps") };
}

function everyTapReachedTheMap({ played }) {
  const lost = played.taps.filter(({ heardBy }) => heardBy !== "main-canvas");
  if (lost.length > 0) return failed(`the map did not hear a tap at its ${lost.map(({ region }) => region)}`, played);
  return completed(played);
}

async function verifyUncoveredMap({ played, mapShare }) {
  const share = await readUntil(mapShare, (reading) => reading?.map > 0, SHEET_WAIT_MS);
  return checkMapShare(played, share);
}

const CHAT_LINE = "Hold the bridge";
const CHAT_FIELD = "[data-chat-pane] :is(input, textarea)";

async function writeInChat({ browser }) {
  const shows = (selector) =>
    readUntil(() => browser.read(`document.querySelector('${selector}') !== null`), Boolean, SHEET_WAIT_MS);
  browser.press("Escape");
  await openPlace(browser, HUD_WORDS.chat);
  const opened = await shows(CHAT_FIELD);
  if (!opened) return { opened };
  browser.run(["fill", CHAT_FIELD, CHAT_LINE]);
  const written = browser.read(`JSON.stringify(document.querySelector('${CHAT_FIELD}').value)`);
  return { opened, written };
}

async function closeChat({ browser }) {
  await untilClicked(browser, chatFold(browser));
  const closed = await readUntil(
    () => browser.read(`document.querySelector('${CHAT_FIELD}') === null`),
    Boolean,
    SHEET_WAIT_MS,
  );
  return { closed };
}

function mapShareRead({ played, mapShare }) {
  return checkMapShare(played, mapShare());
}

function checkMapShare(played, share) {
  played.share = share;
  if (!played.share?.canvas) return blocked("the map's canvas is not on the page", played);
  if (played.share.map < MAP_LEAST_SHARE)
    return failed(`the map shows ${played.share.map}% of the page, under ${MAP_LEAST_SHARE}%`, played);
  return completed(played);
}

async function openThePickedArmysPanel(browser) {
  const open = browser.read(ARMY_SHEET_NAME);
  if (open) return open;
  const picked = browser.read(PICKED_IN_ROW);
  const details = picked && browser.read(buttonLabelled(`^${exactly(picked)}$`));
  if (!details) return null;
  browser.tap(details.offset);
  return readUntil(() => browser.read(ARMY_SHEET_NAME), Boolean, SHEET_WAIT_MS);
}

async function openASiteCard(browser) {
  browser.press("Escape");
  const offered = [];
  for (const [dx, dy] of NEIGHBOUR_RING) {
    if (!browser.observe().selection?.army) await pickTheSpireArmy({ browser }).catch(() => null);
    const armyAt = armyOnScreen(browser, browser.observe().selection?.army?.id);
    if (!armyAt) return { card: null, offered };
    browser.tap([armyAt[0] + dx, armyAt[1] + dy]);
    const sheet = await readUntil(
      () => browser.read(SHEET_NAME),
      (name) => name !== null,
      SHEET_WAIT_MS,
    );
    offered.push(sheet);
    if (sheet !== null && sheet !== browser.read(ARMY_SHEET_NAME)) return { card: sheet, offered };
    if (sheet !== null) browser.press("Escape");
  }
  return { card: null, offered };
}

export const LAB_VEIL_STEPS = [
  ...LAB_SPIRE_STEPS,
  {
    name: "veil-look",
    watchMs: 1500,
    play: async ({ browser }) => {
      const armyId = browser.observe().selection?.army?.id ?? null;
      const terrain = await readUntil(
        () => browser.read("JSON.stringify(window.__eternumMapSelection?.etherealTerrain ?? [])"),
        (pages) => pages.some((page) => page.depth === 1 && page.instances > 0),
        SPIRE_WAIT_MS,
      );
      for (let i = 0; i < ESCAPES_TO_DESELECT; i++) browser.press("Escape");
      if (!onADesktop()) {
        await zoomTheMap(browser, 100, 4);
      }
      const subjects = browser.read(`JSON.stringify((() => {
        const framed = element => {
          if (!element) return false;
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
        };
        return {
          army: framed(document.querySelector('${labelFace(`army:${armyId}`)}')),
          spire: [...document.querySelectorAll('${labelFaces("spire")}')].some(framed),
          alternateLayer: window.__eternumMapSelection?.layer,
        };
      })())`);
      return { terrain, subjects, look: VEIL };
    },
    verify: ({ played }) => {
      const { terrain, subjects } = played;
      if (!subjects.army || !subjects.spire || subjects.alternateLayer !== false)
        return failed(`The ${VEIL} does not frame both the army and its Spire`, played);
      const rendered = terrain.filter((page) => page.depth === 1 && page.instances > 0);
      if (!rendered.length || rendered.some((page) => !page.layerGround))
        return failed(`The ${VEIL}'s terrain does not render the layers' ground`, played);
      return completed(played);
    },
  },
];

const tabTo = (layer, name = `tab-to-${layerName(layer).toLowerCase()}`) => ({
  name,
  play: chooseLayer(layerName(layer)),
  watchMs: 1_500,
  verify: cameraInLayer(layer),
});

async function walkToTheHollowsCentre({ browser }) {
  const { camera, army } = browser.observe().selection;
  if (!army) await pickTheSpireArmy({ browser });
  await panToHex(browser, regionCentre(camera), 0);
  browser.tap([0, 0]);
  const card = await readUntil(
    () => browser.read(SHEET_NAME),
    (sheet) => sheet === spireToThe(layerName(3)),
    SHEET_WAIT_MS,
  );
  const from = browser.observe().selection?.army ?? null;
  if (card !== spireToThe(layerName(3)) || !from) return { card, from, to: null };
  browser.click(wordAt("move"));
  const to = await readUntil(
    () => browser.observe().selection?.army ?? null,
    (army) => army !== null && !sameHex(army.hex, from.hex),
    SPIRE_WAIT_MS,
  );
  return { card, from, to };
}

export const LAB_WAY_DOWN_STEPS = [
  ...LAB_SPIRE_STEPS,
  { name: "veil-way-down", play: readTheArmysWayDown, watchMs: 0, verify: armyOffers(HOLLOW) },
  { name: "enter-hollow", play: enterLayer(HOLLOW), watchMs: 1_500, verify: armyEntered(2) },
  tabTo(0),
  tabTo(1),
  tabTo(2),
  {
    name: "walk-to-the-centre",
    play: walkToTheHollowsCentre,
    watchMs: 1_500,
    verify: ({ played }) =>
      played.to && !sameHex(played.to.hex, played.from.hex)
        ? completed(played)
        : failed("the army did not walk to the Hollow's centre", played),
  },
  { name: "hollow-spire", play: readTheSpireCard, watchMs: 0, verify: spireCardOffers(layerName(3)) },
  { name: "enter-deep", play: enterLayer(layerName(3)), watchMs: 1_500, verify: armyEntered(3) },
  tabTo(2, "back-to-hollow"),
  tabTo(3),
  tabTo(1, "back-to-veil"),
  tabTo(0, "back-to-surface"),
];

export const LAB_LAYERS_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "into-ethereal-ii", play: chooseLayer(HOLLOW), watchMs: 0, verify: cameraInLayer(2) },
  { name: "back-to-world", play: chooseLayer(sharedWords.layerNames[0]), watchMs: 0, verify: cameraInLayer(0) },
  { name: "ethereal-ii-again", play: chooseLayer(HOLLOW), watchMs: 0, verify: cameraInLayer(2) },
  { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
  { name: "open-map", play: goTo("Map", "map"), watchMs: 3_000, verify: inScene("map") },
];

const LAB_LAYERS = sharedWords.layerNames.slice(1);

export const VEIL_WATER_STEPS = [
  ...LAB_SPIRE_STEPS,
  { name: "water-close", play: zoomCloser(1), watchMs: 1_500, verify: inScene("map") },
];

export const LAYER_LOOK_STEPS = [
  { name: "surface-play", watchMs: 3_000, verify: inScene("map") },
  { name: "surface-close", play: zoomCloser(1), watchMs: 1_500, verify: inScene("map") },
  ...LAB_LAYERS.flatMap((word, index) => [
    {
      name: `${word.toLowerCase()}-play`,
      play: backOutThen(chooseLayer(word)),
      watchMs: 3_000,
      verify: cameraInLayer(index + 1),
    },
    { name: `${word.toLowerCase()}-close`, play: zoomCloser(1), watchMs: 1_500, verify: inScene("map") },
  ]),
];

export const ringsSteps = (depth) => [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "explore-dark", play: exploreBesideArmy, watchMs: 2_500, verify: theOrderWarnsThenTheTileCloses(depth, 0) },
  {
    name: "explore-dark-again",
    play: exploreBesideArmy,
    watchMs: 2_500,
    verify: theOrderWarnsThenTheTileCloses(depth, 1),
  },
  { name: "rings-wide", play: zoomCloser(-3), watchMs: 2_000, verify: inScene("map") },
];

const DARK_RING = 3;
const { rules: RING_RULES } = release.definition.settlement.rings;

function theOrderWarnsThenTheTileCloses(depth, opened) {
  const ring = RING_RULES[depth][DARK_RING];
  const growth = ring.growth_percent * opened;
  const guard = Math.floor((ring.troops * (100 + growth)) / 100);
  const spread = Math.floor((guard * ring.spread_percent) / 100);
  const losses = (size) =>
    Math.min(siteArmy.troops, Math.round((size * release.definition.settlement.rings.ambush_percent) / 100));
  const low = losses(guard - spread);
  const high = losses(guard + spread);
  const range = low === high ? formatExact(low) : `${formatExact(low)}–${formatExact(high)}`;
  const warning = wordTemplateAt("ambushLoss", [range]);
  const certain = wordAt("armyFalls");
  const possible = wordAt("armyMayFall");
  const risk = low === siteArmy.troops ? certain : high === siteArmy.troops ? possible : undefined;
  const expected = [risk ? `${warning} · ${risk}` : warning];
  if (growth) expected.push(wordTemplateAt("guardsLarger", [`+${growth}%`]));
  return (context) =>
    expected.every((line) => context.played.order?.includes(line)) &&
    [certain, possible].every((phrase) => context.played.order?.includes(phrase) === (phrase === risk))
      ? theTileLeftBehindClosed(context)
      : failed("the order into the Dark has the wrong ambush forecast", { expected, ...context.played });
}

async function theTileLeftBehindClosed(context) {
  const revealed = await explored(context);
  if (revealed.status !== "completed") return revealed;
  const { played, actionLatency, screenshot } = context;
  const tiles = (actionLatency.chainAnswers ?? [])
    .filter(({ kind }) => kind === "Explore")
    .at(-1)
    .answered.filter(({ model }) => model === "TileOpt")
    .map(({ value }) => BigInt(value.data) > 0n);
  if (tiles.length !== 2 || tiles[0] === tiles[1]) return failed("the chain closed no tile", { tiles });
  const change = await meanViewChange(played.before, screenshot, tileRegion(played.armyAt));
  return change >= REVEALED_TILE_CHANGE_MIN
    ? completed({ change })
    : failed(`the tile the army left did not visibly close (${change})`, { change });
}

function backOutThen(play) {
  return async (context) => {
    await zoomCloser(-1)(context);
    return play(context);
  };
}

function cameraInLayer(layer) {
  return ({ played, seen }) => {
    const scene = inScene("map")({ seen });
    if (scene.status !== "completed") return failed(`choosing ${played.word} left the map: ${scene.reason}`, played);
    const { before, after } = played;
    if (before === null || after === null) return failed("the camera was not read", played);
    if (played.choices !== null) {
      const words = played.choices.map((choice) => choice.word);
      if (JSON.stringify(words) !== JSON.stringify(LAB_LAYERS))
        return failed(`the views listed are ${JSON.stringify(words)}, not ${JSON.stringify(LAB_LAYERS)}`, played);
      const expectedChecked = regionOf(before).layer === 0 ? 0 : 1;
      if (played.choices.filter((choice) => choice.shown).length !== expectedChecked)
        return failed("the list did not check the active depth", played);
    }
    if (!onTheRealmsOwnMap(after, layer))
      return failed(
        `the camera went ${JSON.stringify(before)} to ${JSON.stringify(after)}, not to the realm's own ${played.word}`,
        played,
      );
    if (played.switchWord !== played.word)
      return failed(`the switch says ${played.switchWord}, not ${played.word}`, played);
    return completed(played);
  };
}

const BOARD_DRAW_MS = 10_000;

const TAP_WAIT_MS = 700;

const BUILDINGS_FOUND = 4;

const LAB_BOARD_BUILDINGS = 9;

const LAB_HOME_REALM = 7;

const LAB_NEIGHBOUR_REALM = 8;

export const LAB_VISIT_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "visit", play: visitTheNeighbour, watchMs: 0, verify: visitingTheirRealm },
  { name: "visit-plots", play: sweepTheBoard, watchMs: 0, verify: aVisitReadsEachBuilding },
  { name: "leave", play: leaveTheVisit, watchMs: 0, verify: homeAgain },
  { name: "home-plots", play: sweepTheBoard, watchMs: 0, verify: eachCardIsItsHover },
  { name: "visit-again", play: visitTheNeighbour, watchMs: 0, verify: visitingTheirRealm },
  { name: "visit-again-plots", play: sweepTheBoard, watchMs: 0, verify: aVisitReadsEachBuilding },
  { name: "leave-again", play: leaveTheVisit, watchMs: 0, verify: homeAgain },
];

export function labReenterSteps() {
  let onEntry = null;
  const enter = async (context) => {
    const played = await resumeFromHome(context);
    onEntry = played.labels;
    return played;
  };
  const resume = async (context) => ({ ...(await resumeFromHome(context)), onEntry });
  return [
    { name: "enter", play: enter, watchMs: 0, verify: labelsDrawn },
    { name: "back", play: goUpAfterChangingViews, watchMs: 0, verify: onTheAppPage },
    { name: "resume", play: resume, watchMs: 0, verify: labelsAsOnEntry },
    { name: "leave", play: leaveByTheHud, watchMs: 0, verify: onTheAppPage },
    { name: "resume-again", play: resume, watchMs: 0, verify: labelsAsOnEntry },
  ];
}

export function labRoundTripsSteps() {
  return [
    { name: "enter", play: resumeFromHome, watchMs: 0, verify: labelsDrawn },
    { name: "leave", play: leaveByTheHud, watchMs: 0, verify: onTheAppPage },
    roundTripsStep(openTheMatch, leaveByTheHud),
  ];
}

export function labCosmeticsSteps() {
  return [
    { name: "enter", ...resumeWithSkin("wonder", "wonder") },
    {
      name: "equip-base",
      play: equipFromHome("base", wordAt("cosmetics.equip"), '[data-skin="base"]'),
      watchMs: 0,
      verify: wornInTheSkins,
    },
    { name: "army-skins", play: readTheArmySkins, watchMs: 0, verify: eachArmySkinSaysHowItIsWorn },
    shopShelfStep,
    shortPageStep,
    { name: "resume-wearing-base", ...resumeWithSkin("base", "realm") },
    {
      name: "use-auto",
      play: equipFromHome("base", wordAt("cosmetics.useAuto"), '[data-skin="wonder"]'),
      watchMs: 0,
      verify: wornInTheSkins,
    },
    { name: "resume-wearing-the-wonder", ...resumeWithSkin("wonder", "wonder") },
    {
      name: "deployed-knight",
      watchMs: 0,
      play: async (context) => {
        const picked = await pickTheSpireArmy(context);
        const paint = await readUntil(
          () =>
            context.browser.read(
              `JSON.stringify(window.__eternumMapSelection?.drawnArmySkins?.()?.[${PICKED_ARMY}] ?? null)`,
            ),
          (paint) => paint === EQUIPPED_KNIGHT,
          SKIN_WAIT_MS,
        );
        return { ...picked, paint };
      },
      verify: ({ played }) =>
        played.army && played.paint === EQUIPPED_KNIGHT
          ? completed(played)
          : failed("the selected army must wear the Knight skin equipped at Home", played),
    },
  ];
}

const REALM_APPEARANCE = `JSON.stringify({
  model: window.__eternumMapSelection?.drawnRealmSkin?.(${LAB_HOME_REALM}) ?? null,
  mark: document.querySelector("[data-realm-mark]")?.dataset.realmMark ?? null,
})`;

const wornSkin = (card) =>
  `JSON.stringify(document.querySelector(${JSON.stringify(`${card}[data-equipped]`)}) !== null)`;

const resumeWithSkin = (family, icon) => {
  const matches = (appearance) => appearance?.model === family && appearance.mark?.startsWith(`${icon}-`);
  return {
    play: async (context) => ({
      ...(await resumeFromHome(context)),
      appearance: await readUntil(() => context.browser.read(REALM_APPEARANCE), matches, SKIN_WAIT_MS),
    }),
    watchMs: 0,
    verify: ({ played }) =>
      played.onMap && matches(played.appearance)
        ? completed(played.appearance)
        : failed(`the game did not draw the ${family} realm model and mark`, played),
  };
};

const SKINS_DOOR = linkSaying(wordAt("placeBar.skins"));

const equipFromHome =
  (skin, word, wornCards) =>
  async ({ browser, owner }) => {
    const left = await leaveByBack({ browser, owner });
    const equipped = await equipCastle(browser, skin, word, wornCards);
    await goHome(browser);
    return { left, ...equipped };
  };

async function equipCastle(browser, skin, word, wornCards) {
  if (!(await openFromHome(browser, SKINS_DOOR))) return { missing: "home shows no way to the skins" };
  const card = await readUntil(
    () => browser.read(`JSON.stringify(document.querySelector('[data-skin="${skin}"]') !== null)`),
    Boolean,
    SKIN_WAIT_MS,
  );
  if (!card) return { missing: `the skins show no ${skin} skin` };
  browser.run(["click", `[data-skin="${skin}"]`]);
  const offered = await readUntil(() => browser.read(buttonNamed(word)), Boolean, SHEET_WAIT_MS);
  if (!offered) return { missing: `the ${skin} skin offers no ${word}` };
  browser.click(word);
  const worn = await readUntil(() => browser.read(wornSkin(wornCards)), Boolean, SKIN_WAIT_MS);
  return { pressed: word, wornCards, worn };
}

const EQUIPPED_KNIGHT = ASPECT_KNIGHT_SKINS[1].paint;
const LAB_SEAL_HOLDERS_ASPECT = 3;
const ARMY_SKIN_LINES = [
  { paint: ASPECT_KNIGHT_SKINS[LAB_SEAL_HOLDERS_ASPECT].paint, line: wordAt("cosmetics.equipped") },
  { paint: GIFT_ARCHER_SKIN.paint, line: wordAt("armySkins.withFirstPurchase") },
];

async function readTheArmySkins({ browser, extraScreenshot }) {
  if (!(await openFromHome(browser, SKINS_DOOR))) return { missing: "home shows no way to the skins" };
  await pressOnceDrawn(browser, "tab", wordAt("armySkins.army"));
  const read = [];
  for (const { paint, line } of ARMY_SKIN_LINES) {
    const card = `[data-army-skin="${paint}"]`;
    const shown = `JSON.stringify(document.querySelector(${JSON.stringify(card)}) !== null)`;
    if (!(await readUntil(() => browser.read(shown), Boolean, SKIN_WAIT_MS))) return { missing: `no ${paint} card` };
    if (paint === GIFT_ARCHER_SKIN.paint) {
      browser.run(["focus", '[data-army-skin][aria-pressed="true"]']);
      browser.press("End");
      browser.press("Enter");
    } else browser.run(["click", card]);
    const header = await readUntil(
      () => browser.read('JSON.stringify(document.querySelector("[data-skins]")?.textContent ?? "")'),
      (text) => text.includes(line),
      SHEET_WAIT_MS,
    );
    extraScreenshot(paint);
    read.push({ paint, line, said: header.includes(line) });
  }
  browser.run(["focus", '[data-army-skin][aria-pressed="true"]']);
  browser.press("Home");
  browser.press("Enter");
  const equip = wordAt("cosmetics.equip");
  if (!(await readUntil(() => browser.read(buttonNamed(equip)), Boolean, SHEET_WAIT_MS)))
    return { missing: "no Knight equip button" };
  browser.click(equip);
  const selected = EQUIPPED_KNIGHT;
  const worn = await readUntil(
    () => browser.read(`JSON.stringify(document.querySelector('[data-army-skin="${selected}"][data-worn]') !== null)`),
    Boolean,
    SKIN_WAIT_MS,
  );
  if (!worn) return { missing: `the Knight did not change to ${selected}` };
  extraScreenshot("knight-equipped");
  await goHome(browser);
  return { read, selected };
}

function eachArmySkinSaysHowItIsWorn({ played }) {
  if (played.missing) return failed(played.missing, played);
  const silent = played.read.filter(({ said }) => !said);
  return silent.length === 0 && played.read.length === ARMY_SKIN_LINES.length
    ? completed(played)
    : failed("an army skin does not say how it is worn", { silent });
}

function wornInTheSkins({ played }) {
  if (played.missing) return failed(played.missing, played);
  if (!played.worn) return failed(`no ${played.wornCards} card shows equipped after ${played.pressed}`, played);
  return completed({ pressed: played.pressed, worn: played.wornCards });
}

const LABELS_WAIT_MS = 15_000;

const EXIT_WAIT_MS = 10_000;

const MAP_LABELS = `JSON.stringify((() => {
  if (!document.querySelector('${LABELS_LAYER}')) return null;
  const labels = [...document.querySelectorAll("[data-label-face]")].filter((face) => face.getClientRects().length > 0);
  return { labels: labels.length, words: labels.map((face) => face.textContent).filter(Boolean) };
})())`;

function labelsDrawn({ seen, played }) {
  if (!played.onMap) return inScene("map")({ seen });
  if (!played.labels?.labels) return failed("the map drew no labels on entry", played);
  return completed(played.labels);
}

async function leaveByTheHud({ browser, owner }) {
  const [panel, way] = [wordAt("settingsWord"), wordAt("settings.leaveGame")];
  browser.tapPlace(panel);
  const offered = await readUntil(() => browser.read(buttonNamed(way)), Boolean, SHEET_WAIT_MS);
  if (!offered) return { missing: `${panel} showed no ${way}` };
  return leaveBy(`${panel}, ${way}`, () => browser.click(way), { browser, owner });
}

const VIEW_CHANGES = [...Array(3).fill(["Realm", "Map"]).flat(), "Realm"];
const SCENE_OF = { Realm: "hex", Map: "map" };

async function goUpAfterChangingViews(context) {
  for (const place of VIEW_CHANGES) await goTo(place, SCENE_OF[place])(context);
  context.browser.run(["back"]);
  if (!(await arrives(context.browser, "Map", "map")))
    return { missing: `Back from the Realm did not open the Map after ${VIEW_CHANGES.length} changes of view` };
  return leaveByBack(context);
}

async function leaveByBack({ browser, owner }) {
  return leaveBy("Back", () => browser.run(["back"]), { browser, owner });
}

async function leaveBy(by, leave, { browser, owner }) {
  const page = browser.read(PAGE_LOADED_AT);
  leave();
  const reached = await theLauncher(browser, owner);
  if (browser.read(PAGE_LOADED_AT) !== page)
    throw new Error(`${by} loaded the page again on its way to ${reached.path}`);
  return { by, ...reached };
}

const HOME = "/";

export const BACK_HOME_STEP = { name: "back-home", play: leaveByBack, watchMs: 0, verify: onTheAppPage };

const PAGE_LOADED_AT = "JSON.stringify(performance.timeOrigin)";

async function theLauncher(browser, owner) {
  const path = await readUntil(
    () => browser.read("JSON.stringify(location.pathname)"),
    (at) => at === HOME,
    EXIT_WAIT_MS,
    { pause: owner.sleep },
  );
  return { path, labels: browser.read(MAP_LABELS) };
}

function onTheAppPage({ played }) {
  if (played.missing) return failed(played.missing, played);
  if (played.path !== HOME) return failed(`${played.by} left for ${played.path}, not Home`, played);
  if (played.labels !== null) return failed("the game's label layer stays mounted on the launcher", played);
  return completed({ by: played.by, path: played.path });
}

const SCREEN_PICTURES_LOADED = `JSON.stringify(JSON.parse(window.__playtest.read(performance.now())).resources
  .filter(({ url, initiator }) => initiator === "img" && url.startsWith("/images/"))
  .map(({ url, start, end }) => ({ url, start, end })))`;

const FIRST_SCREEN_LIFTED = `JSON.stringify(performance.getEntriesByType("mark")
  .find(({ name }) => name.startsWith("place:opened-with:"))?.startTime ?? null)`;

export function faultAsTheScreenLifted(liftedAt, pictures) {
  if (liftedAt === null) return "the client did not report when the first screen lifted";
  if (!pictures.length) return "the page loaded no interface picture";
  const late = pictures.filter(({ start, end }) => start < liftedAt && end > liftedAt);
  return late.length
    ? `the first screen lifted before ${late.length} of the pictures it asked for were there: ${late[0].url}`
    : null;
}

const PLACES_ENTERED = `JSON.stringify(performance.getEntriesByType("mark")
  .map(({ name }) => name)
  .filter((name) => name.startsWith("place:")))`;

const OPENED_WITH = "place:opened-with:";
const UNPACKS_TO_BC7 = `Boolean(document.createElement("canvas").getContext("webgl2")
  ?.getExtension("EXT_texture_compression_bptc"))`;
const HELD_AS_THE_SCREEN_LIFTED = `JSON.stringify((() => {
  const lift = performance.getEntriesByType("mark").find(({ name }) => name.startsWith("${OPENED_WITH}"));
  return {
    isPhone: /Android/.test(navigator.userAgent),
    unpacksToBc7: ${UNPACKS_TO_BC7},
    bytes: lift?.detail?.graphicsBytes ?? 0,
  };
})())`;
const MB = 1024 * 1024;
const HELD_IN_THE_MATCH = `JSON.stringify({
  isPhone: /Android/.test(navigator.userAgent),
  unpacksToBc7: ${UNPACKS_TO_BC7},
  bytes: JSON.parse(window.__playtest.heldByTheRenderers()).bytes,
})`;

export function faultInWhatAPhoneHolds(when, { isPhone, unpacksToBc7, bytes }) {
  if (!isPhone) return null;
  if (!bytes) return `the client did not report what it holds on the graphics chip ${when}`;
  const heldMb = Math.round(bytes / MB);
  const budgetMb = PHONE_GRAPHICS_BUDGET.heldMb[when];
  const addedMb = unpacksToBc7 ? PHONE_GRAPHICS_BUDGET.bc7AddsMb : 0;
  if (heldMb <= budgetMb + addedMb) return null;
  const budget = `${budgetMb} MB${addedMb ? ` and the ${addedMb} MB this card's BC7 pictures add` : ""}`;
  return `a phone holds ${heldMb} MB on the graphics chip ${when}, over ${budget}`;
}

export function faultOnTheWayIn(entered) {
  const opened = entered.find((name) => name.startsWith(OPENED_WITH));
  if (!opened) return "the client did not report which places stood as the first screen lifted";
  if (!opened.slice(OPENED_WITH.length).split(",").includes("games"))
    return `the first screen lifted before Games stood: ${opened}`;
  const givenBack = entered.findIndex((name) => name.startsWith("place:given-back"));
  const mayWaitForGames = (at) => entered.lastIndexOf("place:given-back:over-budget", at) !== -1;
  const stays = (name, at) => name === "place:waited:home" || (name === "place:waited:games" && !mayWaitForGames(at));
  const mayBeWaitedFor = (name, at) =>
    name === "place:waited:gate" || (givenBack !== -1 && at > givenBack && !stays(name, at));
  const waited = entered.filter((name, at) => name.startsWith("place:waited:") && !mayBeWaitedFor(name, at));
  return waited.length ? `the player waited for a place on the way to the game: ${waited.join(", ")}` : null;
}

const HOME_IS_UNCOVERED = `JSON.stringify(
  document.documentElement.dataset.place === "home" && !document.documentElement.dataset.bootCover &&
    getComputedStyle(document.getElementById("boot-shell")).visibility === "hidden",
)`;

async function seeHomeDrawn({ browser, extraScreenshot }) {
  if (!(await readUntil(() => browser.read(HOME_IS_UNCOVERED), Boolean, SHEET_WAIT_MS * 6)))
    throw new Error("the first screen never lifted off Home");
  const fault = await faultInThePicture(extraScreenshot("home"), "Home");
  if (fault) throw new Error(fault);
}

export async function openTheMatch({ browser, owner }) {
  const { entry } = await findGameEntry(browser, owner, SHEET_WAIT_MS * 6, LAB_FROM_HOME);
  browser.run(["click", ENTRY_BUTTON]);
  if (!(await arrives(browser, "Realm", "hex"))) return { entry, missing: "Enter did not land in the Realm" };
  await goTo("Map", "map")({ browser });
  return { entry, onMap: await arrives(browser, "Map", "map") };
}

async function resumeFromHome(context) {
  const { browser, owner } = context;
  await seeHomeDrawn(context);
  const { entry, onMap } = await openTheMatch({ browser, owner });
  const labels = await readUntil(
    () => browser.read(MAP_LABELS),
    (shown) => shown?.labels > 0,
    LABELS_WAIT_MS,
  );
  const atTheLift = browser.read(HELD_AS_THE_SCREEN_LIFTED);
  const fault =
    faultOnTheWayIn(browser.read(PLACES_ENTERED)) ??
    faultInWhatAPhoneHolds("as the first screen lifts", atTheLift) ??
    faultInWhatAPhoneHolds("in the match", browser.read(HELD_IN_THE_MATCH)) ??
    faultAsTheScreenLifted(browser.read(FIRST_SCREEN_LIFTED), browser.read(SCREEN_PICTURES_LOADED));
  if (fault) throw new Error(fault);
  return { entry, onMap, labels };
}

function labelsAsOnEntry({ seen, played }) {
  const { onEntry, labels } = played;
  if (!played.onMap) return inScene("map")({ seen });
  if (!onEntry) return blocked("no labels were read on entry to compare with", played);
  if (!labels?.labels) return failed(`the map drew no labels after Resume (${onEntry.labels} on entry)`, played);
  const missing = onEntry.words.filter((word) => !labels.words.includes(word));
  if (missing.length) return failed(`labels drawn on entry are missing after Resume: ${missing.join(", ")}`, played);
  return completed({ entry: played.entry, onEntry, labels });
}

const VISIT_FOOT = `JSON.stringify(document.querySelector('[role="status"][aria-label^="Visit "]')?.getAttribute("aria-label") ?? null)`;

const BOARD_HOVER = `JSON.stringify((() => {
  const label = document.querySelector('[data-label-type="hex-hover"]');
  return label ? label.dataset.buildingName : null;
})())`;

const OPEN_CARD = `JSON.stringify((() => {
  const card = document.querySelector("[data-kit-sheet]");
  if (!card) return null;
  const controls = [...card.querySelectorAll("button")].map((each) => each.getAttribute("aria-label") ?? each.textContent.trim());
  return { title: card.getAttribute("aria-label"), controls };
})())`;

const LAB_SENT = `JSON.stringify(window.__labChain?.sent.length ?? 0)`;

const BOARD_MODELS = `JSON.stringify((() => {
  const board = window.__gameRenderer?.hexceptionScene;
  if (!board) return null;
  const shown = (model) => {
    for (let part = model; part; part = part.parent) {
      if (!part.visible) return false;
      if (part === board.scene) return true;
    }
    return false;
  };
  const loaded = (model) => {
    let vertices = 0;
    model.traverse((part) => { if (part.isMesh) vertices += part.geometry?.attributes?.position?.count ?? 0; });
    return vertices > 0;
  };
  const keys = board.buildings.map((building) => building.col + "," + building.row);
  const missing = keys.filter((key) => {
    const model = board.buildingInstances.get(key);
    return !model || !shown(model) || model.scale.y < 0.9 || !loaded(model);
  });
  return { realm: board.shownRealmId, laidOut: keys.length, missing };
})())`;

const BOARD_GROUND_CONTACT = `JSON.stringify((() => {
  const board = window.__gameRenderer?.hexceptionScene;
  if (!board) return [];
  return board.buildings.map((building) => {
    const model = board.buildingInstances.get(building.col + "," + building.row);
    if (!model) return { category: building.category, missing: true };
    model.updateWorldMatrix(true, true);
    let base = Infinity;
    model.traverse((part) => {
      if (!part.isMesh) return;
      const positions = part.geometry.attributes.position;
      const matrix = part.matrixWorld.elements;
      for (let i = 0; i < positions.count; i++) {
        base = Math.min(base, matrix[1] * positions.getX(i) + matrix[5] * positions.getY(i) +
          matrix[9] * positions.getZ(i) + matrix[13]);
      }
    });
    const floor = board.proceduralTerrain.sampleSurface(model.position.x, model.position.z).height;
    const onScreen = model.position.clone().project(board.controls.object);
    return { category: building.category, base, floor, gap: base - floor,
      visible: model.visible && model.parent === board.scene && Math.abs(onScreen.x) < 1 && Math.abs(onScreen.y) < 1,
      path: board.modelPath(board.selectBuildingModel(building, board.tileManager.structureType())) };
  });
})())`;

export const realmHeightStep = {
  name: "realm-ground-contact",
  play: async (context) => {
    await goTo("Realm", "hex")(context);
    await readUntil(
      () => context.browser.read(BOARD_MODELS),
      (board) => board && !board.missing.length,
      BOARD_DRAW_MS,
    );
    context.browser.eval("window.__playtest.wheel(100, 8).then(() => true)");
    return readUntilStill(() => context.browser.read(BOARD_GROUND_CONTACT), ZOOM_WAIT_MS);
  },
  watchMs: 0,
  verify: ({ seen, played }) => {
    const scene = inScene("hex")({ seen });
    if (scene.status !== "completed") return scene;
    const wrong = played.filter(
      (building) => !building.visible || !Number.isFinite(building.gap) || Math.abs(building.gap) > 0.001,
    );
    return played.length < 2 || wrong.length
      ? failed("every building kind must stand on the drawn floor", { wrong, buildings: played })
      : completed({ buildings: played });
  },
};

const HUD_OFF_SCREEN = `JSON.stringify([...document.querySelectorAll("section.ui-panel[aria-label], [role=navigation][aria-label]")]
  .filter((part) => part.checkVisibility({ visibilityProperty: true }))
  .map((part) => ({ name: part.getAttribute("aria-label"), box: part.getBoundingClientRect() }))
  .filter(({ box }) => box.width > 0 && (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1))
  .map(({ name, box }) => name + " at " + [box.left, box.top, box.right, box.bottom].map(Math.round).join(",")))`;

async function visitTheNeighbour({ browser }) {
  const visit = await visitFromTheBoard(browser, 0);
  if (!visit?.map) return { row: null, ...visit };
  const realm = await waitFor(browser, (seen) => seen.playable && onTheBoard(seen), SCENE_WAIT_MS);
  return { ...visit, realm, foot: browser.read(VISIT_FOOT), ...(await theBoardDrawn(browser)) };
}

const onTheBoard = (seen) => seen.scene === "hex" && seen.rendered === "hex";

async function theBoardDrawn(browser) {
  const board = await readUntil(
    () => browser.read(BOARD_MODELS),
    (shown) => shown?.laidOut && shown.missing.length === 0,
    BOARD_DRAW_MS,
  );
  return { board, offScreen: browser.read(HUD_OFF_SCREEN) };
}

function visitingTheirRealm({ played, seen }) {
  if (!played.row) return blocked("the Season's board listed no other realm to visit", played);
  if (!played.map) return failed("the visit never opened the map", played);
  if (!played.realm || !onTheBoard(seen)) return failed("the visited realm never opened", played);
  if (!played.foot) return failed("the visit's foot with Leave is not shown", played);
  return (
    boardAndHudOf(LAB_NEIGHBOUR_REALM, played) ?? completed({ row: played.row, foot: played.foot, ...played.board })
  );
}

function boardAndHudOf(realm, { board, offScreen }) {
  if (!board) return failed("the realm's board is not drawn", { board });
  if (board.realm !== realm) return failed(`the board draws realm ${board.realm}, not realm ${realm}`, { board });
  if (board.laidOut < LAB_BOARD_BUILDINGS)
    return failed(`the board lays out ${board.laidOut} of the realm's ${LAB_BOARD_BUILDINGS} buildings`, { board });
  if (board.missing.length)
    return failed(`${board.missing.length} buildings stand without their model: ${board.missing.join(" ")}`, { board });
  if (offScreen.length) return failed(`the HUD reaches past the screen: ${offScreen.join("; ")}`, { offScreen });
  return null;
}

async function sweepTheBoard({ browser, extraScreenshot }) {
  const signedBefore = browser.read(LAB_SENT);
  const taps = [];
  for (const offset of boardPoints()) {
    browser.hover(offset);
    const hover = await readUntilStill(() => browser.read(BOARD_HOVER), HOVER_WAIT_MS, {
      same: isTheSameLabel,
      everyMs: HOVER_POLL_MS,
    });
    browser.tap(offset);
    const card = await readUntil(() => browser.read(OPEN_CARD), Boolean, TAP_WAIT_MS, { everyMs: HOVER_POLL_MS });
    if (card && !taps.some((tap) => tap.card)) extraScreenshot("first-card");
    taps.push({ offset, hover, card });
    browser.press("Escape");
  }
  return { taps, signed: browser.read(LAB_SENT) - signedBefore };
}

const isTheSameLabel = (now, last) => now !== null && now === last;

const boardPoints = () => {
  const across = Math.round(VIEWPORT.height * 0.155);
  const down = Math.round(VIEWPORT.height * 0.133);
  const rows = onADesktop() ? [-2, -1, 0, 1, 2] : [-1, 0, 1];
  return rows.flatMap((row) =>
    [-3, -2, -1, 0, 1, 2, 3]
      .map((column) => [column * across, row * down])
      .filter(([dx]) => Math.abs(dx) < VIEWPORT.width / 2 - 40),
  );
};

function aVisitReadsEachBuilding({ played }) {
  const buildings = played.taps.filter(({ hover }) => hover);
  if (buildings.length < BUILDINGS_FOUND)
    return failed(`the sweep found ${buildings.length} buildings on the visited board`, played);
  const wrong = buildings.find(({ hover, card }) => card?.title !== hover);
  if (wrong)
    return failed(`a tap at ${wrong.offset} on ${wrong.hover} opened ${wrong.card?.title ?? "no card"}`, played);
  const allowed = onADesktop() ? [] : [HUD_WORDS.close];
  const ordering = buildings.find(({ card }) => card.controls.join() !== allowed.join());
  if (ordering)
    return failed(`the visit's ${ordering.card.title} card offers ${ordering.card.controls.join(", ")}`, played);
  const plot = played.taps.find(({ hover, card }) => !hover && card);
  if (plot) return failed(`an open plot at ${plot.offset} opened ${plot.card.title}`, played);
  if (played.signed) return failed(`the visit signed ${played.signed} commands`, played);
  return completed({ buildings: buildings.map(({ hover }) => hover), taps: played.taps.length });
}

async function leaveTheVisit({ browser }) {
  browser.click("Leave");
  const home = await arrives(browser, "Realm", "hex");
  return { home, foot: browser.read(VISIT_FOOT), ...(await theBoardDrawn(browser)) };
}

function homeAgain({ played, seen }) {
  if (!played.home) return failed("Leave did not bring the player's realm back", played);
  if (played.foot) return failed(`the visit's foot stays after Leave: ${played.foot}`, played);
  return boardAndHudOf(LAB_HOME_REALM, played) ?? { ...inScene("hex")({ seen }), ...played.board };
}

function eachCardIsItsHover({ played }) {
  const buildings = played.taps.filter(({ hover }) => hover);
  if (buildings.length < BUILDINGS_FOUND)
    return failed(`the sweep found ${buildings.length} buildings on the player's board`, played);
  const wrong = buildings.find(({ hover, card }) => card?.title !== hover);
  if (wrong)
    return failed(`a tap at ${wrong.offset} on ${wrong.hover} opened ${wrong.card?.title ?? "no card"}`, played);
  if (!played.taps.some(({ hover, card }) => !hover && card?.title === "Build"))
    return failed("no open plot opened Build", played);
  return completed({ buildings: buildings.map(({ hover }) => hover), taps: played.taps.length });
}

export const LAB_FROM_HOME = { ...labSpireGame("from-home"), entersFromHome: true };

export function labMergeSteps(confirm) {
  const tiles = { byArmy: null };
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
    { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
    { name: "open-merge", play: (context) => openTheMerge(context, tiles), watchMs: 0, verify: mergeCardOpen },
    {
      name: "merge",
      play: pressMerge,
      watchMs: 1_000,
      verify: (context) => mergedIntoTheTapped(context, confirm?.() ?? null),
    },
    {
      name: "hover-survivor",
      play: (context) => hoverTheTileOf(context, tiles, "survivor"),
      watchMs: 0,
      verify: survivorPlateOpens,
    },
    {
      name: "hover-emptied",
      play: (context) => hoverTheTileOf(context, tiles, "emptied"),
      watchMs: 0,
      verify: noArmyPlateOpens,
    },
  ];
}

const LAB_REALM = 7;

const ARMY_BEFORE_REINFORCE = 1_498;

const WHEAT_PER_TROOP = 2n;

const REALM_TILE_BELOW_TOKEN_PX = [70, 50, 90];

const REINFORCE_STATE = `JSON.stringify({
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  text: document.querySelector("[data-kit-sheet]")?.textContent ?? null,
  buttons: [...(document.querySelector("[data-kit-sheet]")?.querySelectorAll("button") ?? [])].map((button) => button.getAttribute("aria-label") || button.textContent.trim()),
  sent: (window.__labChain?.sent ?? []).map(({ command }) => command.kind),
  armyToken: document.querySelector('${labelCount(`army:${PICKED_ARMY}`)}')?.dataset.strength ?? null,
  structure: window.__eternumMapSelection?.structure?.id ?? null,
  reinforced: (window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "ManageTroops").at(-1) ?? null,
})`;

const REALM_TOKEN = `JSON.stringify((() => {
  const token = ${boxOfFace(`document.querySelector('${labelFace(`structure:${LAB_REALM}`)}')`)};
  if (!token) return null;
  return [Math.round(token.left + token.width / 2 - innerWidth / 2), Math.round(token.top + token.height / 2 - innerHeight / 2)];
})())`;

export const LAB_REINFORCE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "select-realm", play: selectTheRealm, watchMs: 0, verify: realmSelected },
  { name: "open-reinforce", play: openTheReinforcement, watchMs: 0, verify: reinforceSheetOpen },
  { name: "reinforce", play: reinforceWithMax, watchMs: 1_000, verify: armyReinforced },
];

export const LAB_MAP_SITES_STEPS = [
  { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
  { name: "use-well", play: (context) => useTheSite(context, wordAt("well")), watchMs: 0, verify: wellUsed },
  { name: "use-shrine", play: (context) => useTheSite(context, wordAt("shrine")), watchMs: 0, verify: shrineUsed },
];

export const LAB_BEASTS_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
  { name: "beast-cards", play: openEveryCardBesideTheArmy, watchMs: 0, verify: herdAndBandToldApart },
];

const BEASTS_BESIDE = [
  { name: BEASTS.cyclops.name, cleared: false, oath: false },
  { name: BEASTS.wraith.name, cleared: false, oath: true },
  { name: BEASTS.cyclops.name, cleared: true, oath: false },
  { name: BEASTS.wraith.name, cleared: true, oath: false },
];

const PHONE_TILE_SCALE = 0.75;

async function openEveryCardBesideTheArmy({ browser, extraScreenshot }) {
  const armyAt = armyOnScreen(browser, PICKED_ARMY);
  const cards = [];
  if (!armyAt) return { cards };
  const scale = onADesktop() ? 1 : PHONE_TILE_SCALE;
  for (const [index, [dx, dy]] of NEIGHBOUR_RING.entries()) {
    browser.press("Escape");
    await readUntil(
      () => browser.read(REINFORCE_STATE),
      (shown) => shown.sheet === null,
      SHEET_WAIT_MS,
    );
    browser.tap([armyAt[0] + Math.round(dx * scale), armyAt[1] + Math.round(dy * scale)]);
    const { sheet, text } = await readUntil(
      () => browser.read(REINFORCE_STATE),
      (shown) => shown.sheet !== null,
      SHEET_WAIT_MS,
    );
    if (sheet === null) continue;
    cards.push({ sheet, text });
    extraScreenshot(`card-${index}`);
  }
  browser.press("Escape");
  return { cards };
}

function herdAndBandToldApart({ played }) {
  const clearedAs = (name) => wordTemplateAt("siteCleared.cleared", [name]);
  const shown = ({ name, cleared, oath }) =>
    played.cards.filter(({ text }) =>
      cleared
        ? text.includes(clearedAs(name))
        : text.includes(name) &&
          !text.includes(clearedAs(name)) &&
          text.includes(wordAt("siteOath.label")) === oath &&
          text.includes(wordAt("restDidNotFit")) === !oath,
    ).length;
  const missing = BEASTS_BESIDE.filter((beast) => shown(beast) !== 1);
  return missing.length === 0
    ? completed(played)
    : failed(`not on exactly one card: ${JSON.stringify(missing)}`, played);
}

const interactSiteAnswer = (before) => `JSON.stringify((() => {
  const sent = (window.__labChain?.sent ?? []).slice(${before}).filter(({ command }) => command.kind === "InteractSite").at(-1);
  return sent ? sent.answered.map(({ model, value }) => ({ model, gone: value === null, story: value?.story ?? null })) : null;
})())`;

async function useTheSite({ browser, extraScreenshot }, name) {
  for (const [dx, dy] of NEIGHBOUR_RING) {
    await pickTheSpireArmy({ browser });
    const armyAt = armyOnScreen(browser, PICKED_ARMY);
    if (!armyAt) return { found: false };
    browser.tap([armyAt[0] + dx, armyAt[1] + dy]);
    const state = await readUntil(
      () => browser.read(REINFORCE_STATE),
      (shown) => shown.sheet === name,
      SHEET_WAIT_MS,
    );
    if (state.sheet !== name) {
      browser.press("Escape");
      continue;
    }
    extraScreenshot(`${name.toLowerCase()}-card`);
    const before = browser.read(LAB_CHAIN_LENGTH) ?? 0;
    browser.click(wordAt("use"));
    const answer = await readUntil(
      () => browser.read(interactSiteAnswer(before)),
      (shown) => shown !== null,
      MERGE_WAIT_MS,
    );
    const pick = await readUntil(
      () => browser.read("Boolean(document.querySelector('[data-oath-pick]'))"),
      Boolean,
      SHEET_WAIT_MS,
    );
    return { found: true, state, answer, pick };
  }
  return { found: false };
}

const siteGone = (answer) => answer?.some(({ model, gone }) => model === "TileOccupancy" && gone) ?? false;

const usedFor = (answer, kind) => answer?.some(({ story }) => story?.SiteUsed?.benefit?.[kind] !== undefined) ?? false;

function wellUsed({ played }) {
  if (!played.found) return failed("No tile beside the army opens a Well's card", played);
  const refilled = played.answer?.some(
    ({ model, gone }) => (model === "RealmSlot" || model === "ExplorerTroops") && !gone,
  );
  return siteGone(played.answer) && refilled && usedFor(played.answer, "Well") && !played.pick
    ? completed(played)
    : failed("Using the Well must refill the army's stamina and leave the tile", played);
}

function shrineUsed({ played }) {
  if (!played.found) return failed("No tile beside the army opens a Shrine's card", played);
  return siteGone(played.answer) && usedFor(played.answer, "Shrine") && played.pick
    ? completed(played)
    : failed("Using the Shrine must open Swear an Oath and leave the tile", played);
}

const WHATS_NEW_CARD = '[role="dialog"][data-message="whats-new"]';

const WHATS_NEW_SHOWN = `JSON.stringify((() => {
  const card = document.querySelector(${JSON.stringify(WHATS_NEW_CARD)});
  return card && [...card.querySelectorAll("[data-message-line]")].map((line) => line.textContent);
})())`;

const NOTE_READ = `JSON.stringify(document.querySelector('[role="dialog"] [data-row] [aria-expanded="true"]')?.textContent ?? null)`;

const WHATS_NEW_WAIT_MS = 5_000;

const whatsNewShown = (browser, shown, waitMs) =>
  readUntil(
    () => browser.read(WHATS_NEW_SHOWN),
    (lines) => Boolean(lines) === shown,
    waitMs,
  );

const WINDOW_OPEN = `JSON.stringify(document.querySelector('[role="dialog"]')?.getAttribute("aria-label") ?? null)`;

const windowOpenedByItself = (browser) => readUntil(() => browser.read(WINDOW_OPEN), Boolean, WHATS_NEW_WAIT_MS);

const noteRead = (browser, shown) =>
  readUntil(
    () => browser.read(NOTE_READ),
    (note) => Boolean(note) === shown,
    WHATS_NEW_WAIT_MS,
  );

export const LAB_WHATS_NEW = labSpireGame("whats-new");

export const WHATS_NEW_STEPS = [
  {
    name: "note-waits-in-the-match",
    play: async ({ browser }) => {
      const onMap = await arrives(browser, "Map", "map");
      await skipTheTutorial(browser);
      return { onMap, opened: await windowOpenedByItself(browser) };
    },
    watchMs: 500,
    verify: ({ played, seen }) =>
      played.opened ? failed("a window opened by itself over the match", played) : inScene("map")({ seen }),
  },
  {
    name: "note-on-home",
    play: async (context) => {
      const left = await leaveByTheHud(context);
      return { left, lines: await whatsNewShown(context.browser, true, WHATS_NEW_WAIT_MS) };
    },
    watchMs: 500,
    verify: ({ played }) =>
      played.lines?.length === 2 ? completed(played) : failed("the newest note's card did not open on Home", played),
  },
  {
    name: "note-opens",
    play: async ({ browser }) => {
      browser.click(wordAt("news.open"));
      const note = await noteRead(browser, true);
      return { note, card: browser.read(WHATS_NEW_SHOWN) };
    },
    watchMs: 500,
    verify: ({ played }) =>
      !played.note
        ? failed("Open did not show the note over Home", played)
        : played.card
          ? failed("the card stayed under its note", played)
          : completed(played),
  },
  {
    name: "note-closes",
    play: async ({ browser }) => {
      browser.press("Escape");
      return { note: await noteRead(browser, false) };
    },
    watchMs: 500,
    verify: ({ played }) => (played.note ? failed("the note stayed open", played) : completed(played)),
  },
];

const REFUSAL_WAIT_MS = 2_000;

const WHEAT_SHORT_TIP = new RegExp(
  `^${wordTemplateAt("needsHave", ["(?<need>[0-9.,]+)", resourceName(ResourcesIds.Wheat, false), "(?<held>[0-9.,]+)"])} · (?<wait>${wordAt("noProduction")}|${wordTemplateAt("inTime", [".+"])})$`,
);

const wheatRefusalIn = (line) => {
  const read = line && WHEAT_SHORT_TIP.exec(line)?.groups;
  return read && { why: "food", held: read.held, need: read.need, wait: read.wait, text: line };
};

const shownWheatRefusal = (browser) => wheatRefusalIn(browser.read(ORDER_LINE));

async function pressBesideTheArmyForItsWheat({ browser }) {
  const armyAt = armyOnScreen(browser, PICKED_ARMY);
  if (!armyAt) return { refusal: null, aimed: "the army is not drawn on the view" };
  const pressed = [];
  for (const [dx, dy] of NEIGHBOUR_RING) {
    const at = [armyAt[0] + dx, armyAt[1] + dy];
    if (!onADesktop() && !onTheOpenMap(at)) continue;
    if (onADesktop()) browser.rightClick(at);
    else browser.tap(at);
    pressed.push(at);
    const refusal = await readUntil(
      () => shownWheatRefusal(browser),
      (shown) => shown?.why === "food",
      REFUSAL_WAIT_MS,
    );
    if (refusal?.why === "food") return { armyAt, pressed, refusal };
    if (!browser.observe().selection?.army) await pickTheSpireArmy({ browser });
  }
  return { armyAt, pressed, refusal: null };
}

function wheatRefusalSaysHowMuchAndWhen({ played }) {
  const { refusal } = played;
  if (!refusal) return failed("no tile beside the army was refused for its wheat", played);
  const held = Number(refusal.held);
  const need = Number(refusal.need);
  if (refusal.need === null || !(need > held))
    return failed("the wheat refusal says no amount against what is held", played);
  if (refusal.wait === null) return failed("the wheat refusal says nothing of when the realm will have it", played);
  return completed(played);
}

export const LAB_WHEAT_SHORT_STEPS = [
  { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
  { name: "wheat-refusal", play: pressBesideTheArmyForItsWheat, watchMs: 300, verify: wheatRefusalSaysHowMuchAndWhen },
];

export const LAB_SUPPLY_POST_STEPS = supplyPostSteps();

function supplyPostSteps() {
  const post = { offset: null };
  return [
    { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
    { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
    {
      name: "open-supply-post",
      play: (context) => openTheSupplyPost(context, post),
      watchMs: 0,
      verify: supplyPostOpen,
    },
    { name: "pick-army-again", play: pickTheSpireArmyFromTheDock, watchMs: 0, verify: spireArmyPicked },
    {
      name: "open-supply-post-with-army",
      play: (context) => openTheSupplyPostWithTheArmyPicked(context, post),
      watchMs: 0,
      verify: supplyPostOpenFromTheArmy,
    },
    { name: "open-reinforce", play: openTheReinforcement, watchMs: 0, verify: reinforceSheetOpen },
    {
      name: "reinforce-from-outpost",
      watchMs: 1000,
      play: async (context) => {
        const result = await reinforceWithMax(context);
        const calldata = context.browser.read(
          `JSON.stringify(window.__labChain?.sent.find(({command}) => command.kind === "ManageTroops")?.command.span)`,
        );
        return { ...result, calldata };
      },
      verify: ({ played }) => {
        if (!played.calldata || BigInt(played.calldata.at(-2)) !== 0n || BigInt(played.calldata.at(-1)) !== 711n)
          return failed("Reinforcement must name the Outpost", played);
        return armyReinforced({ played });
      },
    },
  ];
}

const VEIL_BOSS_NAMES = Object.values(VEIL_BOSSES).map(({ name }) => name);
const BOSS_TROOPS_LEFT = 5_000;

export const LAB_VEIL_BOSS_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "open-boss", play: openTheVeilBoss, watchMs: 0, verify: veilBossShown },
  { name: "pick-army", play: pickTheSpireArmyFromTheDock, watchMs: 0, verify: spireArmyPicked },
  clickToResultStep("beat-boss", "BattleGuard", attackFromTheSiteCard, ({ played, actionLatency }) => {
    const rows = (actionLatency.chainAnswers ?? []).filter(({ kind }) => kind === "BattleGuard").at(-1)?.answered ?? [];
    const army = rows.find(({ model }) => model === "ExplorerTroops")?.value;
    const left = army && (BigInt(army.troops.count) / 1_000_000_000n).toLocaleString("en-US");
    return left && played.forecast?.[0]?.includes(`→ ${left},`) ? { watch: "fought" } : undefined;
  }),
  { name: "power-won", play: lookAtThePowerWon, watchMs: 0, verify: powerShown },
  { name: "open-outpost", play: (context) => openTheSupplyPost(context), watchMs: 0, verify: supplyPostOpen },
];

async function lookAtThePowerWon({ browser, extraScreenshot }) {
  browser.press("Escape");
  const badge = await readUntil(() => browser.read(POWER_BADGE), Boolean, SHEET_WAIT_MS);
  extraScreenshot("power-won");
  return { badge, bar: browser.read(BOSS_BAR) };
}

function powerShown({ played }) {
  return played.badge && !played.bar
    ? completed(played)
    : failed("A beaten Veil boss must leave its power on the map, and its bar must go", played);
}

const CART = wordAt("cart.title");
const CART_WAITING = [1_200, 300].map(formatExact);

const ACHIEVEMENT_ROWS = `document.querySelectorAll("[data-achievement]").length`;

const PRIZE_POOLS = `JSON.stringify([...document.querySelectorAll("[data-prize-pool]")].map((pool) => [pool.dataset.prizePool, pool.dataset.joined]))`;

export const LAB_ACHIEVEMENTS_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "open-achievements", play: openTheAchievements, watchMs: 0, verify: achievementsShown },
  { name: "open-prizes", play: openThePrizes, watchMs: 0, verify: prizesShown },
];

async function openTheAchievements({ browser, extraScreenshot }) {
  openAchievements(browser);
  const rows = await readUntil(() => browser.read(ACHIEVEMENT_ROWS), Boolean, SHEET_WAIT_MS);
  extraScreenshot("achievements");
  return { rows };
}

async function openThePrizes({ browser, extraScreenshot }) {
  browser.click(wordAt("prizes.title"));
  const pools = await readUntil(
    () => browser.read(PRIZE_POOLS),
    (seen) => seen.length > 0,
    SHEET_WAIT_MS,
  );
  extraScreenshot("prizes");
  return { pools };
}

function prizesShown({ played }) {
  return played.pools.length === 3
    ? completed(played)
    : failed("LORDS prizes must open and show the three pools", played);
}

function achievementsShown({ played }) {
  return played.rows > 0 ? completed(played) : failed("Achievements must open and list what a Realm can reach", played);
}

export const LAB_CART_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
  {
    name: "gate",
    play: async ({ browser, extraScreenshot }) => {
      const before = extraScreenshot("castle");
      await panWithKeys(browser, ["KeyS"], 2_300);
      return { before };
    },
    watchMs: 1_400,
    verify: panned(inScene("hex")),
  },
  {
    name: "gate-close",
    play: async ({ browser }) => {
      await zoomTheMap(browser, -100, 9);
      await panWithKeys(browser, ["KeyS"], 1_200);
    },
    watchMs: 1_600,
    verify: inScene("hex"),
  },
  { name: "open-cart", play: openTheCart, watchMs: 0, verify: cartShown },
];

async function openTheCart({ browser, extraScreenshot }) {
  extraScreenshot("cart-chip");
  browser.click(CART);
  const state = await readUntil(
    () => browser.read(REINFORCE_STATE),
    ({ sheet }) => sheet === CART,
    SHEET_WAIT_MS,
  );
  extraScreenshot("cart");
  return { state };
}

function cartShown({ played }) {
  const { sheet, text } = played.state;
  return sheet === CART && CART_WAITING.every((amount) => text.includes(amount))
    ? completed(played)
    : failed("The cart's chip must open what waits at the gate", played);
}

const BOSS_BAR = `JSON.stringify(document.querySelector("[data-boss-bar]")?.textContent ?? null)`;
const POWER_BADGE = `JSON.stringify(document.querySelector("[data-power-badge]")?.textContent ?? null)`;

async function openTheVeilBoss(context) {
  const bar = context.browser.read(BOSS_BAR);
  const isTheBoss = ({ text }) => VEIL_BOSS_NAMES.some((name) => text?.includes(name));
  return { ...(await openBesideTheArmy(context, isTheBoss, "veil-boss")), bar };
}

function veilBossShown({ played }) {
  if (!played.found) return failed("No tile beside the army opens the Veil boss", played);
  if (played.bar) return failed("The Veil boss's points must stay off the map", played);
  if (!played.state.text.includes(formatPoints(13))) return failed("The Veil boss's card must show its points", played);
  return played.state.text.includes(BOSS_TROOPS_LEFT.toLocaleString("en-US"))
    ? completed(played)
    : failed("The Veil boss must show its troops", played);
}

async function openTheSupplyPost(context, post = { offset: null }) {
  const opened = await openBesideTheArmy(context, ({ sheet }) => SUPPLY_POST_SHEET.test(sheet ?? ""), "supply-post");
  if (opened.found) post.offset = opened.offset;
  return opened;
}

async function openBesideTheArmy({ browser, extraScreenshot }, isTheSheet, shot) {
  const armyAt = armyOnScreen(browser, PICKED_ARMY);
  browser.press("Escape");
  if (!armyAt) return { found: false };
  for (const [dx, dy] of NEIGHBOUR_RING) {
    browser.tap([armyAt[0] + dx, armyAt[1] + dy]);
    const state = await readUntil(() => browser.read(REINFORCE_STATE), isTheSheet, SHEET_WAIT_MS);
    if (isTheSheet(state)) {
      extraScreenshot(shot);
      return { found: true, offset: [dx, dy], state };
    }
    browser.press("Escape");
  }
  return { found: false };
}

async function pickTheSpireArmyFromTheDock(context) {
  context.browser.press("Escape");
  await readUntil(
    () => context.browser.armies(),
    (armies) => armies.length > 0,
    SHEET_WAIT_MS,
  );
  return pickTheSpireArmy(context);
}

async function openTheSupplyPostWithTheArmyPicked({ browser, extraScreenshot }, post) {
  const armyAt = armyOnScreen(browser, PICKED_ARMY);
  const picked = browser.observe().selection?.army?.id ?? null;
  if (!armyAt || !post.offset) return { found: false, picked, offset: post.offset };
  browser.tap([armyAt[0] + post.offset[0], armyAt[1] + post.offset[1]]);
  const state = await readUntil(
    () => browser.read(REINFORCE_STATE),
    (shown) => SUPPLY_POST_SHEET.test(shown.sheet ?? ""),
    SHEET_WAIT_MS,
  );
  const found = SUPPLY_POST_SHEET.test(state.sheet ?? "");
  if (found) extraScreenshot("supply-post-from-army");
  return { found, picked, state };
}

function supplyPostOpenFromTheArmy({ played }) {
  if (played.picked !== PICKED_ARMY)
    return failed(`army ${PICKED_ARMY} must be picked before the post is clicked`, played);
  if (!played.found) return failed("A click on the supply post with the army picked must open the post", played);
  return supplyPostOpen({ played });
}

function supplyPostOpen({ played }) {
  if (!played.found) return failed("No tile beside the army opens its supply post", played);
  const text = played.state.text ?? "";
  return text.includes(wordAt("supplyPost.inRange")) && text.includes(wordTemplateAt("supplyPost.beside", ["1"]))
    ? completed(played)
    : failed("The supply post must list the army beside it", played);
}

const TAP_MS = 80;

const HOLD_MS = 800;

async function selectTheRealm({ browser, devTools }) {
  await parkThePointer(browser);
  const token = browser.read(REALM_TOKEN);
  if (!token) return { token, tapped: null };
  for (const below of REALM_TILE_BELOW_TOKEN_PX) {
    const tapped = [token[0], token[1] + below];
    if (!onADesktop()) await touchAt(devTools, tapped, TAP_MS);
    else browser.tap(tapped);
    const selected = await readUntil(
      () => browser.read(REINFORCE_STATE).structure,
      (structure) => structure === LAB_REALM,
      HOVER_WAIT_MS,
      { everyMs: HOVER_POLL_MS },
    );
    if (selected === LAB_REALM) return { token, tapped };
  }
  return { token, tapped: null };
}

function realmSelected({ played }) {
  if (!played.token) return failed("the map draws no token for the player's realm", played);
  return played.tapped ? completed(played) : failed("no tap under the realm's token selected it", played);
}

async function openTheReinforcement({ browser, devTools }) {
  if (onADesktop()) await parkThePointer(browser);
  const army = browser.read(ARMY_TILES)[PICKED_ARMY];
  if (!army) return { army: null, state: null };
  if (!onADesktop()) await touchAt(devTools, army, HOLD_MS);
  else browser.rightClick(army);
  const state = await readUntil(
    () => browser.read(REINFORCE_STATE),
    (shown) => shown.sheet !== null,
    MERGE_WAIT_MS,
  );
  return { army, state };
}

function reinforceSheetOpen({ played }) {
  if (!played.army) return failed("the map draws no token for the realm's army", played);
  if (!played.state?.sheet?.startsWith("Reinforce "))
    return failed(`the right-click on the army opened ${played.state?.sheet ?? "no card"}`, played);
  return completed({ sheet: played.state.sheet, buttons: played.state.buttons });
}

const isReinforceVerb = (name) => name === wordAt("reinforce.verb");

const SUPPLY_POST_SHEET = new RegExp(`^${wordAt("supplyPost.title")}`, "i");

async function reinforceWithMax({ browser, extraScreenshot }) {
  const unchosen = browser.read(REINFORCE_STATE);
  browser.click("Max");
  const chosen = await readUntil(
    () => browser.read(REINFORCE_STATE),
    (shown) => shown.text !== unchosen.text && shown.buttons.some(isReinforceVerb),
    SHEET_WAIT_MS,
  );
  extraScreenshot("max");
  const verb = chosen.buttons.find(isReinforceVerb);
  if (verb) browser.click(verb);
  const after = await readUntil(
    () => browser.read(REINFORCE_STATE),
    (shown) =>
      shown.sent.includes("ManageTroops") && !shown.armyToken?.endsWith(ARMY_BEFORE_REINFORCE.toLocaleString("en-US")),
    MERGE_WAIT_MS,
  );
  return { chosen: chosen.text, after };
}

function armyReinforced({ played }) {
  const { after } = played;
  if (!after.sent.includes("ManageTroops")) return failed("Reinforce sent no troop command", played);
  const troops = Number((after.armyToken ?? "").replace(/^T\d/, "").replaceAll(",", ""));
  if (!(troops > ARMY_BEFORE_REINFORCE))
    return failed(`the army's token reads ${after.armyToken} after the reinforcement`, played);
  if (after.buttons.some(isReinforceVerb)) return failed("the Reinforce sheet stays open after the answer", played);
  const moved = troopChange(after.reinforced);
  const paid = {
    knights: balanceChange(after.reinforced, ResourcesIds.Knight),
    wheat: balanceChange(after.reinforced, ResourcesIds.Wheat),
  };
  const balanceLeft = (resource) =>
    BigInt(
      after.reinforced.answered.find(
        ({ model, value }) => model === "ResourceBalance" && Number(value.resource_type) === resource,
      )?.value.balance ?? -1,
    );
  const wheatLeft = balanceLeft(ResourcesIds.Wheat);
  const army = after.reinforced.answered.find(({ model }) => model === "ExplorerTroops")?.value.troops;
  if (!army?.stamina.Inline) return failed("Missing the reinforced army's stamina", played);
  const rules = release.definition.rules.troop_stamina_config;
  const reveals = BigInt(army.stamina.Inline.amount) / BigInt(rules.stamina_explore_stamina_cost);
  const wheatForReveals = BigInt(troops) * reveals * BigInt(rules.stamina_explore_wheat_cost);
  if (
    moved !== BigInt(troops - ARMY_BEFORE_REINFORCE) * BigInt(RESOURCE_PRECISION) ||
    balanceLeft(ResourcesIds.Knight) !== 0n ||
    paid.knights !== -moved ||
    paid.wheat !== -WHEAT_PER_TROOP * moved ||
    wheatLeft < wheatForReveals
  )
    return failed(
      `the chain moved ${moved} troops for ${paid.knights} knights and ${paid.wheat} wheat, leaving ${wheatLeft} wheat`,
      played,
    );
  return completed({ chosen: played.chosen, sent: after.sent, troops, panel: after.sheet });
}

export const LAB_AFTER_BATTLE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
  { name: "hover-army", play: hoverTheArmyAtRest, watchMs: 0, verify: survivorPlateOpens },
];

export const LAB_CAMP_FIGHT_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheArmyAndReadTheCamera, watchMs: 0, verify: cameraWentToTheArmy },
  {
    name: "open-the-fight",
    play: openTheCampsCardUntil(offersAttack),
    watchMs: 0,
    verify: fightCardFramesBothSides,
  },
  { name: "attack", play: attackTheCamp, watchMs: 0, verify: campClearedCameraStill },
];

export const LAB_CAMP_FAR_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheArmyAndReadTheCamera, watchMs: 0, verify: cameraWentToTheArmy },
  { name: "open-the-far-card", play: openTheCampsCardUntil(showsBothSides), watchMs: 0, verify: farCardForecasts },
];

export const SITE_EFFECT_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheArmyAndReadTheCamera, watchMs: 0, verify: cameraWentToTheArmy },
  {
    name: "site-effects-card",
    play: async (context) => {
      const state = FIGHT_STATE.replaceAll(`structure:${LAB_CAMP}`, `structure:${7 * 2 ** 32 + LAB_CAMP}`);
      const opened = await openTheCampsCardUntil(showsBothSides, state)(context);
      const text = context.browser.read(
        `JSON.stringify([...document.querySelectorAll('${FIGHT_PLACES}')].filter(node => node.getBoundingClientRect().width).map(node => node.textContent).join(' '))`,
      );
      return { opened, text };
    },
    watchMs: 0,
    verify: ({ played }) =>
      played.opened.after.fight.sides.some((side) => side.includes(formatExact(1_150))) &&
      [formatExact(1_875), formatShort(1_875)].some((pay) => played.text.includes(pay))
        ? completed(played)
        : failed("The camp must show 1,150 guards and the payout raised by a quarter", played),
  },
];

const LAB_CAMP = 710;

const FIGHT_STATE = `JSON.stringify({
  camera: window.__eternumMapSelection?.camera ?? null,
  army: window.__eternumMapSelection?.army ?? null,
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  buttons: [...(document.querySelector("[data-kit-sheet]")?.querySelectorAll("button") ?? [])].map((button) => button.getAttribute("aria-label") || button.textContent.trim()),
  fight: ${OFFERED_FIGHT},
  sent: (window.__labChain?.sent ?? []).map(({ command }) => command.kind),
  armyToken: document.querySelector('${labelCount(`army:${PICKED_ARMY}`)}')?.dataset.strength ?? null,
  counts: ${visibleFightCounts(labelFace(`army:${PICKED_ARMY}`), labelFace(`structure:${LAB_CAMP}`))},
  campToken: ${tileOfFace(`document.querySelector('${labelFace(`structure:${LAB_CAMP}`)}')`, TILE_BELOW_TOKEN_PX)},
})`;

async function pickTheArmyAndReadTheCamera({ browser }) {
  browser.hover(POINTER_PARKED);
  const before = browser.read(FIGHT_STATE).camera;
  const picked = await pickTheSpireArmy({ browser });
  const onTheArmy = (shown) =>
    shown.camera && shown.army && hexesApart(shown.camera, shown.army.hex) <= FRAMED_WITHIN_HEXES;
  const after = await readUntil(() => browser.read(FIGHT_STATE), onTheArmy, SPIRE_WAIT_MS);
  return { ...picked, before, after };
}

function cameraWentToTheArmy({ played }) {
  const { before, after } = played;
  if (!played.army) return failed(`no army on the HUD selects army ${PICKED_ARMY}`, played);
  if (!after.camera || !after.army) return failed("the page reports no camera or no selected army", played);
  if (hexesApart(after.camera, after.army.hex) > FRAMED_WITHIN_HEXES)
    return failed(`the camera looks at ${JSON.stringify(after.camera)}, away from the army`, played);
  return completed({ before, after: after.camera, army: after.army.hex });
}

const UNDER_THE_CARD_PX = [70, 160];

const underTheCard = (token) => token && token[1] >= UNDER_THE_CARD_PX[0] && token[1] <= UNDER_THE_CARD_PX[1];

async function panTheCampUnderTheCard(browser, state = FIGHT_STATE) {
  const readCamp = () => browser.read(state).campToken;
  await panInto(browser, 0, ACROSS_THE_PHONE_PX, ["KeyA", "KeyD"], readCamp);
  await panInto(browser, 1, UNDER_THE_CARD_PX, ["KeyW", "KeyS"], readCamp);
}

function offersAttack(shown) {
  return shown.fight.attacks && shown.counts.length === 2;
}

function showsBothSides(shown) {
  return shown.fight.sides.length === 2;
}

function openTheCampsCardUntil(ready, requestedState) {
  return async ({ browser, extraScreenshot }) => {
    const state = requestedState ?? FIGHT_STATE;
    if (!onADesktop()) await panTheCampUnderTheCard(browser, state);
    const before = browser.read(state);
    if (!before.campToken) return { before, after: before };
    extraScreenshot("before-fight");
    if (onADesktop()) browser.rightClick(before.campToken);
    else browser.tap(before.campToken);
    const after = await readUntil(() => browser.read(state), ready, MERGE_WAIT_MS);
    extraScreenshot("fight-card");
    return { before, after };
  };
}

function farCardForecasts({ played }) {
  const { before, after } = played;
  if (!before.campToken) return failed("the map draws no token for the camp", played);
  if (!showsBothSides(after)) return failed("the camp's card shows no fight", played);
  if (after.fight.sides.some((side) => side.endsWith("—")))
    return failed(`no forecast: ${after.fight.sides.join(" · ")}`, played);
  if (after.fight.canAttack) return failed("Attack can be pressed from out of reach", played);
  return completed({ sheet: after.sheet, sides: after.fight.sides, buttons: after.buttons });
}

function fightCardFramesBothSides({ played }) {
  const { before, after } = played;
  if (!before.campToken) return failed("the map draws no token for the camp", played);
  if (!onADesktop() && !underTheCard(before.campToken))
    return failed("the camp could not be panned under where its card opens", played);
  if (!after.fight.attacks) return failed("the camp's card offers no Attack", played);
  if (!before.camera) return failed("the page reports no camera", played);
  if (after.counts.length !== 2)
    return failed("Both counts must clear the forecast and match its starting forces", played);
  if (onADesktop() && !sameHex(before.camera, after.camera))
    return failed(`opening the fight moved the camera from ${JSON.stringify(before.camera)}`, played);
  return completed({ camera: after.camera, sheet: after.sheet, buttons: after.buttons });
}

const forecastLeft = ({ fight }) => /→ (\d+(?:,\d{3})*)/.exec(fight.sides[0] ?? "")?.[1];

async function attackTheCamp({ browser, extraScreenshot }) {
  const before = browser.read(FIGHT_STATE);
  const left = forecastLeft(before);
  const attack = before.fight.attacks;
  if (attack) browser.click("Attack");
  const after = await readUntil(
    () => browser.read(FIGHT_STATE),
    (shown) => shown.sent.includes("BattleGuard") && shown.campToken === null && shown.armyToken?.includes(left),
    MERGE_WAIT_MS,
  );
  extraScreenshot("cleared-camp");
  await watchFor(CAMERA_REPORT_MS);
  return { attack, left, before, after, settled: browser.read(FIGHT_STATE) };
}

function campClearedCameraStill({ played }) {
  const { left, before, after, settled } = played;
  if (!played.attack) return failed("no Attack to press", played);
  if (!left) return failed("the fight forecasts no count for the army", played);
  if (!after.sent.includes("BattleGuard")) return failed("Attack sent no BattleGuard", played);
  if (after.campToken !== null) return failed("the camp still stands on the map", played);
  if (!settled.armyToken?.includes(left))
    return failed(`the army's token reads ${settled.armyToken}, its forecast ${left}`, played);
  if (!before.camera) return failed("the page reports no camera", played);
  if (!sameHex(before.camera, settled.camera))
    return failed(`the fight moved the camera from ${JSON.stringify(before.camera)}`, played);
  return completed({
    camera: { before: before.camera, after: settled.camera },
    army: settled.armyToken,
    sent: after.sent,
  });
}

export const LAB_HOVER_ZOOM_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
  { name: "hover-every-zoom", play: hoverEveryArmyAtEveryZoom, watchMs: 0, verify: armiesAnswerAtEveryZoom },
];

export const LAB_HIGH_GROUND_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 1_500, verify: spireArmyPicked },
  { name: "lit-tiles-on-ground", play: readTheLitTiles, watchMs: 0, verify: litTilesClearTheirGround },
  { name: "army-on-ground", play: readTheArmies, watchMs: 0, verify: armiesStandOnTheirGround },
  { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
];

const LIT_PLATES = `JSON.stringify(window.__gameRenderer?.worldmapScene?.highlightHexManager.getDebugState() ?? null)`;

const STANDING_ARMIES = `JSON.stringify(window.__gameRenderer?.worldmapScene?.armyManager.getDebugState().armies ?? null)`;

const PLATE_FLOAT_LIMIT = 0.06;

async function readTheLitTiles({ browser, extraScreenshot }) {
  const lit = await readUntilStill(() => browser.read(LIT_PLATES), SHEET_WAIT_MS);
  extraScreenshot("lit");
  return { plates: lit?.plates ?? null, explores: lit?.exploreCount ?? 0 };
}

function litTilesClearTheirGround({ played }) {
  const { plates, explores } = played;
  if (!plates) return failed("the page does not report its world (window.__gameRenderer): no plate measured");
  if (plates.length === 0) return failed("the selected army is offered no lit tile");
  if (explores === 0) return failed("the selected army is offered no tile to explore: no plate on the fog's floor");
  const buried = plates.filter((plate) => plate.lowest <= 0);
  const floating = plates.filter((plate) => plate.highest > PLATE_FLOAT_LIMIT);
  const clearance = {
    lowest: Math.min(...plates.map((plate) => plate.lowest)),
    highest: Math.max(...plates.map((plate) => plate.highest)),
  };
  if (buried.length > 0)
    return failed(`${buried.length} of ${plates.length} lit plates lie under their own ground`, { buried, clearance });
  if (floating.length > 0)
    return failed(`${floating.length} of ${plates.length} lit plates float over their tile`, { floating, clearance });
  return completed({ plates: plates.length, clearance });
}

async function readTheArmies({ browser }) {
  return { armies: browser.read(STANDING_ARMIES) };
}

function armiesStandOnTheirGround({ played }) {
  const { armies } = played;
  if (!armies?.length) return failed("the page reports no army standing on the map");
  const sunk = armies.filter((army) => army.overGround < 0);
  const floating = armies.filter((army) => army.overGround > PLATE_FLOAT_LIMIT);
  if (sunk.length > 0) return failed(`${sunk.length} of ${armies.length} armies stand under their ground`, { sunk });
  if (floating.length > 0)
    return failed(`${floating.length} of ${armies.length} armies float over their ground`, { floating });
  return completed({ armies });
}

const MODEL_SHARES = [0.2, 0.6, 1];

const onTheModel = ({ tile, top }, share) => {
  const inside = Math.min(share, 1 - 1 / Math.max(1, Math.hypot(top.x - tile.x, top.y - tile.y)));
  return { x: tile.x + (top.x - tile.x) * inside, y: tile.y + (top.y - tile.y) * inside };
};

const ZOOM_STEPS_MAX = 14;

const armyLabels = (seen) =>
  [...(seen?.things ?? []), ...(seen?.models ?? [])].filter((thing) => thing.key?.startsWith("army:"));

async function hoverEveryArmyAtEveryZoom({ browser, extraScreenshot }) {
  for (let press = 0; press < ESCAPES_TO_DESELECT; press += 1) browser.press("Escape");
  await zoomTheMap(browser, -100, ZOOM_IN_NOTCHES);
  const page = browser.read("JSON.stringify({ width: innerWidth, height: innerHeight })");
  const offsetOf = ({ x, y }) => [Math.round(x - page.width / 2), Math.round(y - page.height / 2)];
  const zooms = [];
  for (let notch = 0; notch <= ZOOM_STEPS_MAX; notch += 1) {
    await parkThePointer(browser);
    const distance = browser.observe().worldmapDistance;
    const armies = [];
    for (const rest of armyLabels(browser.read(PLATES_EXPRESSION))) {
      const hovers = [];
      for (const share of rest.over ? MODEL_SHARES : []) {
        browser.hover(offsetOf(onTheModel(rest.over, share)));
        const readArmy = () => armyLabels(browser.read(PLATES_EXPRESSION)).find((thing) => thing.key === rest.key);
        const first = await readUntil(readArmy, (label) => label?.open === true, HOVER_WAIT_MS * 2, {
          everyMs: HOVER_POLL_MS,
        });
        const seen = first?.open ? await readUntilStill(readArmy, HOVER_WAIT_MS, { everyMs: HOVER_POLL_MS }) : first;
        const anchor = seen?.open && againstTheirThings({ things: [seen] });
        hovers.push({
          share,
          opened: seen?.open === true,
          onModel: Boolean(anchor && anchor.standing.length && !anchor.off.length),
        });
      }
      await parkThePointer(browser);
      armies.push({ key: rest.key, hovers });
    }
    extraScreenshot(`zoom-${notch}`);
    zooms.push({ distance, armies });
    if (Math.abs(distance - FARTHEST_CAMERA_DISTANCE) <= CLOSEST_DISTANCE_TOLERANCE) break;
    await zoomTheMap(browser, 100, 1);
  }
  return { zooms };
}

function armiesAnswerAtEveryZoom({ played }) {
  const { zooms } = played;
  const near = (distance, target) => Math.abs(distance - target) <= CLOSEST_DISTANCE_TOLERANCE;
  if (!near(zooms[0]?.distance, CLOSEST_CAMERA_DISTANCE) || !near(zooms.at(-1)?.distance, FARTHEST_CAMERA_DISTANCE))
    return failed("the camera did not step from the closest zoom to the farthest", played);
  const picked = `army:${PICKED_ARMY}`;
  const undrawn = zooms.filter((zoom) => !zoom.armies.some((army) => army.key === picked && army.hovers.length > 0));
  if (undrawn.length > 0)
    return failed(`army ${PICKED_ARMY}'s model is not read at ${undrawn.length} zooms`, {
      ...played,
      undrawn,
    });
  const readAt = (test) =>
    zooms.flatMap((zoom) => zoom.armies.filter(test).map((army) => ({ distance: zoom.distance, ...army })));
  const off = readAt((army) => army.hovers.some((hover) => hover.opened && !hover.onModel));
  if (off.length > 0) return failed(`${off.length} army plates stand off their models`, { ...played, off });
  const closed = readAt((army) => army.hovers.some((hover) => !hover.opened));
  return closed.length === 0
    ? completed(played)
    : failed(`hovering an army's model opens no plate ${closed.length} times`, { ...played, closed });
}

async function pressMerge({ browser }) {
  const before = browser.read(MERGE_STATE);
  const merge = before.buttons.find((text) => text.startsWith(wordAt("transferTroops.merge")));
  if (merge) browser.click(merge);
  const asked = await readUntil(
    () => browser.read(MERGE_STATE),
    (shown) => shown.sent.length > 0 || shown.question !== null,
    MERGE_WAIT_MS,
  );
  const confirm = asked.question;
  const confirmButton = confirm && browser.read(MERGE_CONFIRM_BUTTON);
  if (confirmButton) browser.tap(confirmButton.offset);
  const after = await readUntil(
    () => ({ ...browser.read(MERGE_STATE), armies: browser.armies() }),
    (shown) => shown.destroyed.length === 1 && shown.armies.length === 1,
    MERGE_WAIT_MS,
  );
  return { merge, confirm, before, after };
}

function mergedIntoTheTapped({ played }, confirm) {
  if (!played.merge) return failed("no Merge to press", played);
  if (played.confirm !== confirm)
    return failed(
      confirm ? `the merge never asked "${confirm}"` : `a merge that loses no training asked "${played.confirm}"`,
      played,
    );
  if (!played.after.sent.includes("ManageTroops")) return failed("Merge sent no troop transfer", played);
  if (played.after.destroyed.length !== 1) return failed("the chain's answer destroyed no army", played);
  if (played.after.destroyed[0] !== PICKED_ARMY)
    return failed(`the merge kept the army picked, not army ${played.after.destroyed[0]} it was merged into`, played);
  if (played.after.armies.length !== 1)
    return failed(`the HUD lists ${played.after.armies.length} armies after the merge`, played);
  return completed({
    merge: played.merge,
    confirm: played.confirm,
    sent: played.after.sent,
    destroyed: played.after.destroyed[0],
    left: played.after.armies,
  });
}

async function hoverAndRead(browser, extraScreenshot, offset, name) {
  await parkThePointer(browser);
  browser.hover(offset);
  const plates = await readUntil(
    () => browser.read(PLATES_EXPRESSION),
    (shown) => openArmyPlates(shown).length > 0,
    HOVER_WAIT_MS * 2,
    { everyMs: HOVER_POLL_MS },
  );
  return { plates, shot: extraScreenshot(name) };
}

async function hoverTheTileOf({ browser, extraScreenshot }, tiles, which) {
  const [emptied] = browser.read(MERGE_STATE).destroyed;
  const survivor = Object.keys(tiles.byArmy ?? {})
    .map(Number)
    .find((id) => id !== emptied);
  const offset = tiles.byArmy?.[which === "survivor" ? survivor : emptied];
  if (!offset) return { which, survivor, emptied, offset: null };
  return { which, survivor, emptied, offset, ...(await hoverAndRead(browser, extraScreenshot, offset, which)) };
}

async function hoverTheArmyAtRest({ browser, extraScreenshot }) {
  for (let press = 0; press < ESCAPES_TO_DESELECT; press += 1) browser.press("Escape");
  await parkThePointer(browser);
  const offset = browser.read(ARMY_TILES)[PICKED_ARMY] ?? null;
  const selected = browser.observe().selection?.army ?? null;
  if (!offset) return { survivor: PICKED_ARMY, offset, selected };
  return { survivor: PICKED_ARMY, offset, selected, ...(await hoverAndRead(browser, extraScreenshot, offset, "army")) };
}

const openArmyPlates = (plates) =>
  (plates?.things ?? []).filter((thing) => thing.kind === "plate" && thing.open && thing.key?.startsWith("army:"));

function survivorPlateOpens({ played }) {
  const opened = openArmyPlates(played.plates).map(({ key, text }) => ({ key, text }));
  const shown = { survivor: played.survivor, offset: played.offset, selected: played.selected, opened };
  if (!played.offset) return failed(`no token drawn for army ${played.survivor}`, shown);
  return opened.some(({ key }) => key === `army:${played.survivor}`)
    ? completed(shown)
    : failed(`hovering army ${played.survivor}'s tile opens no plate for it`, shown);
}

function noArmyPlateOpens({ played }) {
  const opened = openArmyPlates(played.plates).map(({ key, text }) => ({ key, text }));
  const shown = { survivor: played.survivor, emptied: played.emptied, offset: played.offset, opened };
  if (!played.offset) return failed("no tile noted for the emptied army", shown);
  return opened.length === 0 ? completed(shown) : failed("the emptied tile opens an army's plate", shown);
}

const CAMERA_REPORT_MS = 1_000;

export const FAR_PLACE_STEPS = [
  { name: "enter-on-map", watchMs: 8_000, verify: inScene("map") },
  { name: "open-far-realm", play: openTheFarPlace("structure"), watchMs: 0, verify: openedTheFarPlace("structure") },
  { name: "leave-far-realm", play: leaveTheFarVisit, watchMs: 0, verify: leftForHome },
  { name: "open-far-army", play: openTheFarPlace("army"), watchMs: 0, verify: openedTheFarPlace("army") },
  { name: "leave-far-army", play: leaveTheFarVisit, watchMs: 0, verify: leftForHome },
];

export const everyStock = (tiles) => tiles.includes("fragments") && tiles.includes("lords") && tiles.length > 2;

const FAR_PLACES = { structure: 8, army: 211 };

const farPlaceChip = (kind) => `[data-chat-pane] [data-place-key$="/${kind}:${FAR_PLACES[kind]}"]`;

const FAR_PLACE_WAIT_MS = 20_000;

const farPlaceReading = (kind) => `JSON.stringify({
  chip: Boolean(document.querySelector(${JSON.stringify(farPlaceChip(kind))})),
  scopes: window.__labChain?.scopes ?? [],
  selection: {
    structure: window.__eternumMapSelection?.structure ?? null,
    army: window.__eternumMapSelection?.army ?? null,
    hex: window.__eternumMapSelection?.hex ?? null,
    camera: window.__eternumMapSelection?.camera ?? null,
  },
})`;

const placeHex = (kind, selection) => (kind === "army" ? selection.army?.hex : selection.hex) ?? null;

const placeSelected = (kind, selection) =>
  selection[kind]?.id === FAR_PLACES[kind] && placeHex(kind, selection) !== null;

function openTheFarPlace(kind) {
  return async ({ browser }) => {
    if (!browser.read(farPlaceReading(kind)).chip) await openPlace(browser, HUD_WORDS.chat);
    const before = await readUntil(
      () => browser.read(farPlaceReading(kind)),
      (shown) => shown.chip,
      SHEET_WAIT_MS,
    );
    if (!before.chip) return { before, after: null };
    browser.run(["click", farPlaceChip(kind)]);
    const after = await readUntil(
      () => browser.read(farPlaceReading(kind)),
      (shown) => placeSelected(kind, shown.selection),
      FAR_PLACE_WAIT_MS,
    );
    return { before, after };
  };
}

export function openedTheFarPlace(kind) {
  return ({ seen, played }) => {
    if (seen.scene !== "map" || seen.rendered !== "map")
      return failed(
        `expected the map, saw the route on ${seen.scene ?? "no scene"}, ${seen.rendered ?? "no scene"} drawn`,
      );
    if (!played.after) return failed("the message's place was not there to press", played);
    const carried = (scope) => (kind === "army" ? scope.armies : scope.structures).includes(FAR_PLACES[kind]);
    const atPress = played.before.scopes.at(-1);
    if (!atPress || atPress.visit !== null || carried(atPress))
      return blocked("the place was in view before the press: nothing out of view to open", played);
    const served = played.after.scopes.slice(played.before.scopes.length);
    if (!served.some((scope) => scope.visit !== null && carried(scope)))
      return failed("no visit brought the place into the stream", played);
    const { selection } = played.after;
    if (selection[kind]?.id !== FAR_PLACES[kind]) return failed(`the ${kind} was not selected`, played);
    const hex = placeHex(kind, selection);
    if (!hex) return failed(`the selected ${kind} stands nowhere on the map`, played);
    if (selection.camera?.col !== hex.col || selection.camera?.row !== hex.row)
      return failed(`the camera is not on the ${kind}`, played);
    return completed(played);
  };
}

async function leaveTheFarVisit(input) {
  const played = await leaveTheVisit(input);
  const scopes = await readUntil(
    () => input.browser.read(farPlaceReading("structure")).scopes,
    (shown) => shown.at(-1)?.visit === null,
    FAR_PLACE_WAIT_MS,
  );
  return { ...played, scopes };
}

export function leftForHome({ seen, played }) {
  const last = played.scopes.at(-1);
  if (!last || last.visit !== null) return failed("the stream still follows the visit", played);
  if (last.structures.includes(FAR_PLACES.structure) || last.armies.includes(FAR_PLACES.army))
    return failed("the visited realm or its army stayed in the stream", played);
  return homeAgain({ seen, played });
}

export async function reloadUntilPlayable(browser) {
  const before = browser.observe().timeOrigin;
  browser.run(["reload"]);
  await waitFor(browser, (seen) => seen.timeOrigin !== before && seen.playable, PLAYABLE_WAIT_MS);
}
