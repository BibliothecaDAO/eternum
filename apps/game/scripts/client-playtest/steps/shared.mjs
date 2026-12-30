import { sharedWords, aspects, DEEP_BEASTS, deepSites, layerName, ordersOfAspect } from "@bibliothecadao/types";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { blocked, completed, failed, judgeExplore, refusalErrors } from "../evidence.mjs";
import { MAP_CAMERA, sameCameraHex } from "../../proof-wait.mjs";
import { readUntil, readUntilStill, watchFor } from "../wait.mjs";
import { wordAt, wordTemplateAt } from "../../words-table.mjs";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json" with { type: "json" };
import {
  nativeOathConstants as oathRules,
  nativeResearchConstants as researchRules,
} from "../../../../../contracts/l3/world-native/schema/balance.gen.ts";
import { VIEWPORT } from "../browser-session.mjs";
import { declineStandingPopup, ENTRY_BUTTON, findGameEntry } from "../player-entry.mjs";
import { allApplied, gameShardOf, receiptsOf, SENT_ACTIONS, sentSince } from "../chain-receipts.mjs";
import { judgeClickToResult, measureClickToResult } from "../click-latency.mjs";
import { proveResultOnScreen, startResultCapture } from "../result-capture.mjs";
import { measureFrameChanges, recordFrames } from "../frames.mjs";
import { boxOfFace, KEY_OF_FACE, labelCount, labelFace, labelFaces, LABELS_LAYER, tileOfFace } from "../map-labels.mjs";
import { FIGHT_OFFERED } from "../offered-fight.mjs";
import { judgePlates, PLATES_EXPRESSION } from "../plates.mjs";
import { DESKTOP_MIN_WIDTH } from "../hud-layout.mjs";

export const VEIL = layerName(1);

const REGION_TILES = release.definition.settlement.spacing;

const LAB_REALM_COLUMN = 6;

const LAB_ASPECT_COLUMN = 0;

const LAB_DEEP_COLUMN = 0;

const LAB_LAYER_COLUMNS = [LAB_REALM_COLUMN, LAB_REALM_COLUMN, LAB_ASPECT_COLUMN, LAB_DEEP_COLUMN];

export const regionOf = (hex) =>
  hex && { column: Math.floor(hex.col / REGION_TILES), layer: Math.floor(hex.row / REGION_TILES) % 4 };

export const regionCentre = (hex) => {
  const centre = (n) => Math.floor(n / REGION_TILES) * REGION_TILES + Math.floor(REGION_TILES / 2);
  return { col: centre(hex.col), row: centre(hex.row) };
};

export const onTheRealmsOwnMap = (hex, layer) => {
  const region = regionOf(hex);
  return region !== null && region.layer === layer && region.column === LAB_LAYER_COLUMNS[layer];
};

export const SCENE_WAIT_MS = 15_000;

const SCENE_HOLD_MS = 3_000;

export const PLACE_PRESSES = 2;

export const PLAYABLE_WAIT_MS = 30_000;

export const DEPLOY = wordAt("deployWord");

const PLACE_WORDS = { Map: [wordAt("world"), layerName(0)], Realm: [wordAt("realm")] };

const ONLY_LAYER = `[data-place-pill]:not([aria-expanded])[aria-label^="${wordAt("mapView")}, "]`;

export const CONTROL_ROLES = { button: 'button, [role="button"]', tab: '[role="tab"]' };

export const POLL_MS = 500;

export const TAP_PASSES = 2;

export const ORDER_SEND_WAIT_MS = 10_000;

export const ORDER_OUTCOME_WAIT_MS = 30_000;

export const HOVER_WAIT_MS = 400;

export const HOVER_POLL_MS = 100;

export const ESCAPES_TO_DESELECT = 3;

const REFUSAL_LOG_MS = 3_000;

const REFUSAL_LINES_GAP_MS = 500;

const PAN_VIEW_CHANGE_MIN = 6;

export const ZOOM_IN_NOTCHES = 15;

export const CLOSEST_CAMERA_DISTANCE = 10;

export const CLOSEST_DISTANCE_TOLERANCE = 0.05;

export const FARTHEST_CAMERA_DISTANCE = 45;

export const BURST_SELECT_WAIT_MS = 5_000;

const STILL_FRAMES_MS = 6_000;

const STILL_FRAMES_MIN = 30;

export const NEIGHBOUR_RING = [
  [65, -95],
  [137, 0],
  [70, 100],
  [-75, 100],
  [-135, 0],
  [-67, -95],
];

export const HUD_WORDS = {
  menu: wordAt("menu"),
  season: wordAt("seasonWord"),
  feed: wordAt("events.feed"),
  research: wordAt("research"),
  close: wordAt("close"),
  chat: wordAt("chatWord"),
  shop: wordAt("shop.title"),
  settings: wordAt("settingsWord"),
  today: wordAt("todayWord"),
  skipTutorial: wordAt("opening.skipTutorial"),
  showLesson: wordAt("opening.showLesson"),
  showEnemy: wordAt("opening.showEnemy"),
};

const PHONE_PLACE_PRESSES = {
  [HUD_WORDS.research]: (browser) => browser.tapPlace(HUD_WORDS.research),
  [HUD_WORDS.season]: (browser) => browser.tapPlace(HUD_WORDS.season),
  [HUD_WORDS.settings]: async (browser) => {
    const tile = `section[aria-label="${HUD_WORDS.menu}"] button[aria-label="${HUD_WORDS.settings}"]`;
    if (!browser.read(`Boolean(document.querySelector('${tile}'))`)) browser.tapPlace(HUD_WORDS.menu);
    await readUntil(() => browser.read(`Boolean(document.querySelector('${tile}'))`), Boolean, SHEET_WAIT_MS);
    browser.run(["click", tile]);
  },
};

const CHAT_BAR = "[data-chat-strip]";
const CHAT_CLOSE = `[data-chat-pane] button[aria-label="${HUD_WORDS.close}"]`;

export const chatFold = () => (onADesktop() ? CHAT_BAR : CHAT_CLOSE);

export async function openPlace(browser, word) {
  if (word === HUD_WORDS.feed || word === HUD_WORDS.chat) {
    const feed = word === HUD_WORDS.feed;
    const pane = feed ? "[data-feed-pane]" : "[data-chat-pane]";
    if (browser.read(`Boolean(document.querySelector('${pane}'))`)) return;
    if (!browser.read("Boolean(document.querySelector('[data-feed-pane], [data-chat-pane]'))")) {
      if (onADesktop()) browser.run(["click", CHAT_BAR]);
      else browser.tapPlace(HUD_WORDS.chat);
      if (!feed) return;
      await readUntil(
        () => browser.read("Boolean(document.querySelector('[data-chat-pane]'))"),
        Boolean,
        SHEET_WAIT_MS,
      );
    }
    browser.clickTab(word);
  } else if (onADesktop()) browser.tapPlace(word);
  else await PHONE_PLACE_PRESSES[word](browser);
}

export const FRONTIER = { mode: "frontier" };

export const stillMapSteps = ({ opening, onMap }) => [
  ...opening,
  { name: "still-medium", play: recordTheStillMap, watchMs: 0, verify: recordedStill(onMap) },
  { name: "zoom-in", play: zoomAllTheWayIn, watchMs: 5_000, verify: zoomedAllTheWayIn(onMap) },
  { name: "still-close", play: recordTheStillMap, watchMs: 0, verify: recordedStill(onMap) },
];

export const frozenSunStillMapSteps = ({ opening, onMap }) => [
  ...opening,
  { name: "freeze-sun", play: holdTheSun, watchMs: 3_000, verify: heldTheSun(onMap) },
  ...stillMapSteps({ opening: [], onMap }),
];

export const ENTER_ON_MAP = {
  name: "enter-on-map",
  play: enterAsTheRuleOpens,
  watchMs: 8_000,
  verify: enteredAsTheRuleOpens,
};

export const FRONTIER_MAP = {
  opening: [ENTER_ON_MAP],
  onMap: inScene("map"),
};

export const clickToResultStep = (name, sends, press, resultOf, { watchMs = RESULT_WATCH_MS } = {}) => ({
  name,
  sends,
  play: async (context) => {
    const stopCapture = context.captureResults
      ? await startResultCapture(context.devTools, context.browser.observe().timeOrigin)
      : null;
    const chainFrom = context.browser.read(LAB_CHAIN_LENGTH);
    const { locate, ...pressed } = { ...(await press(context)), chainFrom };
    await watchFor(watchMs, { pause: context.owner.sleep });
    const played = locate ? { ...pressed, region: locate() } : pressed;
    if (!stopCapture) return played;
    capturedFrames.set(context.base, await stopCapture());
    return { ...played, capturedAs: context.base };
  },
  watchMs: 0,
  verify: async ({ played, probe, actionLatency, window }) => {
    const result = resultOf({ played, actionLatency, since: window.from });
    if (!result) return judgeClickToResult(played, { missing: ["result"] });
    if (result.status === "failed" || result.status === "blocked") return result;
    const measured = measureClickToResult({
      probe,
      actionLatency,
      since: window.from,
      result: { ...result, region: undefined },
    });
    const verdict = sentAsDeclared(judgeClickToResult(played, measured), played, actionLatency, sends);
    if (!played.capturedAs) return verdict;
    const frames = capturedFrames.get(played.capturedAs) ?? [];
    capturedFrames.delete(played.capturedAs);
    if (verdict.status !== "completed") return verdict;
    const place = result.target ?? result.region ?? played.region;
    if (!place) return failed("its result's place on the screen was not found", { clickToResult: measured });
    if (!isOnScreen(place))
      return failed(`its result's place ${JSON.stringify(place)} is not on the screen`, { clickToResult: measured });
    const onScreen = await proveResultOnScreen({
      frames,
      region: result.region ?? played.region,
      target: result.target,
      onset: result.onset,
      before: measured.marks.diff,
      visible: measured.marks.visible,
      pageFrames: probe.frames,
      dir: `${played.capturedAs}-frames`,
    });
    return onScreen.shown
      ? completed({ ...verdict, onScreen })
      : failed(`the screen did not show ${JSON.stringify(result)} at its mark: ${onScreen.reason}`, {
          clickToResult: measured,
          onScreen,
        });
  },
});

const isOnScreen = ({ left, top, width, height }) =>
  left >= 0 && top >= 0 && left + width <= VIEWPORT.width && top + height <= VIEWPORT.height;

export const LAB_CHAIN_LENGTH = `JSON.stringify(window.__labChain ? window.__labChain.sent.length : null)`;

const sentAsDeclared = (verdict, played, actionLatency, sends) => {
  if (verdict.status !== "completed" || played.chainFrom == null) return verdict;
  const sent = (actionLatency.chainAnswers ?? []).slice(played.chainFrom).map(({ kind }) => kind);
  return sent.filter((kind) => kind === sends).length === 1
    ? verdict
    : failed(`expected one ${sends}, received ${sent.join(", ") || "nothing"}`, played);
};

const RESULT_WATCH_MS = 6_000;

const capturedFrames = new Map();

export function battleTargetSteps(
  attack,
  place,
  withOaths = false,
  kind = "BattleGuard",
  offset = place === "Deep" ? 8 : 0,
) {
  const fields = readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      `../../../../../contracts/l3/world-native/tests/fixtures/${withOaths ? "oath-damage" : "frontier-marks"}.txt`,
    ),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(Number);
  const values = fields.filter((_, index) => !withOaths || index % 10 >= 6);
  return [
    enterOnMap(place),
    { name: "select-army", play: selectTheReadiestArmy, watchMs: 1_500, verify: armySelected },
    ...[
      ["first-attack", values[offset + 2], values[offset + 3]],
      ["same-fight", values[offset + 6], values[offset + 7]],
    ].map(([name, attacker, defender]) =>
      clickToResultStep(name, kind, attack, ({ played, actionLatency }) => {
        const answer = (actionLatency.chainAnswers ?? []).filter((entry) => entry.kind === kind).at(-1);
        const rows = answer?.answered ?? [];
        const army = rows.find(({ model }) => model === "ExplorerTroops")?.value;
        const guard =
          rows.find(({ model }) => model === "Guard")?.value ??
          rows.find(({ model, value }) => model === "ExplorerTroops" && value.explorer_id !== army?.explorer_id)?.value;
        const combat = rows.find(({ model }) => model === "ArmyCombat")?.value;
        const openingRecorded =
          name === "first-attack"
            ? combat && guard && BigInt(combat.last_target) === BigInt(guard.explorer_id ?? guard.structure_id)
            : combat === undefined;
        return played.watching &&
          army &&
          guard &&
          openingRecorded &&
          BigInt(army.troops.count) === BigInt(attacker) * 1_000_000_000n &&
          BigInt(guard.troops.count) === BigInt(defender) * 1_000_000_000n &&
          played.forecast?.length === 2 &&
          (kind === "Battle"
            ? played.forecast[0].startsWith(sharedWords.frontierTroopNames[army.troops.category].other + " ") &&
              played.forecast[1].startsWith(sharedWords.frontierTroopNames[guard.troops.category].other + " ")
            : played.forecast[0].startsWith("Army ")) &&
          new RegExp(`→ ${attacker},(?!\\d)`).test(played.forecast[0]) &&
          new RegExp(`→ ${defender},(?!\\d)`).test(played.forecast[1])
          ? { watch: "fought" }
          : undefined;
      }),
    ),
  ];
}

export async function attackFromTheSiteCard({ browser }, kind = "BattleGuard") {
  const army = browser.observe().selection?.army?.id;
  const armyAt = armyOnScreen(browser, army);
  if (!army || !armyAt) return { army, offered: [] };
  const target = await findTheAttack(browser, armyAt);
  if (!target.offset) return { army, offered: target.offered };
  if (onADesktop()) browser.rightClick(target.offset);
  else if (!target.opened) browser.tap(target.offset);
  const fight = await readUntil(
    () => browser.read(FIGHT_OFFERED),
    ({ attacks }) => attacks,
    SHEET_WAIT_MS,
  );
  if (!fight.attacks) return { army, offered: target.offered, target: target.offset, fight };
  const token = browser.read(armyToken(army));
  reportTheFirstFrame(browser, "fought", tokensShowTheChainsCounts(browser, kind));
  browser.click("Attack");
  return {
    army,
    offered: target.offered,
    target: target.offset,
    forecast: fight.sides,
    watching: true,
    region: token?.region,
  };
}

export async function findTheAttack(browser, armyAt) {
  if (onADesktop()) {
    const { target, scanned } = await findOrderTile(browser, ["Attack"], armyAt);
    return { offset: target?.offset, offered: scanned.map((seen) => seen.verb) };
  }
  const offered = [];
  for (const aim of attackAims(browser, armyAt)) {
    const offset = aim();
    browser.tap(offset);
    const { fight, offer } = await readUntil(
      () => ({ fight: browser.read(FIGHT_OFFERED), offer: orderVerb(browser.orderBar()) }),
      (shown) => shown.fight.attacks || shown.offer !== null,
      HOVER_WAIT_MS,
      { everyMs: HOVER_POLL_MS },
    );
    if (fight.attacks) return { offset, offered, opened: true };
    offered.push(offer);
    if (offer === "Attack") return { offset, offered };
    if (!browser.observe().selection?.army) await focusTheArmyFromItsDock(browser);
  }
  return { offset: null, offered };
}

const SITE_REACH_PX = 200;

const TILE_BELOW_SITE_TOKEN_PX = 50;

const isARival = (army) => `Boolean(document.querySelector('[data-map-label="army:${army}"][data-relation="enemy"]'))`;

function attackAims(browser, armyAt) {
  const army = browser.observe().selection?.army?.id;
  const fromTheArmy = ([x, y]) => Math.hypot(x - armyAt[0], y - armyAt[1]);
  const sites = Object.entries(browser.read(SITE_TILES))
    .filter(([, at]) => fromTheArmy(at) <= SITE_REACH_PX && onTheOpenMap(at))
    .sort(([, one], [, other]) => fromTheArmy(one) - fromTheArmy(other))
    .map(
      ([key, at]) =>
        () =>
          browser.read(SITE_TILES)[key] ?? at,
    );
  const ring = NEIGHBOUR_RING.map(([dx, dy]) => () => {
    const [x, y] = armyOnScreen(browser, army) ?? armyAt;
    return [x + dx, y + dy];
  });
  const rivals = Object.entries(browser.read(ARMY_TILES))
    .filter(([id, at]) => fromTheArmy(at) <= SITE_REACH_PX && browser.read(isARival(id)))
    .map(
      ([id, at]) =>
        () =>
          browser.read(ARMY_TILES)[id] ?? at,
    );
  return [...rivals, ...sites, ...ring];
}

export const armyToken = (army) => `JSON.stringify((() => {
  const rect = ${boxOfFace(`document.querySelector('${labelFace(`army:${army}`)}')`)};
  return rect ? { region: { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) } } : null;
})())`;

export const tokensShowTheChainsCounts = (browser, kind) => {
  const after = browser.read("window.__labChain?.sent.length ?? 0");
  return `(() => {
  const answer = (window.__labChain?.sent ?? []).slice(${after}).filter(({ command }) => command.kind === "${kind}").at(-1);
  const rows = (answer?.answered ?? []).filter(({ model, value }) => model === "ExplorerTroops" && value !== null);
  return rows.length > 0 && rows.every(({ value }) =>
    document.querySelector('${labelCount("army:' + value.explorer_id + '")}')?.dataset.strength ===
      (BigInt(value.troops.count) / 1000000000n).toLocaleString("en-US"));
})()`;
};

export const sheetButton = (pattern, within = "[data-kit-sheet]") => `JSON.stringify((() => {
  const matches = (text) => new RegExp(${JSON.stringify(pattern)}, "i").test(text ?? "");
  const button = [...document.querySelectorAll(${JSON.stringify(`${within} button`)})]
    .find((candidate) => matches(candidate.textContent.trim()) || matches(candidate.getAttribute("aria-label")));
  if (!button) return null;
  button.scrollIntoView({ block: "nearest" });
  const rect = button.getBoundingClientRect();
  return {
    name: button.textContent.trim(),
    offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)],
    region: { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) },
    row: (({ left, top, width, height }) => ({ left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) }))(button.parentElement.getBoundingClientRect()),
  };
})())`;

export const MERGE_CONFIRM_BUTTON = sheetButton(
  wordAt("transferTroops.merge"),
  '[data-kit-sheet] [role="alertdialog"]',
);

const DEPLOY_COUNT = "[data-kit-sheet] [data-size-row] input:not([type=range])";

const setDeployCount = (browser, count) =>
  browser.read(`(() => {
    const field = document.querySelector(${JSON.stringify(DEPLOY_COUNT)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, ${JSON.stringify(String(count))});
    field.dispatchEvent(new Event("input", { bubbles: true }));
    return field.value;
  })()`);

const DEPLOY_TROOPS = `JSON.stringify(document.querySelector(${JSON.stringify(DEPLOY_COUNT)})?.value ?? null)`;

export async function deployFromTheDock({ browser, extraScreenshot }, amount, troopName, atMost = Infinity) {
  const before = Object.keys(browser.read(ARMY_TILES));
  await pressOnceDrawn(browser, "button", DEPLOY);
  const sheet = await readUntil(
    () => browser.read(SHEET_NAME),
    (name) => name === DEPLOY,
    SHEET_WAIT_MS,
  );
  if (sheet !== DEPLOY) return { sheet };
  if (troopName) browser.click(troopName);
  if (amount !== undefined) setDeployCount(browser, amount);
  if (Number(String(browser.read(DEPLOY_TROOPS)).replace(/,/g, "")) > atMost) setDeployCount(browser, atMost);
  const deploy = await readUntil(() => browser.read(sheetButton("^Deploy$")), Boolean, SHEET_WAIT_MS);
  if (!deploy) return { sheet, deploy };
  extraScreenshot?.("deploy-sheet");
  browser.tap(deploy.offset);
  const locate = () => {
    const arrived = Object.entries(browser.read(ARMY_TILES)).find(([army]) => !before.includes(army));
    return arrived ? armyRegion(arrived[1]) : null;
  };
  return { sheet, before, locate };
}

export function armyDeployed({ actionLatency }) {
  const army = (actionLatency.chainAnswers ?? [])
    .filter(({ kind }) => kind === "CreateExplorer")
    .at(-1)
    ?.answered.find(({ model, value }) => model === "ExplorerTroops" && value !== null)?.value.explorer_id;
  return army && { presented: `army-shown:${army}` };
}

const ASPECTS_ASKED = `section[aria-label=${JSON.stringify(wordAt("aspectStep.title"))}]`;

export const ASPECT_CHOICES = `JSON.stringify([...document.querySelectorAll(${JSON.stringify(`${ASPECTS_ASKED} button`)})].map((mark) => ({
  name: mark.getAttribute("aria-label").split(",")[0],
  open: !mark.disabled,
})))`;

export const askedForAnAspect = (choices) => choices.length === aspects.length && choices.every(({ open }) => open);

export async function chooseAspect(browser, name) {
  const { id } = aspects.find((aspect) => aspect.name === name);
  browser.click(name);
  const [first] = ordersOfAspect(id);
  const press = async (label) => {
    const drawn = await readUntil(() => browser.read(buttonNamed(label)), Boolean, PLAYABLE_WAIT_MS);
    if (!drawn) throw new Error(`Founding a realm in ${name} showed no ${label}`);
    browser.click(label);
  };
  await press(first.fullOrderName);
  await press(wordTemplateAt("preseason.playAs", [first.orderName]));
  return { name: first.fullOrderName, order: String(first.orderId) };
}

export async function offeredDeploy(browser) {
  await pressOnceDrawn(browser, "button", DEPLOY);
  const sheet = await readUntil(
    () => browser.read(SHEET_NAME),
    (name) => name === DEPLOY,
    SHEET_WAIT_MS,
  );
  const button =
    sheet === DEPLOY && (await readUntil(() => browser.read(sheetButton(`^${DEPLOY}$`)), Boolean, SHEET_WAIT_MS));
  const notice = browser.read(
    `JSON.stringify(document.querySelector("[data-kit-sheet] :is([role=status], [role=alert])")?.textContent ?? null)`,
  );
  return { sheet, offered: Boolean(button), notice };
}

export function offersItsKnightsOut(deploy) {
  return (
    deploy?.sheet === DEPLOY && deploy.offered && !String(deploy.notice ?? "").startsWith(wordAt("noTroopsAtHome"))
  );
}

export async function playFromHome({ browser, owner }) {
  const entry = await findGameEntry(browser, owner, SHEET_WAIT_MS * 6, LAB_SETTLE);
  browser.run(["click", ENTRY_BUTTON]);
  return { entry: entry.entry };
}

function deleteOathArmyStep() {
  const press = async (browser, verb, confirming = false) => {
    const within = confirming ? '[data-kit-sheet] [role="alertdialog"]' : "[data-kit-sheet]";
    const button = await readUntil(() => browser.read(sheetButton(`^${verb}$`, within)), Boolean, SHEET_WAIT_MS);
    if (!button) throw new Error(`Oath army has no ${verb} button`);
    browser.tap(button.offset);
  };
  return {
    name: "delete-oath-army",
    play: async ({ browser, extraScreenshot }) => {
      await openTheArmyPanel(browser);
      const before = browser.read(`JSON.stringify((() => {
        const answer = (window.__labChain?.sent ?? []).filter(({command}) => command.kind === "ChooseOath").at(-1);
        const progress = answer?.answered.find(({model}) => model === "ArmyProgress");
        return { progress, held: [...document.querySelectorAll('[data-oath-slots] [data-filled]')].map((oath) => oath.getAttribute('aria-label')).join(),
          commands: window.__labChain?.sent.length };
      })())`);
      const armyId = Number(before.progress?.value?.explorer_id);
      const progressKey = before.progress?.key
        .split(":")
        .map((felt) => BigInt(felt).toString())
        .join(":");
      if (!armyId || !Number(before.progress?.value?.oaths) || !before.held) return { before };
      await press(browser, "Delete");
      const confirmation = browser.read(`JSON.stringify((() => {
        const dialog = document.querySelector('[role="alertdialog"]');
        const nodes = dialog ? [dialog, ...dialog.querySelectorAll('button')] : [];
        return { text: dialog?.textContent, fits: nodes.length === 3 && nodes.every(node => {
          const box = node.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && box.left >= 0 && box.right <= innerWidth &&
            box.top >= 0 && box.bottom <= innerHeight &&
            node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        }) };
      })())`);
      extraScreenshot("delete-oath-confirmation");
      if (!confirmation.fits || !confirmation.text?.includes(wordAt("armyManagement.loss")))
        return { before, confirmation };
      await press(browser, "Cancel", true);
      const retained = browser.read(`(() =>
        !document.querySelector('[role="alertdialog"]') &&
        [...document.querySelectorAll('[data-oath-slots] [data-filled]')].map((oath) => oath.getAttribute('aria-label')).join() === ${JSON.stringify(before.held)} &&
        !!document.querySelector('${labelFace(`army:${armyId}`)}') &&
        window.__labChain?.sent.length === ${before.commands})()`);
      if (!retained) return { before, confirmation, retained };
      await press(browser, "Delete");
      await press(browser, "Delete", true);
      const removed = await readUntil(
        () =>
          browser.read(`(() => {
        const answer = (window.__labChain?.sent ?? []).at(-1);
        const facts = answer?.answered ?? [];
        const progress = facts.find(({model, key}) => model === "ArmyProgress" &&
          key.split(":").map(felt => BigInt(felt).toString()).join(":") === ${JSON.stringify(progressKey)});
        const army = facts.find(({model}) => model === "ExplorerTroops");
        const slot = facts.find(({model}) => model === "RealmSlot")?.value;
        return answer?.command.kind === "ManageTroops" &&
          window.__labChain.sent.length === ${before.commands + 1} && progress?.value === null && army?.value === null &&
          Number(slot?.explorer_id) === 0 && Number(slot?.stamina.amount) === 0 &&
          Number(slot?.oaths) === ${Number(before.progress.value.oaths)} &&
          !document.querySelector('${labelFace(`army:${armyId}`)}') &&
          !document.querySelector('[data-oath-slots]') && !window.__eternumMapSelection?.army;
      })()`),
        Boolean,
        ORDER_OUTCOME_WAIT_MS,
      );
      const answer = browser.read("JSON.stringify(window.__labChain?.sent.at(-1))");
      return { before, confirmation, retained, removed, answer };
    },
    verify: ({ played }) =>
      played.confirmation?.fits && played.retained && played.removed
        ? completed(played)
        : failed("Oath army deletion or cancellation did not settle", played),
  };
}

function rerollOathStep() {
  return clickToResultStep(
    "reroll-oath",
    "RerollOath",
    async ({ browser }) => {
      const before = browser.read("Number(document.querySelector('[data-oath-pick]')?.dataset.oathPick)");
      const redraw = browser.read(elementAt('[data-reroll-oath="0"]'));
      if (!redraw) return { before, missing: true };
      browser.tap(redraw.offset);
      const confirm = await readUntil(
        () => browser.read(oathConfirm(`^${wordAt("oathPick.reroll")}$`)),
        Boolean,
        SHEET_WAIT_MS,
      );
      if (!confirm) return { before, unasked: true };
      reportTheFirstFrame(
        browser,
        "oath-rerolled",
        `(() => {
        const result = (window.__labChain?.sent ?? []).filter(({command}) => command.kind === "RerollOath").at(-1);
        const row = result?.answered.find(({model}) => model === "ArmyProgress")?.value;
        const shown = Number(document.querySelector('[data-oath-pick]')?.dataset.oathPick);
        return row && Number(row.oath_pick) === shown && shown !== ${before} && !document.querySelector('[data-reroll-oath="0"]');
      })()`,
      );
      browser.tap(confirm.offset);
      return { before, watching: true };
    },
    ({ played, actionLatency }) => {
      const answer = (actionLatency.chainAnswers ?? []).filter(({ kind }) => kind === "RerollOath").at(-1);
      if (!answer) return undefined;
      const pick = Number(answer.answered.find(({ model }) => model === "ArmyProgress")?.value?.oath_pick);
      const others = oathRules.REROLLED - 16;
      const redrawn =
        (pick & (oathRules.REROLLED << 1)) !== 0 &&
        (pick & 15) !== (played.before & 15) &&
        (pick & others) === (played.before & others);
      if (!redrawn) return failed("The redraw did not replace exactly the first card", { pick, before: played.before });
      return played.watching && { watch: "oath-rerolled" };
    },
  );
}

export function oathPickSteps(full, layer = "Map") {
  return [
    enterOnMap(layer),
    {
      name: "open-oath-pick",
      play: async ({ browser }) => {
        const pick = await openTheWaitingOath(browser);
        const before = browser.read("window.__labChain.sent.length");
        browser.press("Escape");
        const outside = browser.read('Boolean(document.elementFromPoint(5, 5)?.closest("[data-game-layer=popup]"))');
        if (!outside) throw new Error("The outside press must land on the Oath backdrop");
        browser.tap([5 - VIEWPORT.width / 2, 5 - VIEWPORT.height / 2]);
        browser.run(["back"]);
        const locked = browser.read(`Boolean(document.querySelector('[data-oath-pick]')) &&
          !document.querySelector('[data-oath-pick] button[aria-label="Close"]') && window.__labChain.sent.length === ${before}`);
        return {
          pick,
          locked,
          cards: browser.read("document.querySelectorAll('[data-oath-id]').length"),
          sworn:
            browser.read(`JSON.stringify([...document.querySelectorAll('[data-sworn] [data-oath-id]')].map(card => ({
            oath: Number(card.dataset.oathId), closed: card.getAttribute("aria-disabled") === "true", says: card.textContent
          })))`),
          visible: browser.read(`(() => {
            const nodes = [...document.querySelectorAll('[data-oath-id], [data-oath-pick] [data-oath-discard]')];
            return nodes.length === 4 && nodes.every(node => {
              const box = node.getBoundingClientRect();
              return box.width > 0 && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight &&
                [box.top + 2, box.top + box.height / 2, box.bottom - 2].every(y =>
                  node.contains(document.elementFromPoint(box.left + box.width / 2, y)));
            });
          })()`),
        };
      },
      verify: ({ played }) =>
        played.pick &&
        played.locked &&
        played.cards === 3 &&
        played.visible &&
        (full
          ? played.sworn.length === 1 &&
            played.sworn[0].oath === oathRules.RAGE &&
            played.sworn[0].closed &&
            played.sworn[0].says.includes(wordAt("oathPick.swornInRealm"))
          : played.sworn.length === 0)
          ? completed(played)
          : failed("Three Oath cards did not appear", played),
    },
    ...(layer === "Deep" ? [] : [rerollOathStep()]),
    clickToResultStep(
      "choose-oath",
      "ChooseOath",
      async ({ browser }) => {
        const chosen = browser.read("Number(document.querySelector('[data-oath-id]')?.dataset.oathId)");
        const held = browser.read("Number(document.querySelector('[data-oath-pick]')?.dataset.oathHeld)");
        const card = browser.read(elementAt("[data-oath-id]"));
        if (!card) return { chosen, missing: true };
        const watchChoice = (expected) =>
          reportTheFirstFrame(
            browser,
            "oath-chosen",
            `(() => {
        const result = (window.__labChain?.sent ?? []).filter(({command}) => command.kind === "ChooseOath").at(-1);
        const row = result?.answered.find(({model}) => model === "ArmyProgress")?.value;
        return row && Number(row.oaths) === ${expected} && Number(row.oath_pick) === 0 && !document.querySelector('[data-oath-pick]');
      })()`,
          );
        browser.tap(card.offset);
        const swear = browser.read(elementAt(`[data-oath-swear="${chosen}"]`));
        if (!swear) return { chosen, missing: true };
        if (!full) {
          const expected = held | (1 << (chosen - 1));
          watchChoice(expected);
          browser.tap(swear.offset);
          return { chosen, expected, watching: true };
        }
        browser.tap(swear.offset);
        const replace = await readUntil(() => browser.read(elementAt("[data-replace-oath]")), Boolean, SHEET_WAIT_MS);
        if (!replace) return { chosen, missing: true };
        const replaced = browser.read("Number(document.querySelector('[data-replace-oath]')?.dataset.replaceOath)");
        const expected = (held & ~(1 << (replaced - 1))) | (1 << (chosen - 1));
        browser.tap(replace.offset);
        const confirm = await readUntil(
          () => browser.read(oathConfirm(`^${wordTemplateAt("oathPick.replace", [""])}`)),
          Boolean,
          SHEET_WAIT_MS,
        );
        if (!confirm) return { chosen, unasked: true };
        watchChoice(expected);
        browser.tap(confirm.offset);
        return { chosen, expected, watching: true };
      },
      ({ played, actionLatency }) => {
        const answer = (actionLatency.chainAnswers ?? []).filter(({ kind }) => kind === "ChooseOath").at(-1);
        if (!answer) return undefined;
        const row = answer.answered.find(({ model }) => model === "ArmyProgress")?.value;
        if (Number(row?.oaths) !== played.expected || Number(row?.oath_pick) !== 0)
          return failed("The choice did not write exactly the selected Oath", { row });
        return played.watching && { watch: "oath-chosen" };
      },
    ),
    deleteOathArmyStep(),
  ];
}

const KEPT_PLACE_ON_DEPLOY = `JSON.stringify((() => {
  const sheet = document.querySelector('[data-kit-sheet]');
  const start = sheet?.querySelector('[data-deploy-start] [role="meter"]');
  return {
    place: sheet?.querySelector('[aria-label="Army slots"] button[aria-pressed="true"]')?.getAttribute("aria-label") ?? null,
    troop: sheet?.querySelector('[data-deploy-troop]:not([aria-pressed="false"])')?.getAttribute("aria-label") ?? null,
    oaths: Number(sheet?.querySelector("[data-deploy-kept-oaths] [data-kept-oaths]")?.dataset.keptOaths ?? 0),
    stamina: start?.hasAttribute("aria-valuenow") ? Number(start.getAttribute("aria-valuenow")) : null,
    most: start?.hasAttribute("aria-valuemax") ? Number(start.getAttribute("aria-valuemax")) : null,
  };
})())`;

export const deployOnTheKeptPlaceStep = {
  name: "deploy-on-kept-place",
  play: async ({ browser, extraScreenshot }) => {
    const kept = browser.read(
      `Number(document.querySelector('[aria-label="Armies"] [data-kept-oaths]')?.dataset.keptOaths ?? 0)`,
    );
    extraScreenshot("dock-kept-place");
    browser.read(`(() => {
      const oaths = document.querySelector('[aria-label="Armies"] [data-kept-oaths]');
      const deploy = oaths?.closest("button") ?? oaths?.querySelector("button");
      deploy?.setAttribute("data-playtest-kept-place", "");
      return Boolean(deploy);
    })()`);
    const deploy = browser.read(elementAt("[data-playtest-kept-place]"));
    if (!deploy) return { kept, missing: "the kept place's Deploy" };
    browser.tap(deploy.offset);
    const opened = await readUntil(
      () => browser.read(KEPT_PLACE_ON_DEPLOY),
      ({ place, stamina }) => place !== null && stamina !== null,
      SHEET_WAIT_MS,
    );
    extraScreenshot("deploy-kept-place");
    const other = browser.read(elementAt('[data-deploy-troop][aria-pressed="false"]'));
    if (!other) return { kept, opened, missing: "another troop" };
    browser.tap(other.offset);
    const changed = await readUntil(
      () => browser.read(KEPT_PLACE_ON_DEPLOY),
      ({ troop }) => troop !== null && troop !== opened.troop,
      SHEET_WAIT_MS,
    );
    return { kept, opened, changed };
  },
  verify: ({ played }) =>
    played.kept > 0 &&
    played.opened?.oaths === played.kept &&
    played.opened.stamina < played.opened.most &&
    played.changed?.troop !== played.opened.troop &&
    played.changed?.place === played.opened.place &&
    played.changed.oaths === played.kept
      ? completed(played)
      : failed(
          "An emptied place must keep its bar, its Oaths and the player's choice whatever troop is picked",
          played,
        ),
};

const awayFromView = (selector) => `JSON.stringify((() => {
  const element = document.querySelector(${JSON.stringify(selector)});
  if (!element) return null;
  const card = element.getBoundingClientRect();
  const gap = (overflow, start, end) => {
    if (!["clip", "hidden", "auto", "scroll"].includes(overflow)) return 0;
    return end > 1 ? Math.ceil(end) : start < -1 ? Math.floor(start) : 0;
  };
  for (let holder = element.parentElement; holder; holder = holder.parentElement) {
    const room = holder.getBoundingClientRect();
    const style = getComputedStyle(holder);
    const distance = gap(style.overflowY, card.top - room.top, card.bottom - room.bottom) ||
      gap(style.overflowX, card.left - room.left, card.right - room.right);
    if (distance === 0) continue;
    const middle = [room.left + room.width / 2 - innerWidth / 2, room.top + room.height / 2 - innerHeight / 2];
    return { distance, from: middle.map(Math.round) };
  }
  return { distance: 0 };
})())`;

export async function wheelIntoView(browser, selector) {
  const readAway = () => browser.read(awayFromView(selector));
  const away = await readUntil(readAway, Boolean, SHEET_WAIT_MS);
  if (!away) return null;
  if (away.distance !== 0) {
    browser.wheel(away.from, away.distance);
    await readUntil(readAway, (now) => now?.distance === 0, SHEET_WAIT_MS);
  }
  return browser.read(elementAt(selector));
}

export const elementAt = (selector) => `JSON.stringify((() => {
  const element = document.querySelector(${JSON.stringify(selector)});
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return {
    state: element.dataset.state ?? null,
    region: { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) },
    offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)],
  };
})())`;

export const buttonNamed = (name) => `JSON.stringify((() => {
  const button = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent.trim() === ${JSON.stringify(name)} || candidate.getAttribute("aria-label")?.trim() === ${JSON.stringify(name)},
  );
  if (!button) return null;
  const rect = button.getBoundingClientRect();
  return { offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)] };
})())`;

const QUEST_CHIP = "[data-daily-quest-chip]";

export async function openDailyQuest(browser) {
  if (browser.read('Boolean(document.querySelector("[data-daily-quest]"))')) return;
  browser.run(["click", QUEST_CHIP]);
  await readUntil(() => browser.read('Boolean(document.querySelector("[data-daily-quest]"))'), Boolean, SHEET_WAIT_MS);
}

const QUEST_OBJECTIVE = `JSON.stringify(document.querySelector("[data-daily-quest] [data-quest-objective]")?.textContent ?? null)`;

export function closeDailyQuest(browser) {
  if (!browser.read('Boolean(document.querySelector("[data-daily-quest]"))')) return;
  browser.run(["click", QUEST_CHIP]);
}

export async function readTheQuestObjective(browser) {
  await openDailyQuest(browser);
  const objective = await readUntil(() => browser.read(QUEST_OBJECTIVE), Boolean, SHEET_WAIT_MS);
  closeDailyQuest(browser);
  return objective;
}

const DAILY_QUEST_CLAIM = `JSON.stringify((() => {
  const panel = document.querySelector('[data-daily-quest]');
  return {
    text: panel?.textContent,
    collect: [...(panel?.querySelectorAll('button') ?? [])].some((button) => button.textContent === ${JSON.stringify(wordAt("dayBanner.claim"))} && !button.disabled),
    collected: Boolean(panel?.querySelector('[data-quest-check]')),
  };
})())`;

export async function claimTheDailyQuest({ browser, extraScreenshot }) {
  await openDailyQuest(browser);
  const readQuest = (isReady) => readUntil(() => browser.read(DAILY_QUEST_CLAIM), isReady, PLAYABLE_WAIT_MS);
  const ready = await readQuest(({ collect, collected }) => collect || collected);
  const before = extraScreenshot("quest-ready");
  if (!ready?.collect) return { ready, before, collected: ready?.collected ?? false };
  browser.click(wordAt("dayBanner.claim"));
  const after = await readQuest(({ collected }) => collected);
  return { ready, before, collected: after?.collected ?? false };
}

export async function openTheArmyPanel(browser) {
  const open = browser.read(ARMY_SHEET_NAME);
  if (open) {
    return { army: open, sheet: open, region: browser.read(sheetRegion(ARMY_SHEET)) };
  }
  const army = await focusTheArmyFromItsDock(browser);
  if (!army) return { army };
  if (browser.read(SHEET_NAME) !== army) {
    const details = browser.read(buttonLabelled(`^${exactly(army)}$`));
    if (details) browser.tap(details.offset);
  }
  const sheet = await readUntil(
    () => browser.read(SHEET_NAME),
    (name) => name === army,
    SHEET_WAIT_MS,
  );
  return {
    army,
    sheet,
    region: sheet === army ? browser.read(sheetRegion(`[data-kit-sheet][aria-label="${army}"]`)) : null,
  };
}

export const buttonLabelled = (pattern, among = "button") => `JSON.stringify((() => {
  const button = [...document.querySelectorAll(${JSON.stringify(among)})]
    .find((candidate) => new RegExp(${JSON.stringify(pattern)}).test(candidate.getAttribute("aria-label") ?? candidate.textContent.trim()));
  if (!button) return null;
  const rect = button.getBoundingClientRect();
  return {
    name: button.getAttribute("aria-label") ?? button.textContent.trim(),
    offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)],
    region: { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) },
  };
})())`;

export const sheetRegion = (selector) => `JSON.stringify((() => {
  const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) };
})())`;

export const SHEET_NAME = `JSON.stringify(document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null)`;

export const sheetStandsRight = (name) => `(() => {
  const sheet = document.querySelector('[data-kit-sheet][aria-label=${JSON.stringify(name)}]');
  return Boolean(sheet && sheet.getBoundingClientRect().left > innerWidth / 2);
})()`;

export const ARMY_SHEET = "[data-kit-sheet]:has([data-army-step])";

export const ARMY_SHEET_NAME = `JSON.stringify(document.querySelector(${JSON.stringify(ARMY_SHEET)})?.getAttribute("aria-label") ?? null)`;

export const exactly = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const dockArmyName = (number) =>
  `JSON.stringify([...document.querySelectorAll('[aria-label="Armies"] button[aria-pressed]')].filter((button) => button.getAttribute("aria-label") !== ${JSON.stringify(DEPLOY)})[${number - 1}]?.getAttribute("aria-label") ?? null)`;

export const SHEET_WAIT_MS = 3_000;

const SHEET_BUTTONS = `JSON.stringify([...document.querySelectorAll("[data-kit-sheet] button")].map((button) => button.textContent.trim()))`;

export async function buildOnAnOpenPlot({ browser }, building, candidates) {
  const { tapped, plot } = await openTheBuildSheet(browser, candidates);
  if (!plot) return { tapped };
  const offers = browser.read(SHEET_BUTTONS);
  const choice = await wheelIntoView(browser, building ? `[data-build-card="${building}"]` : "[data-build-card]");
  if (!choice) throw new Error(`No ${building ?? "building"} in the Build sheet`);
  browser.tap(choice.offset);
  browser.click("Build");
  return { tapped, offers, plot, region: tileRegion(plot) };
}

export async function openTheBuildSheet(browser, candidates) {
  browser.press("Escape");
  const tapped = [];
  if (!candidates) {
    const sign = await readUntil(() => browser.read(buttonNamed(wordAt("build"))), Boolean, SHEET_WAIT_MS);
    if (!sign) throw new Error("No open plot marked for building");
    candidates = [sign.offset];
  }
  for (const offset of candidates) {
    browser.tap(offset);
    const sheet = await readUntil(
      () => browser.read(SHEET_NAME),
      (name) => name !== null,
      SHEET_WAIT_MS,
    );
    tapped.push({ offset, sheet });
    if (sheet === "Build") return { tapped, plot: offset };
    if (sheet !== null) browser.press("Escape");
  }
  return { tapped };
}

export function reportTheFirstFrame(browser, name, expression) {
  browser.run(["eval", `window.__playtest.watch(${JSON.stringify(name)}, ${JSON.stringify(expression)})`]);
}

export function goTo(place, scene) {
  return async ({ browser }) => {
    const startedOn = browser.observe().timeOrigin;
    for (let presses = 1; presses <= PLACE_PRESSES; presses += 1) {
      await pressPlace(browser, place);
      if (await arrives(browser, place, scene)) {
        return { presses, reloaded: browser.observe().timeOrigin !== startedOn };
      }
      await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
    }
    return { presses: PLACE_PRESSES, reloaded: browser.observe().timeOrigin !== startedOn };
  };
}

export function enterOnMap(place, reach = null) {
  return {
    name: "enter-on-map",
    play: async (context) => {
      const reached = (await reach?.(context)) ?? {};
      const shown = (seen) => isIn(seen, place, "map");
      return { ...reached, settled: await settlesOn(context.browser, shown, SCENE_WAIT_MS) };
    },
    watchMs: 3_000,
    verify: inScene("map", place),
  };
}

async function settlesOn(browser, shown, timeoutMs) {
  let shownSince = null;
  const held = () => {
    shownSince = shown(browser.observe()) ? (shownSince ?? Date.now()) : null;
    return shownSince !== null && Date.now() - shownSince >= SCENE_HOLD_MS;
  };
  return readUntil(held, Boolean, timeoutMs);
}

export async function arrives(browser, place, scene) {
  const shown = (seen) => isIn(seen, place, scene);
  if (!(await waitFor(browser, shown, SCENE_WAIT_MS))) return false;
  await watchFor(SCENE_HOLD_MS);
  return shown(browser.observe());
}

async function enterAsTheRuleOpens({ browser }) {
  const opensRealm = browser.read("window.__eternumEntryOpensRealm?.() ?? null");
  const isOnTheRealm = (seen) => isIn(seen, "Realm", "hex");
  const isOnTheMap = (seen) => opensRealm !== true && isIn(seen, "Map", "map");
  await waitFor(browser, (seen) => isOnTheRealm(seen) || isOnTheMap(seen), SCENE_WAIT_MS);
  if (!isOnTheRealm(browser.observe())) return { opensRealm };
  return { opensRealm, enteredOn: "hex", ...(await goTo("Map", "map")({ browser })) };
}

function enteredAsTheRuleOpens({ seen, played }) {
  if (played?.opensRealm === true && played.enteredOn !== "hex")
    return failed("the realm has no Barracks yet, so the entry must open on the realm, and it did not");
  return inScene("map")({ seen });
}

export function inScene(scene, place = scene === "map" ? "Map" : "Realm") {
  return ({ seen }) =>
    isIn(seen, place, scene)
      ? completed({ scene })
      : failed(
          `expected the ${scene} scene drawn with ${place} lit, saw the route on ${seen.scene ?? "no scene"}, ` +
            `${seen.rendered ?? "no scene"} drawn ${describeLastDraw(seen.drawnMsAgo)}, ${seen.place ?? "nothing"} lit, ` +
            (seen.playable ? "the gate gone" : "the gate still over it"),
        );
}

const SCENE_DRAWN_WITHIN_MS = 1_000;

const isDrawing = (seen) => seen.drawnMsAgo !== null && seen.drawnMsAgo <= SCENE_DRAWN_WITHIN_MS;

const describeLastDraw = (drawnMsAgo) => (drawnMsAgo === null ? "never" : `${drawnMsAgo} ms ago`);

export const isIn = (seen, place, scene) =>
  seen.playable &&
  seen.scene === scene &&
  seen.rendered === scene &&
  isDrawing(seen) &&
  [place, ...(PLACE_WORDS[place] ?? []), ...(place === "Map" ? sharedWords.layerNames : [])].some((name) =>
    Boolean(name && seen.place?.startsWith(name)),
  );

export async function pressPlace(browser, place) {
  const controls = PLACE_WORDS[place].flatMap((name) => ["tab", "button"].map((role) => ({ role, name })));
  const standsAlone = () =>
    place === "Map" && browser.read(`Boolean(document.querySelector(${JSON.stringify(ONLY_LAYER)}))`);
  const drawn = await readUntil(
    () => {
      if (standsAlone()) return { selector: ONLY_LAYER };
      if (place === "Map") openThePlaceMenu(browser);
      return controls.find(({ role, name }) => browser.read(controlDrawn(role, name)));
    },
    Boolean,
    PLAYABLE_WAIT_MS,
  );
  if (!drawn) throw new Error(`No ${PLACE_WORDS[place].join(" or ")} drawn to press`);
  await declineStandingPopup(browser);
  if (drawn.selector) browser.run(["click", drawn.selector]);
  else pressControl(browser, drawn);
}

export async function pressOnceDrawn(browser, role, name, waitMs = PLAYABLE_WAIT_MS) {
  const drawn = await readUntil(() => browser.read(controlDrawn(role, name)), Boolean, waitMs);
  if (!drawn) throw new Error(`No ${name} drawn to press`);
  pressControl(browser, { role, name });
}

const pressControl = (browser, { role, name }) => (role === "tab" ? browser.clickTab(name) : browser.click(name));

const controlDrawn = (role, name) =>
  `JSON.stringify([...document.querySelectorAll(${JSON.stringify(CONTROL_ROLES[role])})].some((control) => !control.disabled && (control.getAttribute("aria-label") ?? control.textContent.trim()) === ${JSON.stringify(name)}))`;

export const openThePlaceMenu = (browser) =>
  browser.read(
    `(() => { const pill = document.querySelector('[data-place-pill][aria-expanded="false"]'); pill?.click(); return Boolean(pill); })()`,
  );

const MAP_PAN_KEYS = ["KeyD", "KeyS", "KeyA", "KeyD", "KeyS", "KeyD", "KeyS", "KeyD"];

const MAP_PAN_KEY_MS = 2_000;

const PAN_END_WAIT_MS = 60_000;

export async function panWithKeys(browser, keys, msPerKey) {
  browser.run(["eval", `void window.__playtest.pan(${JSON.stringify(keys)}, ${msPerKey})`]);
  const ended = await readUntil(
    () => browser.read("window.__playtest.panning()") === false,
    Boolean,
    keys.length * msPerKey + PAN_END_WAIT_MS,
    { everyMs: HOVER_POLL_MS },
  );
  if (!ended) throw new Error(`The page was still holding ${keys.join(", ")} long after the pan's length`);
}

export async function panTheMap({ browser, extraScreenshot }) {
  const before = extraScreenshot("before");
  await panWithKeys(browser, MAP_PAN_KEYS, MAP_PAN_KEY_MS);
  return { before };
}

export function panned(onMap) {
  return async ({ seen, played, screenshot }) => {
    const viewChange = await meanViewChange(played.before, screenshot);
    const scene = onMap({ seen });
    if (scene.status !== "completed") return { ...scene, viewChange };
    return viewChange >= PAN_VIEW_CHANGE_MIN
      ? completed({ viewChange })
      : failed(`the view barely changed (${viewChange} < ${PAN_VIEW_CHANGE_MIN}): the camera did not move`, {
          viewChange,
        });
  };
}

export async function keepTheViewBefore({ extraScreenshot }) {
  return { before: extraScreenshot("before") };
}

export function idledOn(onMap) {
  return async ({ seen, played, screenshot }) => {
    const viewChange = await meanViewChange(played.before, screenshot);
    return { ...onMap({ seen }), viewChange };
  };
}

export async function meanViewChange(beforePath, afterPath, region = null) {
  const pixels = (path) =>
    (region ? sharp(path).extract(region) : sharp(path)).resize(96, 54, { fit: "fill" }).greyscale().raw().toBuffer();
  const [before, after] = await Promise.all([pixels(beforePath), pixels(afterPath)]);
  let total = 0;
  for (let index = 0; index < before.length; index += 1) total += Math.abs(before[index] - after[index]);
  return Math.round((total / before.length) * 10) / 10;
}

export const ZOOM_WAIT_MS = 10_000;

export async function zoomTheMap(browser, deltaY, notches) {
  browser.eval(`window.__playtest.wheel(${deltaY}, ${notches}).then(() => true)`);
  const zooming = await readUntil(
    () => browser.read("window.__eternumMapSelection?.zooming ?? false"),
    (stillZooming) => !stillZooming,
    ZOOM_WAIT_MS,
  );
  if (zooming) throw new Error(`The map still zooms ${ZOOM_WAIT_MS} ms after the wheel stopped`);
}

export async function zoomOutAndIn({ browser }) {
  const distance = () => browser.observe().worldmapDistance;
  if (distance() === null) {
    await zoomTheMap(browser, -100, 1);
  }
  const before = distance();
  await zoomTheMap(browser, 100, 8);
  const zoomedOut = distance();
  await zoomTheMap(browser, -100, 8);
  return { before, zoomedOut, zoomedIn: distance() };
}

export function zoomedOutAndIn(onMap) {
  return ({ seen, played }) => {
    const scene = onMap({ seen });
    if (scene.status !== "completed") return scene;
    const { before, zoomedOut, zoomedIn } = played;
    const isDistance = (value) => typeof value === "number";
    return isDistance(before) &&
      isDistance(zoomedOut) &&
      isDistance(zoomedIn) &&
      zoomedOut > before &&
      zoomedIn < zoomedOut
      ? completed(played)
      : failed(`the camera distance did not grow from where it was, then shrink (${JSON.stringify(played)})`, played);
  };
}

export async function zoomAllTheWayIn({ browser }) {
  await zoomTheMap(browser, -100, ZOOM_IN_NOTCHES);
  return { distance: browser.observe().worldmapDistance };
}

export async function zoomAllTheWayOut({ browser }) {
  await zoomTheMap(browser, 100, ZOOM_IN_NOTCHES);
  return { distance: browser.observe().worldmapDistance };
}

export function zoomedAllTheWayIn(onMap) {
  return zoomedTo(onMap, CLOSEST_CAMERA_DISTANCE, "closest");
}

export function zoomedAllTheWayOut(onMap) {
  return zoomedTo(onMap, FARTHEST_CAMERA_DISTANCE, "farthest");
}

function zoomedTo(onMap, target, name) {
  return ({ seen, played }) => {
    const scene = onMap({ seen });
    if (scene.status !== "completed") return scene;
    const distance = played?.distance;
    if (typeof distance !== "number" || !Number.isFinite(distance)) {
      return failed(`no camera distance was read after zooming (${distance})`, played);
    }
    return Math.abs(distance - target) <= CLOSEST_DISTANCE_TOLERANCE
      ? completed(played)
      : failed(`the camera stopped at distance ${distance}, not the ${name} (${target})`, played);
  };
}

async function recordTheStillMap({ base, devTools, owner }) {
  const recorded = await recordFrames(devTools, owner, `${base}-frames`, STILL_FRAMES_MS);
  return { ...recorded, changes: await measureFrameChanges(`${base}-frames`, `${base}-changes.png`) };
}

async function holdTheSun({ browser }) {
  return { held: browser.read(HOLD_THE_SUN_EXPRESSION) };
}

const HOLD_THE_SUN_EXPRESSION = `JSON.stringify((() => {
  const control = [...document.querySelectorAll(".lil-gui .controller")].find(
    (controller) => controller.querySelector(".name")?.textContent.trim() === "Override Time",
  );
  const box = control?.querySelector("input[type=checkbox]");
  if (!box) return false;
  if (!box.checked) box.click();
  return box.checked;
})())`;

function heldTheSun(onMap) {
  return ({ seen, played }) => {
    const scene = onMap({ seen });
    if (scene.status !== "completed") return scene;
    return played.held ? completed(played) : failed("the dev tools offer no Override Time to hold the sun", played);
  };
}

function recordedStill(onMap) {
  return ({ seen, played }) => {
    const scene = onMap({ seen });
    if (scene.status !== "completed") return scene;
    return played.frames >= STILL_FRAMES_MIN
      ? completed(played)
      : failed(`only ${played.frames} frames in ${STILL_FRAMES_MS} ms (< ${STILL_FRAMES_MIN})`, played);
  };
}

export const ROUTE_HEX_EXPRESSION = `JSON.stringify((() => {
  const query = new URLSearchParams(location.search);
  return query.has("col") && query.has("row") ? { col: Number(query.get("col")), row: Number(query.get("row")) } : null;
})())`;

export const hexesApart = (from, to) =>
  from && to ? Math.max(Math.abs(from.col - to.col), Math.abs(from.row - to.row)) : null;

export async function visitOtherRealms({ browser }) {
  const visits = [];
  for (const index of [1, 2]) {
    const visit = await visitRow(browser, index);
    visits.push(visit);
    if (!visit.row) break;
  }
  return { visits };
}

async function visitRow(browser, index) {
  const before = browser.observe();
  const from = browser.read(ROUTE_HEX_EXPRESSION);
  const visit = await visitFromTheBoard(browser, index);
  if (!visit) return { row: null };
  const { row } = visit;
  const realm = visit.map && (await arrives(browser, "Realm", "hex"));
  const realmHex = browser.read(ROUTE_HEX_EXPRESSION);
  await pressPlace(browser, "Map");
  const map = await arrives(browser, "Map", "map");
  const mapHex = browser.read(ROUTE_HEX_EXPRESSION);
  const seen = browser.observe();
  return {
    row,
    realm,
    map,
    realmHex,
    mapHex,
    apart: hexesApart(from, mapHex),
    reloaded: seen.timeOrigin !== before.timeOrigin,
    seen,
  };
}

const RIVAL_ROWS = "[data-season-board] [data-roster] ol > li:has(button)";

export async function visitFromTheBoard(browser, index) {
  await openPlace(browser, HUD_WORDS.season);
  const listed = await readUntil(
    () =>
      browser.read(
        `JSON.stringify([...document.querySelectorAll(${JSON.stringify(RIVAL_ROWS)})].map((row) => row.textContent))`,
      ),
    (shown) => shown.length > index,
    SHEET_WAIT_MS,
  );
  const row = listed[index] ?? null;
  if (!row) return null;
  browser.read(
    `(() => { document.querySelectorAll(${JSON.stringify(RIVAL_ROWS)})[${index}].querySelector("button").click(); return true; })()`,
  );
  const map = await arrives(browser, "Map", "map");
  if (map) await pressPlace(browser, "Realm");
  return { row, map };
}

export async function selectTheReadiestArmy({ browser }) {
  const armies = browser.armies();
  return { armies, army: await focusTheReadiestArmy(browser, armies) };
}

export async function focusTheReadiestArmy(browser, armies = browser.armies()) {
  const readiest = armies.toSorted((left, right) => (right.stamina || 0) - (left.stamina || 0))[0];
  if (!readiest) return null;
  await pickArmy(browser, readiest.label);
  return readiest.label;
}

export const PICKED_IN_ROW = `JSON.stringify(document.querySelector('[aria-label="Armies"] button[aria-pressed="true"]')?.getAttribute("aria-label") ?? null)`;

export async function pickArmy(browser, army) {
  if (browser.read(PICKED_IN_ROW) === army) return;
  browser.click(army);
  await readUntil(
    () => browser.read(SELECTED_ARMY),
    (selected) => selected !== null,
    SHEET_WAIT_MS,
  );
  await cameraAtRest(browser);
}

export async function letThePickedArmyGo(browser) {
  if (browser.read(PICKED_IN_ROW) === null) return;
  browser.press("Escape");
  await waitFor(browser, () => browser.read(PICKED_IN_ROW) === null, SHEET_WAIT_MS);
}

const SELECTED_ARMY = `JSON.stringify(window.__eternumMapSelection?.army ?? null)`;

export const ordersPlanned = (seen) => seen.selection?.army?.orders > 0;

export function armySelected({ seen, played }) {
  if (!played.army) return blocked("the player has no army on the HUD");
  const selected = seen.selection?.army ?? null;
  return selected
    ? completed({ army: played.army, selected, armies: played.armies })
    : failed(`${played.army} was pressed and the map reports no army selected`);
}

export function exploreBesideArmy(context) {
  return orderBesideArmy(context, "Explore");
}

export async function focusTheArmyFromItsDock(browser) {
  if (browser.armies().length === 0 && browser.observe().selection?.army) {
    browser.press("Escape");
    await waitFor(browser, () => browser.armies().length > 0, BURST_SELECT_WAIT_MS);
  }
  return focusTheReadiestArmy(browser);
}

const ORDER_WORDS = `JSON.stringify((document.querySelector('[data-order-line]') ?? document.querySelector('section[aria-label="Explore"], section[aria-label="Move"]'))?.textContent ?? null)`;

const refuseAFigureOverTheOrder = (browser) => {
  const { standsOver } = browser.hudLayout();
  if (standsOver.length > 0) throw new Error(`A figure or number stands over the order: ${standsOver.join(", ")}`);
};

export async function orderBesideArmy({ browser, extraScreenshot }, verb) {
  const armyName = await focusTheArmyFromItsDock(browser);
  if (!armyName) return { offered: [], army: armyName };
  const selection = browser.observe().selection;
  const armyId = selection?.army?.id ?? null;
  const armyAt = armyOnScreen(browser, armyId);
  if (!armyAt)
    return { army: armyName, armyId, offered: [], aimed: "the army is not within reach of the view's centre" };
  const regionOf = (target) => (verb === "Explore" ? tileRegion(target) : armyRegion(armyAt));
  if (onADesktop()) {
    const { target, scanned } = await findOrderTile(browser, [verb], armyAt);
    const offered = scanned.map((seen) => seen.verb);
    if (!target) return { army: armyName, armyId, armyAt, offered };
    const order = browser.read(ORDER_WORDS);
    const before = extraScreenshot("before");
    const pressedAt = browser.observe().now;
    browser.rightClick(target.offset);
    return {
      order,
      army: armyName,
      armyId,
      armyAt,
      offered,
      pressedAt,
      before,
      target: target.offset,
      region: regionOf(target.offset),
    };
  }
  const offered = [];
  const offMap = [];
  const taps = [];
  for (let pass = 1; pass <= TAP_PASSES; pass += 1) {
    for (const step of NEIGHBOUR_RING) {
      const army = armyOnScreen(browser, armyId) ?? armyAt;
      const at = [army[0] + step[0], army[1] + step[1]];
      if (!onTheOpenMap(at)) {
        offMap.push(at);
        continue;
      }
      const pinnedAt = browser.observe().now;
      browser.tap(at);
      const offer = orderVerb(browser.orderBar());
      offered.push(offer);
      const selection = browser.observe().selection;
      taps.push({ at, offer, camera: selection?.camera ?? null, armySelected: Boolean(selection?.army) });
      if (offer !== verb) await closeTheCardItOpened(browser);
      if (offer !== verb && !selection?.army) await focusTheArmyFromItsDock(browser);
      if (offer === verb) {
        const order = browser.read(ORDER_WORDS);
        const before = extraScreenshot("before");
        refuseAFigureOverTheOrder(browser);
        const pressedAt = browser.observe().now;
        browser.tap(at);
        return {
          order,
          army: armyName,
          armyId,
          armyAt: army,
          offered,
          pinnedAt,
          pressedAt,
          before,
          target: at,
          region: verb === "Explore" ? tileRegion(at) : armyRegion(army),
          taps,
        };
      }
    }
    if (offered.some(Boolean)) break;
    await waitFor(browser, ordersPlanned, BURST_SELECT_WAIT_MS);
  }
  browser.press("Escape");
  return { army: armyName, armyId, armyAt, offered, offMap, taps };
}

const CARD_OPEN = 'Boolean(document.querySelector("[data-kit-sheet]"))';

export async function closeTheCardItOpened(browser) {
  if (!browser.read(CARD_OPEN)) return;
  if (onADesktop()) browser.press("Escape");
  else browser.run(["click", `[data-kit-sheet] button[aria-label="${HUD_WORDS.close}"]`]);
  await readUntil(
    () => browser.read(CARD_OPEN),
    (open) => !open,
    SHEET_WAIT_MS,
  );
}

const OPEN_MAP_MARGINS = { side: 30, top: 140, bottom: 260 };

export const onTheOpenMap = ([dx, dy]) =>
  Math.abs(dx) <= VIEWPORT.width / 2 - OPEN_MAP_MARGINS.side &&
  dy >= OPEN_MAP_MARGINS.top - VIEWPORT.height / 2 &&
  dy <= VIEWPORT.height / 2 - OPEN_MAP_MARGINS.bottom;

export function armyOnScreen(browser, army) {
  if (army === undefined || army === null) return null;
  return browser.read(ARMY_TILES)[String(army)] ?? selectedArmyTileOnScreen(browser.observe().selection, army);
}

function selectedArmyTileOnScreen(selection, army) {
  const at =
    selection?.army?.id === Number(army) && sameHex(selection.army.hex, selection.hex) && selection.hexOnScreen;
  return at ? [Math.round(at.x - VIEWPORT.width / 2), Math.round(at.y - VIEWPORT.height / 2)] : null;
}

export async function explored({ played, actionLatency, screenshot, probe }) {
  const tileChange = played.before ? await meanViewChange(played.before, screenshot, tileRegion(played.target)) : null;
  return judgeExplore({ ...played, tileChange, plateStamina: probe.plateStamina }, actionLatency.clientActions);
}

export function armyRegion([dx, dy]) {
  return { left: VIEWPORT.width / 2 + dx - 25, top: VIEWPORT.height / 2 + dy - 60, width: 50, height: 60 };
}

export function tileRegion([dx, dy]) {
  const left = Math.max(0, VIEWPORT.width / 2 + dx - 60);
  const top = Math.max(0, VIEWPORT.height / 2 + dy - 50);
  return { left, top, width: Math.min(120, VIEWPORT.width - left), height: Math.min(100, VIEWPORT.height - top) };
}

export const plateSteps = ({ opening, onMap }, { selectArmy }) => {
  const selectTheArmy = selectArmy
    ? [{ name: "select-army", play: selectTheArmyByTab, watchMs: 2_000, verify: armyOfferedOrders }]
    : [];
  const clickThrough = (name) => [
    { name, play: clickThroughTheLabels, watchMs: 0, verify: clicksLandedBeneath },
    ...selectTheArmy.map((step) => ({ ...step, name: `${name}-select-army` })),
  ];
  return [
    ...opening,
    ...selectTheArmy,
    { name: "plates", play: readThePlates({ hover: false }), watchMs: 0, verify: platesClear },
    { name: "plates-hovered", play: readThePlates({ hover: true }), watchMs: 0, verify: platesClear },
    ...clickThrough("labels-click-through"),
    { name: "zoom-out", play: zoomAllTheWayOut, watchMs: 1_000, verify: zoomedAllTheWayOut(onMap) },
    { name: "plates-far", play: readThePlates({ hover: false }), watchMs: 0, verify: platesClear },
    { name: "plates-far-hovered", play: readThePlates({ hover: true }), watchMs: 0, verify: platesClear },
    ...clickThrough("labels-click-through-far"),
    { name: "zoom-in", play: zoomAllTheWayIn, watchMs: 1_000, verify: zoomedAllTheWayIn(onMap) },
    { name: "plates-close", play: readThePlates({ hover: false }), watchMs: 0, verify: platesClear },
    { name: "plates-close-hovered", play: readThePlates({ hover: true }), watchMs: 0, verify: platesClear },
    ...clickThrough("labels-click-through-close"),
  ];
};

const PLATES_WAIT_MS = 1_500;

const readThePlates =
  ({ hover }) =>
  async ({ browser, extraScreenshot }) => {
    const before = hover ? browser.read(PLATES_EXPRESSION) : null;
    const readings = [];
    const targets = before?.models?.length
      ? before.models.slice(0, LABEL_CLICKS).map(({ dx, dy }) => [dx, dy])
      : NEIGHBOUR_RING;
    for (const offset of hover ? targets : [null]) {
      if (offset) browser.hover(offset);
      readings.push({ offset, seen: await readUntilStill(() => browser.read(PLATES_EXPRESSION), PLATES_WAIT_MS) });
      if (offset) extraScreenshot(`hover-${offset.join("_")}`);
    }
    return { before, readings };
  };

const LABEL_CLICKS = 6;

const CLICK_WAIT_MS = 1_200;

const hexSelectedByAClick = (browser, before) =>
  readUntil(
    () => browser.observe().selection?.hex ?? null,
    (hex) => hex !== null && !sameHex(hex, before),
    CLICK_WAIT_MS,
    { everyMs: HOVER_POLL_MS },
  );

async function clickThroughTheLabels({ browser, extraScreenshot }) {
  const seen = browser.read(PLATES_EXPRESSION);
  const page = browser.read("JSON.stringify({ width: innerWidth, height: innerHeight })");
  const layer = (visibility) =>
    browser.run([
      "eval",
      `void document.querySelector('${LABELS_LAYER}')?.style.setProperty("visibility", "${visibility}")`,
    ]);
  const offsetOf = ({ x, y }) => [Math.round(x - page.width / 2), Math.round(y - page.height / 2)];
  const clicks = [];
  for (const [index, label] of [...(seen?.things ?? []), ...(seen?.models ?? [])]
    .filter((thing) => thing.kind !== "order line")
    .slice(0, LABEL_CLICKS)
    .entries()) {
    const middle = offsetOf({ x: label.x + label.w / 2, y: label.y + label.h / 2 });
    for (let press = 0; press < ESCAPES_TO_DESELECT; press += 1) browser.press("Escape");
    const unclicked = browser.observe().selection?.hex ?? null;
    browser.tap(middle);
    const shown = await hexSelectedByAClick(browser, unclicked);
    extraScreenshot(`click-${index}`);
    layer("hidden");
    try {
      for (let press = 0; press < ESCAPES_TO_DESELECT; press += 1) browser.press("Escape");
      await readUntil(
        () => browser.observe().selection?.hex ?? null,
        (hex) => hex === null,
        CLICK_WAIT_MS,
        {
          everyMs: HOVER_POLL_MS,
        },
      );
      browser.tap(middle);
      await hexSelectedByAClick(browser, null);
    } finally {
      layer("");
    }
    clicks.push({
      label: label.text || label.kind,
      kind: label.kind,
      at: middle,
      shown,
      expected: browser.observe().selection?.hex ?? null,
    });
  }
  browser.press("Escape");
  return { clicks };
}

function clicksLandedBeneath({ played }) {
  if (played.clicks.length === 0) return blocked("no map label is drawn in view to click at");
  const same = (a, b) => a !== null && b !== null && a.col === b.col && a.row === b.row;
  const off = played.clicks.filter((click) => !same(click.shown, click.expected));
  return off.length === 0
    ? completed({ clicks: played.clicks })
    : failed(`${off.length} clicks at a label did not select the tile beneath it`, {
        clicks: played.clicks,
        off,
      });
}

function platesClear({ played }) {
  if (played.before?.models?.length && !played.readings.some(({ seen }) => seen?.opened > 0))
    return failed("Hovering the models opened no plate", played);
  const verdicts = played.readings.map(({ offset, seen }) => ({ offset, ...judgePlates(seen, played.before) }));
  return verdicts.find((verdict) => verdict.status !== "completed") ?? completed({ readings: verdicts });
}

export function drawn(scene) {
  return ({ seen }) =>
    seen.scene === scene && seen.rendered === scene
      ? completed({ scene })
      : failed(
          `expected the ${scene} scene, saw the route on ${seen.scene ?? "no scene"}, ${seen.rendered ?? "no scene"} drawn`,
        );
}

export async function selectTheArmyByTab({ browser }) {
  browser.press("Tab");
  await waitFor(browser, (seen) => seen.selection?.army?.orders > 0, ORDER_OUTCOME_WAIT_MS);
  return { army: browser.observe().selection?.army ?? null };
}

export function armyOfferedOrders({ seen, played }) {
  if (!seen.selection) return failed(NO_SELECTION_REPORT);
  if (!played.army) return blocked("Tab selected no army: none can act");
  if (!(played.army.orders > 0)) return blocked("the selected army is offered no order", { army: played.army });
  return completed({ army: played.army });
}

export async function findOrderTile(browser, verbs = ["Move", "Explore"], around = [0, 0]) {
  const scanned = [];
  for (const [dx, dy] of ORDER_TILE_CANDIDATES) {
    const offset = [around[0] + dx, around[1] + dy];
    browser.hover(offset);
    const verb = await readUntil(
      () => browser.read(ORDER_LINE),
      (title) => verbs.includes(title),
      HOVER_WAIT_MS,
      { everyMs: HOVER_POLL_MS },
    );
    scanned.push({ offset, verb });
    if (verbs.includes(verb)) return { target: { offset, verb }, scanned };
  }
  return { target: null, scanned };
}

const ORDER_TILE_CANDIDATES = [...NEIGHBOUR_RING, ...NEIGHBOUR_RING.map(([dx, dy]) => [dx * 2, dy * 2])];

export const ORDER_LINE = `JSON.stringify(document.querySelector('[data-order-line]')?.dataset.orderLine ?? null)`;

export const sameHex = (left, right) => left?.col === right?.col && left?.row === right?.row;

export const LAB_SPIRE = { mode: "frontier", lab: "spire", chainId: "0x1ab9", gameId: 1 };

const withoutNewPrograms = (verify) => (context) => {
  const {
    probe,
    window: { from, to },
  } = context;
  const built = probe.pipelineLabels.filter(([at]) => at >= from && at < to);
  return built.length ? failed("a match press built a new graphics pipeline", { built }) : verify(context);
};

export const LAB_SPIRE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 1_500, verify: withoutNewPrograms(spireArmyPicked) },
  { name: "army-panel", play: readTheArmysWayDown, watchMs: 0, verify: withoutNewPrograms(armyOffers(VEIL)) },
  { name: "enter-depth", play: enterLayer(VEIL), watchMs: 0, verify: armyEntered(1) },
];

export const HUD_SHEETS = [
  ["research", (browser) => browser.tapPlace(HUD_WORDS.research)],
  ["season", (browser) => browser.tapPlace(HUD_WORDS.season)],
  ["menu", (browser) => browser.tapPlace(onADesktop() ? HUD_WORDS.settings : HUD_WORDS.menu)],
  ["today", (browser) => browser.click(HUD_WORDS.today)],
  ["quest", openDailyQuest],
];

export const hudParts = (layout) => Object.keys(layout?.parts ?? {});

export const opensAPartBeyond = (before) => (layout) => hudParts(layout).some((part) => !before.includes(part));

export const hudPartsAtRest = (browser) => readUntilStill(() => hudParts(browser.hudLayout()), SHEET_WAIT_MS);

export const hudWithANewPart = (browser, before) =>
  readUntil(() => browser.hudLayout(), opensAPartBeyond(before), SHEET_WAIT_MS);

const SPIRE_STATE = `JSON.stringify({
  wayDown: document.querySelector("[data-way-down]")?.dataset.wayDown ?? null,
  warning: document.querySelector("[data-way-down]")?.textContent ?? null,
  wayDownAnswers: document.querySelector("[data-way-down]")?.dataset.answers === "true",
  answers: document.querySelector('[data-kit-sheet]')?.dataset.answers !== "false",
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  depths: [...document.querySelectorAll("[data-spire-depth]")].map((row) => ({
    depth: row.dataset.spireDepth,
    line: row.dataset.spireWhy ?? null,
    enabled: [...document.querySelectorAll("button")].some((button) => !button.disabled && button.getAttribute("aria-label") === ${JSON.stringify(wordTemplateAt("spire.enterLayer", [""]))} + row.dataset.spireDepth),
  })),
  commitment: document.querySelector("[data-spire-commitment]")?.textContent ?? null,
  text: document.querySelector("[data-kit-sheet]")?.innerText.replace(/\\s+/g, " ").trim() ?? null,
  army: window.__eternumMapSelection?.army ?? null,
  sent: (window.__labChain?.sent ?? []).map(({ hash, command }) => ({ hash, ...command })),
})`;

export const spireToThe = (layer) => wordTemplateAt("spire.leadsTo", [wordAt("spire.title"), layer]);

export async function readTheArmysWayDown({ browser }) {
  const state = await readUntil(
    () => browser.read(SPIRE_STATE),
    (shown) => shown.wayDownAnswers,
    SPIRE_WAIT_MS,
  );
  return { state };
}

export function armyOffers(layer) {
  return ({ played }) => {
    const { wayDown, warning, army } = played.state;
    if (!army) return failed("the Spire's army is not picked", played.state);
    if (wayDown !== layer) return failed(`the army offers ${wayDown ?? "no way down"}, not ${layer}`, played.state);
    if (warning !== wordAt("spire.cannotComeBack"))
      return failed("the army's way down does not say that it cannot come back up", played.state);
    return completed(played.state);
  };
}

export async function readTheSpireCard({ browser }) {
  const state = await readUntil(
    () => browser.read(SPIRE_STATE),
    (shown) => shown.depths.length > 0 && shown.answers,
    SPIRE_WAIT_MS,
  );
  return { state };
}

export function spireCardOffers(layer) {
  return ({ played, seen }) => {
    const shown = { ...played.state, pressed: seen.pressed };
    if (shown.sheet !== spireToThe(layer)) return failed(`${shown.sheet ?? "no card"} stands, not ${layer}'s`, shown);
    if (!shown.army) return failed("Spire dropped the army", shown);
    const offered = shown.depths.map(({ depth, line, enabled }) => `${depth}|${line}|${enabled}`);
    const expected = [`${layer}|${layer === layerName(3) ? wordAt("deep.wayDownOpen") : null}|true`];
    if (JSON.stringify(offered) !== JSON.stringify(expected))
      return failed(`the card offers ${offered.join(", ")}`, shown);
    if (shown.commitment !== wordAt("spire.cannotComeBack"))
      return failed("the card does not say that the army cannot come back up", shown);
    return completed(shown);
  };
}

export function enterLayer(label) {
  return async ({ browser }) => {
    const before = browser.read(SPIRE_STATE);
    browser.click(wordTemplateAt("spire.enterLayer", [label]));
    const moved = (shown) => shown.sent.length > before.sent.length && shown.army?.hex.row !== before.army?.hex.row;
    const after = await readUntil(() => browser.read(SPIRE_STATE), moved, ORDER_OUTCOME_WAIT_MS);
    const framed = (camera) => camera !== null && hexesApart(camera, after.army.hex) <= FRAMED_WITHIN_HEXES;
    const camera = await readUntil(() => browser.read(MAP_CAMERA), framed, SPIRE_WAIT_MS);
    return { before, after, camera };
  };
}

export function armyEntered(layer) {
  return ({ played }) => {
    const { before, after } = played;
    const word = layerName(layer);
    const command = after.sent.at(-1);
    if (after.sent.length !== before.sent.length + 1 || command?.kind !== "EnterDepth")
      return failed("Enter sent no EnterDepth command", { before, after });
    if (Number(command.fields.explorer_id) !== before.army?.id || command.fields.depth !== String(layer))
      return failed(`EnterDepth was sent for ${JSON.stringify(command.fields)}`, { before, after });
    if (!onTheRealmsOwnMap(after.army?.hex ?? null, layer))
      return failed(`the army did not land on its realm's ${word}`, { before, after });
    if (played.camera === null || hexesApart(played.camera, after.army.hex) > FRAMED_WITHIN_HEXES)
      return failed(`the view did not switch to the army in the ${word}`, { before, after, camera: played.camera });
    if (after.army?.id !== before.army.id)
      return failed(`the army is no longer selected in the ${word}`, { before, after });
    return completed({ command, before: before.army, after: after.army, camera: played.camera });
  };
}

export function chooseLayer(word) {
  return async ({ browser }) => {
    const before = browser.read(MAP_CAMERA);
    openThePlaceMenu(browser);
    const choices = word === sharedWords.layerNames[0] ? null : browser.viewChoices();
    browser.clickTab(word);
    const moved = (camera) => camera !== null && hexesApart(camera, before) > FRAMED_WITHIN_HEXES;
    await readUntil(() => browser.read(MAP_CAMERA), moved, SPIRE_WAIT_MS);
    const after = await cameraAtRest(browser);
    return { word, choices, before, after, switchWord: browser.read(VIEW_SWITCH_WORD) };
  };
}

export function chooseLayerUnlessShown(word) {
  const choose = chooseLayer(word);
  return async (context) => (isIn(await sceneAtRest(context.browser), word, "map") ? null : choose(context));
}

async function sceneAtRest(browser) {
  let resting = { key: null, since: 0, seen: null };
  const atRest = () => {
    const seen = browser.observe();
    const key = seen.playable ? `${seen.scene}:${seen.place}` : null;
    resting = key === resting.key ? { ...resting, seen } : { key, since: Date.now(), seen };
    return key !== null && Date.now() - resting.since >= SCENE_HOLD_MS;
  };
  await readUntil(atRest, Boolean, SCENE_WAIT_MS);
  return resting.seen;
}

export function cameraAtRest(browser) {
  return readUntilStill(() => browser.read(MAP_CAMERA), SPIRE_WAIT_MS, {
    same: sameCameraHex,
    everyMs: LIST_SETTLE_MS,
  });
}

const VIEW_SWITCH_WORD = `JSON.stringify(document.querySelector('[data-place-switch]')?.dataset.place ?? document.querySelector('[data-surface-deep-switch] [role="tab"][aria-selected="true"]')?.textContent.trim() ?? null)`;

const CLOSER_NOTCHES = 4;

export function zoomCloser(direction) {
  return async ({ browser }) => {
    await zoomTheMap(browser, -100 * direction, CLOSER_NOTCHES);
    return { distance: browser.observe().worldmapDistance };
  };
}

const LIST_SETTLE_MS = 400;

export const SPIRE_WAIT_MS = 5_000;

export const SKIN_WAIT_MS = 30_000;

export const labSpireGame = (scenario) => ({ ...LAB_SPIRE, lab: scenario });

export const LAB_SETTLE = { ...labSpireGame("settle"), entersFromHome: true };

export const PICKED_ARMY = 201;

export const MERGE_WAIT_MS = 10_000;

export const POINTER_PARKED = [0, -300];

const HOVER_MARKS = `JSON.stringify({
  tip: document.querySelector('[data-order-line]')?.textContent ?? null,
  open: [...document.querySelectorAll('[data-label-face="open"]')].map(${KEY_OF_FACE}),
})`;

export async function parkThePointer(browser) {
  browser.hover(POINTER_PARKED);
  await readUntilStill(() => browser.read(HOVER_MARKS), SHEET_WAIT_MS);
}

export const TILE_BELOW_TOKEN_PX = 90;

export const DEEP_SITE_NAMES = deepSites.map(({ id, key, family, name }) => ({
  id,
  name,
  key: `deep:${key}`,
  beast: DEEP_BEASTS[family].name,
}));

export const SITE_MODEL_BELOW_PLATE = 65;

export const RACE_BOARD_STATE = `JSON.stringify((() => {
  const read = (selector) => {
    const node = document.querySelector(selector);
    const rect = node?.getBoundingClientRect();
    const pictures = [...(node?.querySelectorAll('[role="img"][aria-label]') ?? [])].map((picture) => picture.getAttribute("aria-label"));
    return { text: [node?.textContent ?? "", ...pictures].join(" "), visible: Boolean(rect && rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.top < innerHeight) };
  };
  return { race: read('[data-season-board] section[aria-label=${JSON.stringify(wordAt("aspectPage.race"))}]'), members: read('[data-season-board] [data-roster]'),
    banner: read('[data-daily-quest]'),
    scopes: window.__labChain?.scopes ?? [] };
})())`;

const UNFOLD_TUTORIAL = `JSON.stringify((() => { const fold = document.querySelector('[data-tutorial-form="reminder"] button[aria-label=${JSON.stringify(HUD_WORDS.showLesson)}]'); fold?.click(); return Boolean(fold); })())`;

const SKIP_PRESSES = 2;

const PRESS_SKIP_TUTORIAL = `JSON.stringify((() => { const skip = [...document.querySelectorAll("[data-tutorial-dock] button")].find((button) => button.textContent.trim() === ${JSON.stringify(HUD_WORDS.skipTutorial)}); skip?.click(); return Boolean(skip); })())`;

const CLOSE_SHOWN = `JSON.stringify(Boolean(document.querySelector('[aria-label="Close"]')))`;

export async function putAwayTheWalletStep(browser) {
  if (!browser.read(CLOSE_SHOWN)) return;
  browser.click(HUD_WORDS.close);
  await readUntil(
    () => browser.read(CLOSE_SHOWN),
    (shown) => !shown,
    SHEET_WAIT_MS,
  );
}

export async function skipTheTutorial(browser) {
  if (browser.read(`Boolean(document.querySelector('[data-tracker-tutorial][aria-expanded="false"]'))`)) {
    browser.run(["click", "[data-tracker-tutorial]"]);
    await readUntil(
      () => browser.read('Boolean(document.querySelector("[data-tutorial-dock]"))'),
      Boolean,
      SHEET_WAIT_MS,
    );
  }
  if (browser.read('Boolean(document.querySelector("[data-opening-overview]"))')) {
    browser.click(wordAt("opening.start"));
    await readUntil(
      () => browser.read('Boolean(document.querySelector("[data-tutorial-action]"))'),
      Boolean,
      SHEET_WAIT_MS,
    );
  }
  browser.read(UNFOLD_TUTORIAL);
  let presses = 0;
  const pressSkip = () => {
    if (presses === SKIP_PRESSES || !browser.read(PRESS_SKIP_TUTORIAL)) return false;
    presses += 1;
    return true;
  };
  await readUntil(pressSkip, (pressed) => !pressed && presses > 0, SHEET_WAIT_MS);
}

export const READ_GATES = `JSON.stringify((() => {
  const map = window.__eternumMapSelection;
  return { day: map?.deepDay, gates: map?.deepGates ?? {}, occupants: map?.deepGateOccupants ?? {}, spacing: map?.deepSpacing };
})())`;

export const FRAMED_WITHIN_HEXES = 6;

export const ACROSS_THE_PHONE_PX = [-120, 120];

export const PAN_BURSTS = 16;

export const PAN_TAP_MS = 30;

export async function panInto(browser, axis, band, keys, readPoint) {
  let [forward, back] = keys;
  let last = readPoint();
  for (let burst = 0; burst < PAN_BURSTS && last && (last[axis] < band[0] || last[axis] > band[1]); burst += 1) {
    const ahead = last[axis] < band[0];
    await panWithKeys(browser, [ahead ? forward : back], PAN_TAP_MS);
    await cameraAtRest(browser);
    const now = readPoint();
    if (now && (ahead ? now[axis] < last[axis] : now[axis] > last[axis])) [forward, back] = [back, forward];
    last = now;
  }
}

export async function openTheFeed(browser) {
  await openPlace(browser, HUD_WORDS.feed);
  return readUntil(() => browser.observe().panels.includes(HUD_WORDS.feed), Boolean, SHEET_WAIT_MS);
}

export const MERGE_STATE = `JSON.stringify({
  question: document.querySelector('[data-kit-sheet] [role="alertdialog"]')?.getAttribute("aria-label") ?? null,
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  buttons: [...(document.querySelector("[data-kit-sheet]")?.querySelectorAll("button") ?? [])].map((button) => button.getAttribute("aria-label") || button.textContent.trim()),
  sent: (window.__labChain?.sent ?? []).map(({ command }) => command.kind),
  destroyed: (window.__labChain?.sent ?? []).flatMap(({ answered }) =>
    answered.filter(({ model, value }) => model === "ExplorerTroops" && value === null).map(({ key }) => Number(key.split(":")[1]))),
})`;

const tilesUnderTokens = (
  kind,
  belowPx,
) => `JSON.stringify(Object.fromEntries([...document.querySelectorAll('${labelFaces(kind)}')]
  .filter((face) => face.dataset.labelFace !== "open" && face.getClientRects().length > 0)
  .map((face) => [${KEY_OF_FACE}(face).split(":")[1], ${tileOfFace("face", belowPx)}])))`;

export const ARMY_TILES = tilesUnderTokens("army", TILE_BELOW_TOKEN_PX);

const SITE_TILES = tilesUnderTokens("structure", TILE_BELOW_SITE_TOKEN_PX);

export async function pickTheSpireArmy({ browser }) {
  const armies = browser.armies();
  for (const { label } of armies) {
    await pickArmy(browser, label);
    if (browser.observe().selection?.army?.id === PICKED_ARMY) return { armies, army: label };
  }
  return { armies, army: null };
}

export function spireArmyPicked({ played }) {
  return played.army ? completed(played) : failed(`no army on the HUD selects army ${PICKED_ARMY}`, played);
}

export async function openTheMerge({ browser }, tiles) {
  await parkThePointer(browser);
  tiles.byArmy = browser.read(ARMY_TILES);
  const other = Object.keys(tiles.byArmy).find((id) => Number(id) !== PICKED_ARMY);
  if (!other) return { tiles: tiles.byArmy, state: null };
  browser.rightClick(tiles.byArmy[other]);
  const state = await readUntil(
    () => browser.read(MERGE_STATE),
    (shown) => shown.sheet !== null,
    MERGE_WAIT_MS,
  );
  return { tiles: tiles.byArmy, state };
}

export function mergeCardOpen({ played }) {
  if (Object.keys(played.tiles ?? {}).length !== 2)
    return failed("the map does not draw the realm's two armies", played);
  if (!played.state?.sheet) return failed("the right-click on the other army opened no card", played);
  const merge = played.state.buttons.find((text) => text.startsWith(wordAt("transferTroops.merge")));
  return merge ? completed({ ...played, merge }) : failed("the card offers no Merge", played);
}

const WINDOW_STATE_WAIT_MS = 5_000;

export async function readInPage(devTools, expression) {
  const { result } = await devTools.send("Runtime.evaluate", { expression, returnByValue: true });
  return JSON.parse(result.value ?? "null");
}

export function tabShown(devTools, visibility) {
  const shown = () => readInPage(devTools, "JSON.stringify(document.visibilityState)").catch(() => null);
  return readUntil(shown, (state) => state === visibility, WINDOW_STATE_WAIT_MS);
}

export async function setWindowState(devTools, windowState) {
  const { windowId } = await devTools.sendToBrowser("Browser.getWindowForTarget", { targetId: devTools.targetId });
  await devTools.sendToBrowser("Browser.setWindowBounds", { windowId, bounds: { windowState } });
}

const STILL_MS = 6_000;

export const realmLoadSteps = (labScenario = null) => [
  { name: "map-still", play: holdStill, watchMs: 0, verify: inScene("map") },
  { name: "first-realm", play: goTo("Realm", "hex"), watchMs: 0, verify: inScene("hex") },
  { name: "realm-still", play: holdStill, watchMs: 0, verify: inScene("hex") },
  { name: "back-to-map", play: goTo("Map", "map"), watchMs: 0, verify: inScene("map") },
  { name: "realm-again", play: goTo("Realm", "hex"), watchMs: 0, verify: inScene("hex") },
  { name: "reload-on-realm", play: reloadOn("Realm", "hex", labScenario), watchMs: 0, verify: inScene("hex") },
];

export async function returnToCastle(browser) {
  browser.press("Escape");
  await goTo("Map", "map")({ browser });
  await goTo("Realm", "hex")({ browser });
  await holdStill();
}

export async function holdStill() {
  await watchFor(STILL_MS);
  return {};
}

export function reloadOn(place, scene, labScenario = null) {
  const reload = labScenario
    ? `(() => {
        const lab = new URL("/lab/game", location.origin);
        lab.searchParams.set("scenario", ${JSON.stringify(labScenario)});
        lab.searchParams.set("scene", ${JSON.stringify(scene)});
        for (const [key, value] of new URLSearchParams(location.search)) {
          if (key === "rendererMode" || key === "dev") lab.searchParams.set(key, value);
        }
        setTimeout(() => location.assign(lab), 0);
      })()`
    : "setTimeout(() => location.reload(), 0)";
  return async ({ browser }) => {
    const before = browser.observe();
    browser.run(["eval", reload]);
    const back = await waitFor(
      browser,
      (seen) => seen.timeOrigin !== before.timeOrigin && isIn(seen, place, scene),
      PLAYABLE_WAIT_MS,
    );
    if (back) await watchFor(SCENE_HOLD_MS);
    return {
      reloaded: browser.observe().timeOrigin !== before.timeOrigin,
      milestones: browser.read("JSON.stringify(window.__eternumGameEntryTimeline ?? [])"),
    };
  };
}

export const panTheMapForTheSession = {
  name: "pan",
  play: ({ browser }) => panWithKeys(browser, MAP_PAN_KEYS, MAP_PAN_KEY_MS),
};

export const firstEntrySteps = () => {
  const shared = { game: null, aspect: null };
  return [
    rehearsalStep({ name: "found-a-realm", play: (context) => foundHostRealm(context, shared) }),
    { ...FRONTIER_MAP.opening[0], name: "on-map", play: goTo("Map", "map") },
    rehearsalStep({
      name: "deploy-and-explore",
      play: (context) => sendOneOrder(context, REHEARSAL_WORDS.explore),
      sends: 0,
    }),
  ];
};

export const BARRACKS = "Barracks";

export const BUILD_BARRACKS_STEP = {
  name: "build-barracks",
  play: async ({ browser }) => {
    const built = await buildOnAnOpenPlot({ browser }, BARRACKS);
    if (!built.plot) return built;
    await readUntil(() => browser.read(SHEET_NAME) !== "Build", Boolean, ORDER_OUTCOME_WAIT_MS);
    browser.press("Escape");
    browser.tap(built.plot);
    const sheet = await readUntil(
      () => browser.read(SHEET_NAME),
      (name) => name === BARRACKS,
      SHEET_WAIT_MS,
    );
    return { ...built, sheet };
  },
  watchMs: 3_000,
  verify: ({ played }) =>
    played.sheet === BARRACKS ? completed(played) : failed("Barracks did not appear on the chosen plot", played),
};

export const REHEARSAL_WORDS = {
  copyLink: wordAt("invite.copy"),
  invite: wordAt("referrals.invite"),
  enterDeep: wordTemplateAt("spire.enterLayer", [layerName(3)]),
  move: wordAt("move"),
  explore: wordAt("explore"),
  attack: wordAt("deep.attack"),
  forecasts: {
    lost: wordAt("fight.willLoseArmy"),
    holds: wordAt("fight.holds"),
    victory: wordAt("fight.willWin"),
  },
  take: wordAt("deep.take"),
};

export async function selectArmy(browser, army) {
  for (const { label } of browser.armies()) {
    await pickArmy(browser, label);
    if (browser.observe().selection?.army?.id === army) return true;
  }
  return false;
}

export function rehearsalStep({ name, as, play, sends = 1 }) {
  return {
    name,
    as,
    watchMs: 0,
    play: async (context) => {
      const before = context.browser.read(SENT_ACTIONS);
      const played = await play(context);
      if (played.blocked || played.failed || played.already || sends === 0) return played;
      const sent = await readUntil(
        () => sentSince(before, context.browser.read(SENT_ACTIONS)),
        (actions) => actions.length >= sends,
        ORDER_OUTCOME_WAIT_MS,
      );
      const receipts = await receiptsOf(context.owner, gameShardOf(context.browser), sent);
      return { ...played, receipts };
    },
    verify: ({ played }) => {
      if (played.blocked) return blocked(played.blocked, played);
      if (played.failed) return failed(played.failed, played);
      if (sends === 0 || played.already) return completed(played);
      if (played.receipts.length < sends)
        return failed(`the page sent ${played.receipts.length} of the step's ${sends} actions`, played);
      if (!allApplied(played.receipts)) return failed("the chain did not apply every action the step sent", played);
      return completed(played);
    },
  };
}

export async function foundHostRealm(context, shared) {
  const seated = await takeASeat(context, shared);
  return seated.already ? seated : { ...seated, ...(await knightsAtHome(context.browser)) };
}

export async function takeASeat({ browser }, shared) {
  const choices = await readUntil(() => browser.read(ASPECT_CHOICES), askedForAnAspect, PLAYABLE_WAIT_MS);
  const [first] = choices;
  const order = first ? await chooseAspect(browser, first.name) : null;
  await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
  shared.game = gameShardOf(browser);
  if (!order) return { already: "the host founded in this game earlier", game: shared.game };
  shared.aspect = first.name;
  return { aspect: shared.aspect, order, game: shared.game };
}

export async function knightsAtHome(browser) {
  const docked = browser.armies();
  const deploy = await offeredDeploy(browser);
  browser.press("Escape");
  if (docked.length > 0)
    return { docked, deploy, failed: "the founded realm docks an army: its Knights start at home" };
  if (!offersItsKnightsOut(deploy)) return { deploy, failed: "the founded realm offers no Knights at home to deploy" };
  return { deploy };
}

export const DEEP_LAYER = layerName(3);

export async function receiptOfTheNextAction({ browser, owner }, before) {
  const sent = await readUntil(
    () => sentSince(before, browser.read(SENT_ACTIONS)),
    (actions) => actions.length > 0,
    ORDER_OUTCOME_WAIT_MS,
  );
  const [receipt] = await receiptsOf(owner, gameShardOf(browser), sent.slice(-1));
  return receipt ?? null;
}

export async function sendOneOrder(context, verb) {
  const deployed = await deployWhenTheDockIsEmpty(context);
  if (deployed?.blocked || deployed?.failed) return deployed;
  const before = context.browser.read(SENT_ACTIONS);
  const order = await orderBesideArmy(context, verb);
  if (!order.army) return { deployed, order, blocked: "the dock holds no army to send" };
  if (!order.target) return { deployed, order, blocked: `nothing beside the readiest army offers ${verb}` };
  const receipt = await receiptOfTheNextAction(context, before);
  if (!receipt?.applied) return { deployed, order, receipt, failed: `the chain did not apply the ${verb}` };
  return { deployed, army: order.armyId, receipt };
}

const REHEARSAL_ARMY_TROOPS = 500;

async function deployWhenTheDockIsEmpty(context) {
  if (context.browser.armies().length > 0) return null;
  return deployAnArmy(context, REHEARSAL_ARMY_TROOPS);
}

export async function deployAnArmy(context, atMost) {
  const { browser, extraScreenshot } = context;
  if (!browser.read(buttonLabelled("^Deploy"))) return { blocked: "the dock has no open slot to deploy into" };
  const docked = browser.armies().length;
  const before = browser.read(SENT_ACTIONS);
  const deploy = await deployFromTheDock(context, undefined, undefined, atMost);
  extraScreenshot("deploy");
  if (!deploy.locate) return { deploy, blocked: "the dock offers no Deploy sheet with troops to send" };
  const receipt = await receiptOfTheNextAction(context, before);
  if (!receipt)
    return { offers: browser.read(SHEET_BUTTONS), blocked: "the Deploy sheet sent nothing: no troops at home" };
  if (!receipt.applied) return { receipt, failed: "the chain did not apply the Deploy" };
  const arrived = await readUntil(() => browser.armies().length > docked, Boolean, ORDER_OUTCOME_WAIT_MS);
  return arrived ? { receipt } : { receipt, failed: "the deployed army did not reach the dock" };
}

export const OATH_PICK = "[data-oath-pick]";

const OATH_WAITING = "[data-oath-waiting]";

const oathConfirm = (verb) => sheetButton(verb, '[data-oath-pick] [role="alertdialog"]');

export async function openTheWaitingOath(browser) {
  const token = await readUntil(() => browser.read(elementAt(OATH_WAITING)), Boolean, SHEET_WAIT_MS);
  if (token && !browser.read(elementAt(OATH_PICK))) browser.tap(token.offset);
  return readUntil(() => browser.read(elementAt(OATH_PICK)), Boolean, SHEET_WAIT_MS);
}

export const NO_SELECTION_REPORT =
  "the page reports no map selection (window.__eternumMapSelection): this build cannot show it";

export const onADesktop = () => VIEWPORT.width >= DESKTOP_MIN_WIDTH;

export async function linesLoggedDuring(browser, provoke) {
  const logged = () => browser.run(["console"], { allowFailure: true }).split("\n");
  const before = logged().length;
  await provoke();
  const provoked = () =>
    logged()
      .slice(before)
      .map((line) => line.trim());
  await readUntil(provoked, (lines) => refusalErrors(lines).length > 0, REFUSAL_LOG_MS);
  return readUntilStill(provoked, REFUSAL_LOG_MS, {
    same: (now, last) => refusalErrors(now).length === refusalErrors(last).length,
    everyMs: REFUSAL_LINES_GAP_MS,
  });
}

export function orderVerb(bar) {
  if (!bar) return null;
  return bar.short ? "short" : bar.verb;
}

export async function waitFor(browser, predicate, timeoutMs) {
  return predicate(await readUntil(() => browser.observe(), predicate, timeoutMs));
}

export const ARMY_BAR = release.definition.rules.troop_stamina_config.stamina_knight_max;

export const readArmyStep = (number, { slots, stamina }) => ({
  name: `read-army-${number}`,
  play: async ({ browser }) => {
    const close = browser.read(ARMY_SHEET_NAME);
    if (close) {
      await closeTheCardItOpened(browser);
      await letThePickedArmyGo(browser);
    }
    const name = await readUntil(() => browser.read(dockArmyName(number)), Boolean, SHEET_WAIT_MS);
    const army =
      name &&
      (await readUntil(
        () => browser.read(buttonLabelled(`^${exactly(name)}$`)),
        (button) => button?.region.width > 0,
        SHEET_WAIT_MS,
      ));
    if (!army?.region.width) return { close, name, army };
    if (!onADesktop() && browser.read(PICKED_IN_ROW) !== name) {
      browser.tap(army.offset);
      await readUntil(
        () => browser.read(PICKED_IN_ROW),
        (picked) => picked === name,
        SHEET_WAIT_MS,
      );
    }
    browser.tap(army.offset);
    await readUntil(
      () => browser.read(ARMY_SHEET_NAME),
      (sheet) => sheet === name,
      SHEET_WAIT_MS,
    );
    const seen = browser.read(`(() => {
      const sheet = document.querySelector(${JSON.stringify(ARMY_SHEET)});
      const sockets = sheet?.querySelector("[data-oath-slots]");
      const rect = sockets?.getBoundingClientRect();
      const meter = sheet?.querySelector('[data-stamina-line] [role="meter"]');
      return {
        sheet: sheet?.getAttribute("aria-label") ?? null,
        slots: Number(sockets?.dataset.oathSlots),
        locked: sockets?.querySelectorAll("[data-locked]").length,
        stamina: Number(meter?.getAttribute("aria-valuemax")),
        visible: Boolean(rect && rect.width && rect.height && rect.top >= 0 && rect.bottom <= innerHeight),
      };
    })()`);
    return { ...seen, name, tapped: army, selected: browser.read(SELECTED_ARMY) };
  },
  watchMs: 0,
  verify: ({ played }) =>
    played.visible && played.slots === slots && played.locked === MOST_OATH_SLOTS - slots && played.stamina === stamina
      ? completed(played)
      : failed(`Army ${number} must show ${slots} Oath slots and a ${stamina} stamina bar`, played),
});

const MOST_OATH_SLOTS =
  researchRules.OATH_SLOTS_FIRST +
  release.definition.structures.research_rules.Some.rows.find(({ row }) => row === researchRules.OATH_SLOTS_RESEARCH)
    .last_level;
