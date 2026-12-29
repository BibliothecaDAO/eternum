import { drawnWithin, LOW_BUDGET } from "./low-budget.mjs";
import {
  BuildingType,
  formatCharge,
  REALM_LEVELS,
  RESOURCE_PRECISION,
  ResourcesIds,
  sharedWords,
} from "@bibliothecadao/types";
import { nativeResearchConstants as researchRules } from "../../../../../contracts/l3/world-native/schema/balance.gen.ts";
import { balanceChange } from "../lab-answers.mjs";
import { blocked, completed, failed } from "../evidence.mjs";
import { MAP_CAMERA } from "../../proof-wait.mjs";
import { readUntil, watchFor } from "../wait.mjs";
import { shopButton } from "../../shop-button.mjs";
import { wordAt, wordTemplateAt } from "../../words-table.mjs";
import { VIEWPORT } from "../browser-session.mjs";
import {
  FRAMED_WITHIN_HEXES,
  HUD_SHEETS,
  HUD_WORDS,
  LAB_CHAIN_LENGTH,
  MERGE_CONFIRM_BUTTON,
  MERGE_STATE,
  SHEET_NAME,
  SHEET_WAIT_MS,
  VEIL,
  armyDeployed,
  armyEntered,
  armyOffers,
  armyOnScreen,
  armyRegion,
  armySelected,
  armyToken,
  arrives,
  attackFromTheSiteCard,
  buildOnAnOpenPlot,
  openTheBuildSheet,
  buttonLabelled,
  buttonNamed,
  cameraAtRest,
  zoomTheMap,
  clickToResultStep,
  deployFromTheDock,
  elementAt,
  enterLayer,
  exactly,
  exploreBesideArmy,
  findOrderTile,
  goTo,
  hexesApart,
  holdStill,
  returnToCastle,
  hudPartsAtRest,
  hudWithANewPart,
  inScene,
  mergeCardOpen,
  onADesktop,
  openPlace,
  openTheArmyPanel,
  openTheMerge,
  opensAPartBeyond,
  orderBesideArmy,
  panTheMapForTheSession,
  pickTheSpireArmy,
  playFromHome,
  readTheArmysWayDown,
  reportTheFirstFrame,
  selectTheArmyByTab,
  selectTheReadiestArmy,
  sheetButton,
  wheelIntoView,
  sheetRegion,
  spireArmyPicked,
  tileRegion,
  tokensShowTheChainsCounts,
  zoomOutAndIn,
  zoomedOutAndIn,
} from "./shared.mjs";

const SETTLE_RESULT_MS = 25_000;

const exploredTile = ({ played, actionLatency, since }) => {
  const record = (actionLatency.clientActions ?? []).find(
    (action) => action.operation === "explore_reveal" && action.phases.click >= since && action.targetHex,
  );
  return (
    record && {
      presented: `explore:${record.targetHex.col},${record.targetHex.row}`,
      target: played.target && tileInterior(played.target),
    }
  );
};

const builtBuilding = ({ actionLatency }) => {
  const building = (actionLatency.chainAnswers ?? [])
    .filter(({ kind }) => kind === "CreateBuilding")
    .at(-1)
    ?.answered.find(({ model }) => model === "Building")?.value;
  return building && { presented: `building:${building.inner_col},${building.inner_row}:${building.category}` };
};

export const ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  clickToResultStep("explore", "Explore", exploreBesideArmy, exploredTile),
  clickToResultStep(
    "move",
    "Move",
    (context) => orderBesideArmy(context, "Move"),
    ({ played }) => played.armyId && { presented: `walk:${played.armyId}` },
  ),
  { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
  clickToResultStep("level-up", "LevelUp", raiseTheCastle, ({ played }) => played.raisedTo && { watch: "level-up" }),
  clickToResultStep("build", "CreateBuilding", buildOnAnOpenPlot, builtBuilding),
  { name: "back-to-map", play: backToTheMap, watchMs: 3_000, verify: backOnTheMap },
];

export const ENTER_ON_THE_MAP_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "enter-opens-chat",
    play: pressEnterOverAnOrderTile,
    watchMs: 2_000,
    verify: ({ played }) => {
      if (!played.target) return failed("no tile beside the army offers an order", played);
      if (played.sent.after !== played.sent.before) return failed("Enter sent an order", played);
      return played.typing ? completed(played) : failed("Enter did not open the chat to type in", played);
    },
  },
];

const TYPING_IN_CHAT = `JSON.stringify(document.activeElement?.matches("input, textarea") ? document.activeElement.getAttribute("aria-label") : null)`;

async function pressEnterOverAnOrderTile({ browser, extraScreenshot }) {
  const { army } = await selectTheArmyByTab({ browser });
  await holdStill();
  const armyAt = armyOnScreen(browser, army?.id ?? null);
  if (!armyAt) return { army, armyAt };
  const { target } = await findOrderTile(browser, ["Explore", "Move"], armyAt);
  if (!target) return { army, armyAt };
  const pointed = extraScreenshot("pointed");
  const before = browser.read(LAB_CHAIN_LENGTH);
  browser.press("Enter");
  const typing = await readUntil(() => browser.read(TYPING_IN_CHAT), Boolean, SHEET_WAIT_MS);
  await holdStill();
  return { army, target, typing, pointed, sent: { before, after: browser.read(LAB_CHAIN_LENGTH) } };
}

export const SPIRE_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 1_500, verify: armySelected },
  { name: "way-down", play: readTheArmysWayDown, watchMs: 0, verify: armyOffers(VEIL) },
  clickToResultStep(
    "enter-depth",
    "EnterDepth",
    enterTheVeilFromItsArmy,
    ({ played }) => played.armyId && { presented: `army-shown:${played.armyId}` },
  ),
];

async function enterTheVeilFromItsArmy({ browser }) {
  const armyId = browser.observe().selection?.army?.id ?? null;
  browser.click(wordTemplateAt("spire.enterLayer", [VEIL]));
  const locate = () => {
    const armyAt = armyOnScreen(browser, armyId);
    return armyAt && armyRegion(armyAt);
  };
  return { armyId, locate };
}

export const FIGHT_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 1_500, verify: armySelected },
  clickToResultStep(
    "attack",
    "BattleGuard",
    attackFromTheSiteCard,
    ({ played }) => played.watching && { watch: "fought" },
  ),
];

export const FIGHT_LOST_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 1_500, verify: armySelected },
  { name: "attack-lost", play: attackAndLoseTheArmy, watchMs: 500, verify: lostWithNothingOpen },
];

const LOSS_WAIT_MS = 10_000;
const NOTHING_OPENS_MS = 3_000;

async function attackAndLoseTheArmy(context) {
  const { browser } = context;
  const attacked = await attackFromTheSiteCard(context);
  const readTheLoss = () => ({
    ...browser.read(MERGE_STATE),
    selected: browser.observe().selection?.army ?? null,
  });
  const isLost = ({ destroyed, selected }) => destroyed.includes(attacked.army) && selected === null;
  const lost = await readUntil(readTheLoss, isLost, LOSS_WAIT_MS);
  const opened = await readUntil(readTheLoss, ({ sheet }) => sheet !== null, NOTHING_OPENS_MS);
  return { ...attacked, sent: lost.sent, destroyed: lost.destroyed, selected: lost.selected, sheet: opened.sheet };
}

function lostWithNothingOpen({ played }) {
  if (!played.sent?.includes("BattleGuard"))
    return failed(`no attack was sent (offered ${played.offered?.join(", ")})`);
  if (!played.destroyed?.includes(played.army)) return failed(`the chain did not answer ${played.army} lost`);
  if (played.selected !== null)
    return failed(`expected no army selected after its loss, saw ${JSON.stringify(played.selected)}`);
  return played.sheet === null
    ? completed({ army: played.army })
    : failed(`expected nothing to open after the loss, saw ${played.sheet}`);
}

export function mergeActionSteps() {
  const tiles = { byArmy: null };
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
    { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
    { name: "open-merge", play: (context) => openTheMerge(context, tiles), watchMs: 0, verify: mergeCardOpen },
    clickToResultStep("merge", "ManageTroops", (context) => mergeTheArmies(context, tiles), mergedAway),
  ];
}

async function mergeTheArmies({ browser }, tiles) {
  const merge = browser.read(MERGE_BUTTON);
  if (!merge) return { merge, tiles: tiles.byArmy };
  browser.tap(merge.offset);
  const confirm = await readUntil(() => browser.read(MERGE_CONFIRM_BUTTON), Boolean, SHEET_WAIT_MS);
  if (confirm) browser.tap(confirm.offset);
  return { merge, confirm, tiles: tiles.byArmy };
}

const MERGE_BUTTON = sheetButton(wordAt("transferTroops.merge"));

export function transferActionSteps() {
  const tiles = { byArmy: null };
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
    { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
    { name: "open-transfer", play: (context) => openTheMerge(context, tiles), watchMs: 0, verify: mergeCardOpen },
    clickToResultStep(
      "transfer",
      "ManageTroops",
      (context) => sendSomeTroops(context, tiles),
      ({ played }) => played.watching && { watch: "transferred" },
    ),
  ];
}

const TROOPS_SENT = 500;
const PART_SENT = wordTemplateAt("transferTroops.move", [String(TROOPS_SENT)]);

const TRANSFER_AMOUNT = '[data-kit-sheet] input[aria-label^="Troops "]:not([type=range])';

async function sendSomeTroops({ browser }, tiles) {
  browser.run(["fill", TRANSFER_AMOUNT, String(TROOPS_SENT)]);
  const move = await readUntil(() => browser.read(sheetButton(PART_SENT)), Boolean, SHEET_WAIT_MS);
  if (!move) return { move };
  const tokens = Object.keys(tiles.byArmy ?? {}).map((army) => browser.read(armyToken(army))?.region);
  if (tokens.length !== 2 || !tokens.every(Boolean)) return { move: move.name, tokens };
  reportTheFirstFrame(browser, "transferred", tokensShowTheChainsCounts(browser, "ManageTroops"));
  browser.tap(move.offset);
  return { move: move.name, watching: true, region: boxAround(tokens) };
}

const boxAround = (regions) => {
  const left = Math.min(...regions.map((region) => region.left));
  const top = Math.min(...regions.map((region) => region.top));
  const right = Math.max(...regions.map((region) => region.left + region.width));
  const bottom = Math.max(...regions.map((region) => region.top + region.height));
  return { left, top, width: right - left, height: bottom - top };
};

export const DEPLOY_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  clickToResultStep("deploy", "CreateExplorer", deployFromTheDock, armyDeployed),
  {
    name: "conscription-waits-for-the-city",
    play: ({ browser }) => readResearchRow(browser, researchRules.CONSCRIPTION_RESEARCH),
    watchMs: 0,
    verify: ({ played }) =>
      played.state === "locked" &&
      played.offered === false &&
      played.reasons?.includes(wordTemplateAt("researchTree.needsLevel", [REALM_LEVELS[1]]))
        ? completed(played)
        : failed("Conscription must be locked at a Settlement and name the City", played),
  },
];

const researchNode = (row) => `[data-node="row-${row}"]`;

async function readResearchRow(browser, row) {
  await openPlace(browser, HUD_WORDS.research);
  const node = await wheelIntoView(browser, researchNode(row));
  if (!node) return { node };
  browser.tap(node.offset);
  await readUntil(
    () => browser.read(`Boolean(document.querySelector("[data-research-footer] [data-lock-reason]"))`),
    Boolean,
    SHEET_WAIT_MS,
  );
  return browser.read(`JSON.stringify({
    state: document.querySelector('${researchNode(row)}')?.dataset.state ?? null,
    offered: [...document.querySelectorAll("[data-research-footer] button")].some(
      (button) => button.textContent.trim() === ${JSON.stringify(wordAt("researchTree.upgrade"))} && !button.disabled),
    reasons: [...document.querySelectorAll("[data-research-footer] [data-lock-reason]")].map((reason) => reason.textContent.trim()),
  })`);
}

export const SETTLE_ACTION_STEPS = [
  clickToResultStep("settle", "SettleSeason", playFromHome, enteredOnTheRealm, { watchMs: SETTLE_RESULT_MS }),
];

function enteredOnTheRealm({ played }) {
  const third = Math.floor(VIEWPORT.height / 3);
  return (
    played.entry && {
      presented: "entered",
      target: { left: 0, top: VIEWPORT.height - third, width: VIEWPORT.width, height: third },
    }
  );
}

const RESEARCH_COMMAND = "Research";

export const RESEARCH_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  clickToResultStep(
    "research",
    RESEARCH_COMMAND,
    researchWellLore,
    ({ played }) => played.watching && { watch: "researched" },
  ),
  clickToResultStep("raise-fields", RESEARCH_COMMAND, raiseFields, ({ played, actionLatency }) => {
    const answer = (actionLatency.chainAnswers ?? []).filter(({ kind }) => kind === RESEARCH_COMMAND).at(-1);
    if (!answer) return undefined;
    const essence = balanceChange(answer, ResourcesIds.Essence);
    const labor = balanceChange(answer, ResourcesIds.Labor);
    if (!played.summary?.endsWith(fieldsGain("250%", "275%")) || !played.price?.startsWith(`${formatCharge(37_000)} `))
      return failed("Fields 6 must show its gain and 37,000 Essence for the next", played);
    if (essence !== -37_000n * BigInt(RESOURCE_PRECISION) || labor !== undefined)
      return failed("Fields 7 must cost 37,000 Essence and no labor", {
        essence: String(essence),
        labor: String(labor),
      });
    return played.watching && { watch: "fields-raised" };
  }),
  {
    name: "last-levels-are-complete",
    play: async ({ browser }) => ({
      rations: browser.read(elementAt(researchNode(researchRules.RATIONS_RESEARCH)))?.state ?? null,
      oathSlots: browser.read(elementAt(researchNode(researchRules.OATH_SLOTS_RESEARCH)))?.state ?? null,
    }),
    watchMs: 0,
    verify: ({ played }) =>
      played.rations === "done" && played.oathSlots === "done"
        ? completed(played)
        : failed("Rations 19 and Oath slots 2 must show as complete", played),
  },
];

const fieldsGain = (now, next) => `${now} ${wordTemplateAt("researchTree.reaches", ["→", next])}`;

const FIELDS_NODE = researchNode(researchRules.FIELDS_RESEARCH);

async function raiseFields({ browser, extraScreenshot }) {
  const node = await readUntil(() => browser.read(elementAt(FIELDS_NODE)), Boolean, SHEET_WAIT_MS);
  if (!node) return { node };
  browser.tap(node.offset);
  const upgrade = await readUntil(
    () => browser.read(buttonNamed(`${wordAt("researchTree.upgrade")} ${wordAt("researchTree.names.fields")}`)),
    Boolean,
    SHEET_WAIT_MS,
  );
  if (!upgrade) return { node, upgrade };
  const shown = browser.read(`JSON.stringify({
    summary: document.querySelector("[data-choice-summary]")?.textContent ?? null,
    price: document.querySelector('[data-research-footer] [role="img"][aria-label]')?.getAttribute("aria-label") ?? null,
  })`);
  extraScreenshot("fields-six");
  const raised = JSON.stringify(fieldsGain("275%", "300%"));
  reportTheFirstFrame(
    browser,
    "fields-raised",
    `document.querySelector("[data-choice-summary]")?.textContent.endsWith(${raised}) === true`,
  );
  browser.tap(upgrade.offset);
  return { ...shown, watching: true, region: node.region };
}

const STAMINA_METER = '[data-kit-sheet] [data-stamina-line] [role="meter"]';

const REFILL_HELD = `^${wordTemplateAt("shop.itemShort", [wordAt("shop.items.StaminaRefill.short"), "[0-9,]+"])}`;

const SPENT_TO = 20;

async function spendTheRefilledBar(browser) {
  browser.read(`(() => {
    const used = window.__labChain.sent.filter(({ command }) => command.kind === "UseItem").at(-1);
    const slot = used.answered.find(({ model }) => model === "RealmSlot");
    const stamina = { ...slot.value.stamina, amount: "${SPENT_TO}" };
    window.__labChain.writeBlock([{ ...slot, value: { ...slot.value, stamina } }]);
    return true;
  })()`);
  await barFallsTo(browser, SPENT_TO);
}

const barFallsTo = (browser, most) =>
  readUntil(
    () => browser.read(`Number(document.querySelector('${STAMINA_METER}')?.getAttribute("aria-valuenow"))`),
    (held) => held <= most + 1,
    SHEET_WAIT_MS,
  );

const REFILL_AND_GAIN = `${REFILL_HELD} ${exactly(wordTemplateAt("shop.refillGives", ["GAIN"])).replace("GAIN", "([0-9,]+)")}$`;

const offeredRefill = (browser) =>
  readUntil(() => browser.read(buttonLabelled(REFILL_AND_GAIN)), Boolean, SHEET_WAIT_MS);

const gainSaidBy = (refill) => Number(refill.name.match(REFILL_AND_GAIN).at(-1).replaceAll(",", ""));

const refillTheArmy =
  (prepare) =>
  async ({ browser, extraScreenshot }) => {
    await prepare?.(browser);
    const panel = await openTheArmyPanel(browser);
    if (!panel.region) return { panel };
    const refill = await offeredRefill(browser);
    if (!refill) return { panel, refill };
    extraScreenshot("refill-offered");
    const held = browser.read(`Number(document.querySelector('${STAMINA_METER}')?.getAttribute("aria-valuenow"))`);
    const shown = { gives: gainSaidBy(refill), held };
    if (!(shown.gives > 0)) return { panel, refill, shown };
    reportTheFirstFrame(browser, "refilled", staminaRefilled(shown.held + shown.gives));
    browser.tap(refill.offset);
    return { bought: refill.name, shown, watching: true, region: panel.region };
  };

const refillStep = (name, prepare) =>
  clickToResultStep(name, "UseItem", refillTheArmy(prepare), ({ played }) => played.watching && { watch: "refilled" });

export const REPEATED_REFILL_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  refillStep("refill-1"),
  ...["refill-2", "refill-3", "refill-4"].map((name) => refillStep(name, spendTheRefilledBar)),
];

export const ARMY_KEYS_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 1_500, verify: spireArmyPicked },
  { name: "way-down", play: readTheArmysWayDown, watchMs: 0, verify: armyOffers(VEIL) },
  { name: "enter-the-veil", play: enterLayer(VEIL), watchMs: 1_500, verify: armyEntered(1) },
  refillStep("refill-in-the-panel"),
];

export const SHOP_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  refillStep("refill"),
  clickToResultStep("get-pass", "BuySeal", getThePass, ({ played }) => played.watching && { watch: "pass-held" }),
];

const STAMINA_ANSWERED = `(window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "UseItem").at(-1)
    ?.answered.find(({ model }) => model === "RealmSlot")?.value.stamina.amount`;

const staminaRefilled = (promised) => `(() => {
  const bought = ${STAMINA_ANSWERED};
  const meter = document.querySelector('${STAMINA_METER}');
  if (bought === undefined || !meter?.hasAttribute("aria-valuenow")) return false;
  const minuteRegained = Number(bought) - ${promised};
  return minuteRegained >= 0 && minuteRegained <= 1 && Number(meter.getAttribute("aria-valuenow")) >= Number(bought);
})()`;

async function closeEverySheet(browser) {
  while (browser.read(SHEET_NAME) !== null) {
    browser.press("Escape");
    await readUntil(
      () => browser.read(SHEET_NAME),
      (name) => name === null,
      SHEET_WAIT_MS,
    );
  }
}

async function getThePass({ browser, extraScreenshot }) {
  await closeEverySheet(browser);
  browser.tapPlace(HUD_WORDS.shop);
  const card = await readUntil(() => browser.read(SEAL_CARD), Boolean, SHEET_WAIT_MS);
  if (!card) return { card };
  extraScreenshot("seal-card");
  browser.tap(card.offset);
  const pay = `^${wordTemplateAt("shop.payFragments", ["[0-9,]+ \\S+"])}$`;
  const pass = await readUntil(() => browser.read(sheetButton(pay)), Boolean, SHEET_WAIT_MS);
  if (!pass) return { card: card.name, pass };
  extraScreenshot("seal-window");
  reportTheFirstFrame(browser, "pass-held", passHeld);
  browser.tap(pass.offset);
  return {
    watching: true,
    locate: () => browser.read(elementAt("[data-shop-seal][data-owned]"))?.region,
  };
}

const SEAL_CARD = `JSON.stringify((() => {
  const card = document.querySelector(${JSON.stringify(shopButton(sharedWords.ancientSeal.one))});
  if (!card) return null;
  card.scrollIntoView({ block: "nearest" });
  const rect = card.getBoundingClientRect();
  return {
    name: card.getAttribute("aria-label"),
    offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)],
  };
})())`;

const passHeld = `(() => {
  const answer = (window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "BuySeal").at(-1);
  return answer?.answered.some(({ model }) => model === "Seal") === true &&
    document.querySelector("[data-shop-seal][data-owned]") !== null;
})()`;

const WELL_LORE_NODE = '[data-node="well"]';

const SHRINE_LORE_NODE = '[data-node="shrine"]';

async function researchWellLore({ browser }) {
  await openPlace(browser, HUD_WORDS.research);
  const node = await readUntil(() => browser.read(elementAt(WELL_LORE_NODE)), Boolean, SHEET_WAIT_MS);
  const shrine = browser.read(elementAt(SHRINE_LORE_NODE))?.state ?? null;
  if (!node || node.state !== "ready" || shrine !== "locked") return { node, shrine };
  browser.tap(node.offset);
  const research = await readUntil(() => browser.read(buttonNamed("Upgrade Well lore")), Boolean, SHEET_WAIT_MS);
  if (!research) return { node, research };
  reportTheFirstFrame(browser, "researched", wellLoreResearched);
  browser.tap(research.offset);
  return { node: node.state, watching: true, region: node.region };
}

const wellLoreResearched = `(() => {
  const answer = (window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "Research").at(-1);
  return answer?.answered.some(({ model }) => model === "RealmResearch") === true &&
    document.querySelector(${JSON.stringify(WELL_LORE_NODE)})?.dataset.state === "done" &&
    document.querySelector(${JSON.stringify(SHRINE_LORE_NODE)})?.dataset.state === "ready";
})()`;

export const DEMOLISH_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
  clickToResultStep("demolish", "DestroyBuilding", demolishABuilding, buildingDemolished),
];

async function demolishABuilding({ browser }, candidates = FIRST_RING_CANDIDATES) {
  browser.press("Escape");
  const tapped = [];
  for (const offset of candidates) {
    browser.tap(offset);
    const remove = await readUntil(() => browser.read(sheetButton("^Delete$")), Boolean, SHEET_WAIT_MS);
    tapped.push({ offset, sheet: browser.read(SHEET_NAME) });
    if (remove) {
      browser.tap(remove.offset);
      const confirm = await readUntil(() => browser.read(sheetButton("^Confirm delete$")), Boolean, SHEET_WAIT_MS);
      if (!confirm) return { tapped, confirm };
      browser.tap(confirm.offset);
      return { tapped, plot: offset, region: tileRegion(offset) };
    }
    if (browser.read(SHEET_NAME) !== null) browser.press("Escape");
  }
  return { tapped };
}

const FIRST_RING = [
  [-80, -120],
  [75, -120],
  [160, -5],
  [90, 110],
  [-90, 110],
  [-170, -20],
];

const FIRST_RING_CANDIDATES = [
  ...FIRST_RING,
  ...FIRST_RING.map(([dx, dy]) => [Math.round(dx * 0.6), Math.round(dy * 0.6)]),
];

const LONE_POND = "8,10";
const PLOT_BESIDE_THE_POND = "9,10";
const POND = sharedWords.buildingNames[BuildingType.Pond];

const besideThePond = () => [onADesktop() ? [-170, -20] : [-102, -12]];

const builtBesideThePond = (actionLatency) =>
  (actionLatency.chainAnswers ?? [])
    .filter(({ kind }) => kind === "CreateBuilding")
    .at(-1)
    ?.answered.find(
      ({ model, value }) => model === "Building" && `${value?.inner_col},${value?.inner_row}` === PLOT_BESIDE_THE_POND,
    );

const partedFromThePond = (actionLatency) => {
  const removed = (actionLatency.chainAnswers ?? [])
    .filter(({ kind }) => kind === "DestroyBuilding")
    .at(-1)
    ?.answered.find(({ model, value }) => model === "Building" && value === null);
  return removed !== undefined && removed.key === builtBesideThePond(actionLatency)?.key;
};

const lonePondRedrawn =
  (changed) =>
  ({ actionLatency }) =>
    changed(actionLatency) && { presented: `building:${LONE_POND}:${BuildingType.Pond}` };

const FARM = sharedWords.frontierBuildingNames[BuildingType.ResourceWheat].one;
const TAVERN = sharedWords.frontierBuildingNames[BuildingType.Tavern].one;
const WORKSHOP = sharedWords.frontierBuildingNames[BuildingType.ResourceLabor].one;
const PLACING_FIGURES = `JSON.stringify(Array.from(document.querySelectorAll('[data-build-placing] [data-build-does], [data-label-type="ghost"]'), (node) => node.textContent))`;
const PLACING_GAIN = /[+−-][\d,.]+(?:\/min|%)/;
const FARM_RATE = /\+([\d,.]+)\/min/;
const TURNS = 2;
const BUILDING_CARD = `JSON.stringify(document.querySelector("[data-building-card]")?.textContent ?? null)`;

const theFarm = () => (onADesktop() ? [-260, 115] : [-156, 69]);

async function readTheFarmCard({ browser }) {
  browser.press("Escape");
  browser.tap(theFarm());
  const sheet = await readUntil(
    () => browser.read(SHEET_NAME),
    (name) => name === FARM,
    SHEET_WAIT_MS,
  );
  return { sheet, card: browser.read(BUILDING_CARD) };
}

const farmMakes = {};
const farmReads = (name, isRight = () => true) => ({
  name,
  play: readTheFarmCard,
  watchMs: 0,
  verify: ({ played }) => {
    farmMakes[name] = Number(FARM_RATE.exec(played.card ?? "")?.[1]);
    return farmMakes[name] > 0 && isRight(farmMakes[name])
      ? completed({ ...played, farmMakes })
      : failed("the Farm's card does not read the rate its places give", { ...played, farmMakes });
  },
});

async function holdAGhost({ browser }, building) {
  const { plot, tapped } = await openTheBuildSheet(browser, besideThePond());
  if (!plot) return { tapped };
  const choice = await wheelIntoView(browser, `[data-build-card="${building}"]`);
  if (!choice) throw new Error(`No ${building} in the Build sheet`);
  browser.tap(choice.offset);
  const figures = await readUntil(
    () => browser.read(PLACING_FIGURES),
    (rows) => rows.length > 0,
    SHEET_WAIT_MS,
  );
  return { plot, figures };
}

const ghostOf = (building) => ({
  name: `ghost-${building.toLowerCase()}`,
  play: (context) => holdAGhost(context, building),
  watchMs: 1_500,
  verify: ({ played }) =>
    played.figures?.length === 1 && PLACING_GAIN.test(played.figures[0])
      ? completed(played)
      : failed(`expected one gain on the ${building} strip`, played),
});

async function turnAndBuild(context) {
  const held = await holdAGhost(context, WORKSHOP);
  if (!held.plot) return held;
  context.browser.click(wordAt("places.allBuildings"));
  const picked = await wheelIntoView(context.browser, `[data-build-card="${WORKSHOP}"][aria-pressed="true"]`);
  if (!picked) throw new Error(`Lost the selected ${WORKSHOP} in the Build sheet`);
  await holdStill();
  context.extraScreenshot("plot-choices");
  context.browser.tap(picked.offset);
  for (let turn = 0; turn < TURNS; turn += 1) context.browser.click(wordAt("turn"));
  await holdStill();
  const turned = context.extraScreenshot("turned");
  context.browser.click("Build");
  return { ...held, turned, region: tileRegion(held.plot) };
}

const builtAsTurned = ({ actionLatency }) => {
  const answered = (actionLatency.chainAnswers ?? []).filter(({ kind }) => kind === "CreateBuilding").at(-1)?.answered;
  const facing = answered?.find(({ model }) => model === "BuildingFacing")?.value.facing;
  return facing === TURNS && { presented: `building:${PLOT_BESIDE_THE_POND}:${BuildingType.ResourceLabor}` };
};

const PETS_WAIT_MS = 15_000;
const PLACE_CARD = `JSON.stringify(document.querySelector("[data-place-now]")?.textContent ?? null)`;

const pondReadsItsStrength = {
  name: "pond-card",
  play: async ({ browser }) => {
    browser.press("Escape");
    browser.tap(besideThePond()[0]);
    return { place: await readUntil(() => browser.read(PLACE_CARD), Boolean, SHEET_WAIT_MS) };
  },
  watchMs: 1_000,
  verify: ({ played }) =>
    played.place?.includes(wordAt("places.strength"))
      ? completed(played)
      : failed("the Pond's card does not say its strength", played),
};

const FISH_WAIT_MS = 40_000;
const CATCH = `JSON.stringify(document.querySelector("[data-catch]")?.textContent ?? null)`;
const FISH_OFFERED = `JSON.stringify([...document.querySelectorAll("[data-building-card] button")].some(
  (button) => button.textContent.trim() === ${JSON.stringify(wordAt("fishing.fish"))} && !button.disabled))`;
const otherPondFish = (browser) =>
  browser.read(`JSON.stringify((()=>{
  const rooms = [...document.querySelectorAll("[data-fish-rooms] button")];
  const reachable = rooms.every((button)=>{
    const { left, top, width, height } = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(left+width/2, top+height/2));
  });
  const pond = window.__labChain.sent.findLast(({command})=>command.kind==="CatchFish").command.span[3];
  return rooms.length===8 && reachable ? rooms[Number(pond)===8 ? 4 : 0].getAttribute("aria-label") : null;
})())`);

const fishingOrders = (browser) =>
  browser.read(
    `JSON.stringify(window.__labChain.sent.filter(({command})=>["CatchFish","KeepFish"].includes(command.kind)))`,
  );

const keptAcrossLake = ([hook, swap] = []) => {
  const caught = hook?.answered.find((row) => row.model === "FishLine")?.value;
  const pond = swap?.answered.find((row) => row.model === "PondFish")?.value;
  return (
    caught?.waiting &&
    swap?.command.kind === "KeepFish" &&
    hook.command.span[3] !== swap.command.span[3] &&
    pond &&
    Number(BigInt(pond.fish) & 65535n) === Number(caught.fish)
  );
};

async function castFromTheCard(browser) {
  await readUntil(() => browser.read(FISH_OFFERED), Boolean, FISH_WAIT_MS);
  browser.click(wordAt("fishing.fish"));
  return readUntil(() => browser.read(CATCH), Boolean, PETS_WAIT_MS);
}

const pondGivesAFish = {
  name: "pond-gives-a-fish",
  play: async ({ browser }) => {
    browser.tap(besideThePond()[0]);
    const before = await readUntil(() => browser.read(PLACE_CARD), Boolean, SHEET_WAIT_MS);
    const caught = await castFromTheCard(browser);
    return { before, caught, place: browser.read(PLACE_CARD) };
  },
  watchMs: 1_000,
  verify: ({ played }) =>
    played.caught && played.place?.includes(wordTemplateAt("places.fish", ["1", "8"]))
      ? completed(played)
      : failed("one press on the Pond's card did not bring a fish and show it", played),
};

const theFullLake = () => (onADesktop() ? [-410, 340] : [-180, 312]);

const fullLakeSwapsAFish = {
  name: "full-lake-swaps-a-fish",
  play: async ({ browser, extraScreenshot }) => {
    browser.tap(theFullLake());
    const before = await readUntil(() => browser.read(PLACE_CARD), Boolean, SHEET_WAIT_MS);
    const asked = await castFromTheCard(browser);
    const choice = extraScreenshot("asked");
    const replaced = otherPondFish(browser);
    if (!replaced) return { before, asked, choice };
    browser.click(replaced);
    const kept = await readUntil(
      () => browser.read(CATCH),
      (shown) => shown && !shown.includes(wordAt("fishing.replace")),
      PETS_WAIT_MS,
    );
    return { before, asked, choice, answer: fishingOrders(browser).slice(-2), replaced, kept };
  },
  watchMs: 1_000,
  verify: ({ played }) =>
    keptAcrossLake(played.answer) &&
    played.asked?.includes(wordAt("fishing.replace")) &&
    played.kept &&
    !played.kept.includes(wordAt("fishing.replace"))
      ? completed(played)
      : failed("the full Ponds did not offer all eight fish at once to replace and keep the new one", played),
};

const PASTURE = sharedWords.buildingNames[BuildingType.Pasture];
const EMPTY_PASTURE = new RegExp(wordTemplateAt("places.pets", ["0", "(\\d+)"]));

const newPastureFills = {
  name: "new-pasture-fills",
  play: async ({ browser, extraScreenshot }) => {
    const { plot, tapped } = await buildOnAnOpenPlot({ browser }, PASTURE, besideThePond());
    const readsCard = (isRight) => readUntil(() => browser.read(PLACE_CARD), isRight, PETS_WAIT_MS);
    const offered = await readsCard((card) => EMPTY_PASTURE.test(card ?? ""));
    const rooms = EMPTY_PASTURE.exec(offered ?? "")?.[1];
    if (!rooms) return { plot, tapped, offered };
    const offer = extraScreenshot("offered");
    browser.click(wordTemplateAt("places.fill", [`${rooms} pets`]));
    const full = wordTemplateAt("places.pets", [rooms, rooms]);
    const filled = await readsCard((card) => card?.includes(full));
    return { plot, offered, offer, filled, isFull: filled?.includes(full) };
  },
  watchMs: 1_000,
  verify: ({ played }) =>
    played.isFull
      ? completed(played)
      : failed("a new Pasture did not open its card and take the pets that wait with one press", played),
};

const fromTheCastle = (step) => ({
  ...step,
  play: async (context) => {
    await returnToCastle(context.browser);
    return step.play(context);
  },
});

export const NATURE_PLACES_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
  ...[
    farmReads("farm-before"),
    ghostOf(TAVERN),
    ghostOf(WORKSHOP),
    clickToResultStep("turn-and-build", "CreateBuilding", turnAndBuild, builtAsTurned),
    clickToResultStep(
      "workshop-goes",
      "DestroyBuilding",
      (context) => demolishABuilding(context, besideThePond()),
      buildingDemolished,
    ),
    clickToResultStep(
      "pond-joins",
      "CreateBuilding",
      (context) => buildOnAnOpenPlot(context, POND, besideThePond()),
      lonePondRedrawn(builtBesideThePond),
    ),
    pondReadsItsStrength,
    pondGivesAFish,
    farmReads("farm-beside-two-ponds", (rate) => rate > farmMakes["farm-before"]),
    clickToResultStep(
      "pond-parts",
      "DestroyBuilding",
      (context) => demolishABuilding(context, besideThePond()),
      lonePondRedrawn(partedFromThePond),
    ),
    farmReads("farm-as-before", (rate) => rate === farmMakes["farm-before"]),
    newPastureFills,
    fullLakeSwapsAFish,
  ].map(fromTheCastle),
];

function buildingDemolished({ actionLatency }) {
  const removed = (actionLatency.chainAnswers ?? [])
    .filter(({ kind }) => kind === "DestroyBuilding")
    .at(-1)
    ?.answered.find(({ model, value }) => model === "Building" && value === null);
  const [, , col, row] = removed?.key.split(":") ?? [];
  return col && { presented: `building-gone:${col},${row}` };
}

const mergedAway = ({ played, actionLatency }) => {
  const removed = (actionLatency.chainAnswers ?? [])
    .filter(({ kind }) => kind === "ManageTroops")
    .at(-1)
    ?.answered.find(({ model, value }) => model === "ExplorerTroops" && value === null);
  const army = removed?.key.split(":").at(-1);
  const tile = army && played.tiles?.[army];
  return tile && { presented: `army-gone:${army}`, region: tileRegion(tile) };
};

const CASTLE_SHEET_TEXT = `document.querySelector('[data-kit-sheet][aria-label="Castle"]')?.textContent ?? ""`;

async function raiseTheCastle({ browser }) {
  browser.tap([0, 0]);
  const sheet = await readUntil(
    () => browser.read(SHEET_NAME),
    (name) => name === "Castle",
    SHEET_WAIT_MS,
  );
  if (sheet !== "Castle") return { sheet };
  const shown = browser.read(`JSON.stringify(${CASTLE_SHEET_TEXT})`);
  const level = REALM_LEVELS.findIndex((word) => shown.includes(word));
  const raisedTo = REALM_LEVELS[level + 1];
  if (level === -1 || !raisedTo) return { sheet, level: REALM_LEVELS[level] ?? null };
  const after = REALM_LEVELS[level + 2];
  const nowRaised = [
    `!text.includes(${JSON.stringify(REALM_LEVELS[level])})`,
    `text.includes(${JSON.stringify(raisedTo)})`,
    ...(after ? [`text.includes(${JSON.stringify(after)})`] : []),
  ].join(" && ");
  reportTheFirstFrame(browser, "level-up", `((text) => text !== "" && ${nowRaised})(${CASTLE_SHEET_TEXT})`);
  const region = browser.read(SHEET_REGION);
  browser.click("Upgrade");
  return { sheet, level: REALM_LEVELS[level], raisedTo, region };
}

const SHEET_REGION = sheetRegion('[data-kit-sheet][aria-label="Castle"]');

async function backToTheMap({ browser }) {
  const { timeOrigin: startedOn, scene: from } = browser.observe();
  if (from !== "hex") return { from };
  browser.run(["back"]);
  const arrived = await arrives(browser, "Map", "map");
  return {
    from,
    arrived,
    path: browser.read("JSON.stringify(location.pathname)"),
    reloaded: browser.observe().timeOrigin !== startedOn,
  };
}

function backOnTheMap({ seen, played }) {
  if (played.from !== "hex") return blocked("no realm was open to go back from", played);
  return played.reloaded ? failed("the system Back loaded the page afresh", played) : inScene("map")({ seen });
}

function tileInterior([dx, dy]) {
  return { left: VIEWPORT.width / 2 + dx - 32, top: VIEWPORT.height / 2 + dy - 25, width: 64, height: 50 };
}

export const LAB_DOUBLE_CLICK_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 1_500, verify: spireArmyPicked },
  { name: "double-click-camp", play: doubleClickTheTileOffering("Attack"), watchMs: 0, verify: leftTheMapAsItWas },
  {
    name: "double-click-spire",
    play: doubleClickTheTileOffering(wordAt("spire.order")),
    watchMs: 0,
    verify: viewWentIntoTheEtherealBelow,
  },
];

function doubleClickTheTileOffering(verb) {
  return async ({ browser }) => {
    const army = browser.observe().selection?.army ?? null;
    const { target, scanned } = await findOrderTile(browser, [verb], armyOnScreen(browser, army?.id) ?? [0, 0]);
    if (!target) return { verb, tile: null, scanned };
    const before = browser.read(MAP_CAMERA);
    browser.doubleClick(target.offset);
    const moved = (camera) => hexesApart(camera, before) > 1;
    await readUntil(() => browser.read(MAP_CAMERA), moved, DOUBLE_CLICK_WAIT_MS);
    return { verb, tile: target.offset, army: army?.hex ?? null, before, after: await cameraAtRest(browser) };
  };
}

function leftTheMapAsItWas({ played, seen }) {
  if (!played.tile) return failed(`no tile beside the army offers ${played.verb}`, played);
  const scene = inScene("map")({ seen });
  if (scene.status !== "completed") return failed(`a double-click on the camp left the map: ${scene.reason}`, played);
  if (played.after === null || hexesApart(played.after, played.before) > 1)
    return failed("a double-click on the camp moved the camera", played);
  return completed(played);
}

function viewWentIntoTheEtherealBelow({ played, seen }) {
  if (!played.tile) return failed(`no tile beside the army offers ${played.verb}`, played);
  const scene = inScene("map")({ seen });
  if (scene.status !== "completed") return failed(`a double-click on the spire left the map: ${scene.reason}`, played);
  const below = { col: played.army.col, row: played.army.row + 100 };
  if (played.after === null || hexesApart(played.after, below) > FRAMED_WITHIN_HEXES)
    return failed(`the camera looks at ${JSON.stringify(played.after)}, not Veil below the spire`, played);
  return completed(played);
}

const DOUBLE_CLICK_WAIT_MS = 2_000;

const CENSUS_BENCH_FRAMES = 20;

const CENSUS_BENCH_ROUNDS = 5;

const FRAME_CENSUS = `window.__frameCensus ??= (() => {
  const game = window.__gameRenderer;
  const held = {};
  const sceneNow = () => game.sceneManager.getSceneByName(game.sceneManager.getCurrentScene()).getScene();
  const weigh = (root) => {
    let triangles = 0;
    let meshes = 0;
    root.traverseVisible((node) => {
      if (!node.isMesh || !node.geometry) return;
      const geometry = node.geometry;
      const vertices = geometry.index ? geometry.index.count : (geometry.attributes.position?.count ?? 0);
      triangles += (vertices / 3) * (node.isInstancedMesh ? node.count : 1);
      meshes += 1;
    });
    return { triangles: Math.round(triangles), meshes };
  };
  const nameOf = (node, index) => {
    const named = node.name || node.children.find((child) => child.name)?.name || "";
    return index + ":" + node.type + (named ? ":" + named : "");
  };
  const hold = (id, apply) => {
    apply();
    held[id] = setInterval(apply, 50);
  };
  const release = (id) => {
    clearInterval(held[id]);
    delete held[id];
  };
  const switches = {
    output: (on) => {
      const renderer = game.renderer;
      if (!on) held.output = [renderer.toneMapping, renderer.outputColorSpace];
      [renderer.toneMapping, renderer.outputColorSpace] = on ? held.output : [0, "srgb-linear"];
    },
    pixel: (on) => {
      held.pixelRatio ??= game.renderer.getPixelRatio();
      game.renderer.setPixelRatio(on ? held.pixelRatio : held.pixelRatio * 0.8);
    },
  };
  const gpuFinished = async () => {
    const backend = game.renderer.backend;
    if (backend.device) return backend.device.queue.onSubmittedWorkDone();
    backend.gl.readPixels(0, 0, 1, 1, backend.gl.RGBA, backend.gl.UNSIGNED_BYTE, new Uint8Array(4));
  };
  const median = (values) => Math.round(values.toSorted((left, right) => left - right)[values.length >> 1] * 100) / 100;
  return {
    parts: () => {
      const partsOf = (parent, path) =>
        parent.children.flatMap((node, index) => {
          if (!node.visible) return [];
          const id = [...path, index];
          const part = { id: "child:" + id.join("/"), label: id.slice(0, -1).map((at) => at + "/").join("") + nameOf(node, index), ...weigh(node) };
          return path.length === 0 ? [part, ...partsOf(node, id)] : [part];
        });
      return JSON.stringify([
        ...partsOf(sceneNow(), []),
        { id: "output", label: "tone map and sRGB output pass", ownDraws: 1 },
        { id: "pixel", label: "pixel ratio x0.8", ownDraws: 0 },
      ]);
    },
    set: (id, on) => {
      if (id.startsWith("child:")) {
        const node = id.slice(6).split("/").reduce((parent, at) => parent.children[Number(at)], sceneNow());
        if (on) release(id), (node.visible = true);
        else hold(id, () => (node.visible = false));
      } else switches[id](on);
      return true;
    },
    bench: async (frames, rounds) => {
      const scene = sceneNow();
      const render = () => game.renderer.render(scene, game.camera);
      await game.renderer.compileAsync(scene, game.camera);
      render();
      await gpuFinished();
      const cpu = [];
      const whole = [];
      for (let round = 0; round < rounds; round += 1) {
        const start = performance.now();
        for (let frame = 0; frame < frames; frame += 1) render();
        cpu.push((performance.now() - start) / frames);
        await gpuFinished();
        whole.push((performance.now() - start) / frames);
      }
      return { cpuMs: median(cpu), frameMs: median(whole), draws: game.renderer.info.render.drawCalls ?? game.renderer.info.render.calls };
    },
  };
})(), true`;

async function benchTheScene(devTools) {
  const { result, exceptionDetails } = await devTools.send("Runtime.evaluate", {
    expression: `window.__frameCensus.bench(${CENSUS_BENCH_FRAMES}, ${CENSUS_BENCH_ROUNDS})`,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error(`the scene's bench threw: ${exceptionDetails.exception?.description}`);
  return result.value;
}

async function weighEachPart({ browser, devTools }) {
  if (!browser.read("Boolean(window.__gameRenderer)")) return { missing: "window.__gameRenderer" };
  browser.read(FRAME_CENSUS);
  const parts = browser.read("window.__frameCensus.parts()");
  const whole = await benchTheScene(devTools);
  const weighed = [];
  for (const part of parts) {
    browser.read(`window.__frameCensus.set(${JSON.stringify(part.id)}, false)`);
    const off = await benchTheScene(devTools);
    browser.read(`window.__frameCensus.set(${JSON.stringify(part.id)}, true)`);
    const on = await benchTheScene(devTools);
    weighed.push({ ...part, on, off, savedMs: Math.round((on.frameMs - off.frameMs) * 100) / 100 });
  }
  return {
    whole,
    parts: weighed.filter(drawsWhatItOwns).toSorted((left, right) => right.savedMs - left.savedMs),
    unweighed: weighed.filter((part) => !drawsWhatItOwns(part)),
  };
}

const drawsWhatItOwns = (part) => part.ownDraws === undefined || part.on.draws - part.off.draws === part.ownDraws;

const weighedEachPart = (onScene) => (context) => {
  if (context.played.missing)
    return blocked(`the page reports no renderer (${context.played.missing})`, context.played);
  if (!context.played.parts?.length) return failed("no part of the scene was weighed", context.played);
  const scene = onScene(context);
  return scene.status === "completed" ? completed(context.played) : scene;
};

const holdAPanelOpen = ([name, open]) => ({
  name: `panel-${name}`,
  play: async ({ browser }) => {
    browser.press("Escape");
    const before = await hudPartsAtRest(browser);
    await open(browser);
    const layout = await hudWithANewPart(browser, before).catch(() => null);
    await holdStill();
    browser.press("Escape");
    return { opened: Boolean(layout && opensAPartBeyond(before)(layout)) };
  },
  watchMs: 1_000,
  verify: ({ played }) => (played.opened ? completed(played) : blocked(`the ${name} panel did not open`, played)),
});

const [ENTER_LAB_MAP, LAB_EXPLORE, LAB_MOVE, OPEN_LAB_REALM, LAB_LEVEL_UP, LAB_BUILD, LAB_BACK_TO_MAP] = ACTION_STEPS;

export const FRAME_BUDGET_STEPS = [
  ENTER_LAB_MAP,
  { name: "map-still", play: holdStill, watchMs: 0, verify: inScene("map") },
  { ...panTheMapForTheSession, watchMs: 1_000, verify: inScene("map") },
  { name: "zoom", play: zoomOutAndIn, watchMs: 1_000, verify: zoomedOutAndIn(inScene("map")) },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 3_000, verify: armySelected },
  LAB_EXPLORE,
  LAB_MOVE,
  ...HUD_SHEETS.map(holdAPanelOpen),
  OPEN_LAB_REALM,
  { name: "realm-still", play: holdStill, watchMs: 0, verify: inScene("hex") },
  LAB_LEVEL_UP,
  LAB_BUILD,
  LAB_BACK_TO_MAP,
  { name: "map-after", play: holdStill, watchMs: 0, verify: inScene("map") },
];

export const FRAME_CENSUS_STEPS = [
  ENTER_LAB_MAP,
  { name: "map-census", play: weighEachPart, watchMs: 0, verify: weighedEachPart(inScene("map")) },
  OPEN_LAB_REALM,
  { name: "realm-census", play: weighEachPart, watchMs: 0, verify: weighedEachPart(inScene("hex")) },
];

const fishingPhase = `JSON.stringify(document.querySelector("[data-fishing]")?.getAttribute("data-fishing") ?? null)`;

async function fishAtJetty({ browser, base, devTools }, full = false) {
  browser.eval(
    "(()=>{const url=new URL(location.href);url.searchParams.set('jetty','1');history.replaceState(history.state,'',url);return true})()",
  );
  if (!full && !onADesktop()) {
    await zoomTheMap(browser, 100, 14);
    await holdStill();
  }
  browser.tap(full ? theFullLake() : onADesktop() ? [-270, 0] : [-125, 0]);
  const fish = await readUntil(() => browser.read(FISH_OFFERED), Boolean, FISH_WAIT_MS);
  if (!fish) return { card: browser.read(BUILDING_CARD) };
  browser.screenshot(`${base}-pond.jpg`);
  browser.click(wordAt("fishing.fish"));
  const seen = [];
  const phase = async (expected, timeout = 3000) => {
    const shown = await readUntil(
      () => browser.read(fishingPhase),
      (p) => p === expected,
      timeout,
      { everyMs: 50 },
    );
    seen.push(shown);
    if (shown !== expected) return false;
    browser.screenshot(`${base}-${expected}.jpg`);
    return true;
  };
  if (!(await phase("ready"))) return { seen };
  const x = Math.round(VIEWPORT.width / 2),
    y = Math.round(VIEWPORT.height / 2);
  const press = (down) =>
    onADesktop()
      ? devTools.send("Input.dispatchMouseEvent", {
          type: down ? "mousePressed" : "mouseReleased",
          x,
          y,
          button: "left",
          clickCount: 1,
        })
      : devTools.send("Input.dispatchTouchEvent", {
          type: down ? "touchStart" : "touchEnd",
          touchPoints: down ? [{ x, y }] : [],
        });
  await press(true);
  await watchFor(850);
  if (!(await phase("aiming"))) {
    await press(false);
    return { seen };
  }
  await press(false);
  if (!(await phase("waiting")) || !(await phase("nibble", 5000)) || !(await phase("bite", 6000))) return { seen };
  browser.tap([0, 0]);
  if (full) {
    const hooked = await readUntil(
      () => browser.read(fishingPhase),
      (p) => p === "red" || p === "landed",
      5000,
      { everyMs: 50 },
    );
    if (hooked === "red") {
      for (let tug = 0; tug < 2; tug++) {
        if (!(await phase("green"))) return { seen };
        await press(true);
        await readUntil(
          () => browser.read(fishingPhase),
          (p) => p !== "green",
          3000,
          { everyMs: 50 },
        );
        await press(false);
      }
    }
  }
  if (!(await phase("landed", 5000))) return { seen };
  if (full) {
    const replaced = otherPondFish(browser);
    if (!replaced) return { seen };
    browser.click(replaced);
  }
  if (!(await phase("kept"))) return { seen };
  const answer = fishingOrders(browser);
  return { seen, answer };
}

export const FISHING_STEPS = [
  ...NATURE_PLACES_STEPS.slice(0, 2),
  {
    name: "cast",
    play: (context) => fishAtJetty(context),
    watchMs: 1000,
    verify: ({ played }) => {
      const rows = played.answer?.[0]?.answered;
      const caught = rows?.find((row) => row.model === "FishLine")?.value;
      const pond = rows?.find((row) => row.model === "PondFish")?.value;
      return played.answer?.length === 1 &&
        caught?.fish &&
        !caught.waiting &&
        pond &&
        Number(BigInt(pond.fish) & 65535n) === Number(caught.fish)
        ? completed(played)
        : failed("The hooked fish did not enter the Pond", played);
    },
  },
  {
    name: "jetty",
    play: ({ browser }) => ({ phase: browser.read(fishingPhase) }),
    watchMs: 4000,
    verify: (context) => {
      if (context.played.phase !== "ready") return failed("The line did not return to ready", context.played);
      return onADesktop() ? completed(context.played) : drawnWithin(LOW_BUDGET.realm, context);
    },
  },
  {
    name: "leave-jetty",
    play: async ({ browser }) => {
      browser.press("Escape");
      return {
        phase: await readUntil(
          () => browser.read(fishingPhase),
          (p) => p === null,
          SHEET_WAIT_MS,
        ),
      };
    },
    watchMs: 1000,
    verify: ({ played }) => (played.phase === null ? completed(played) : failed("Still fishing", played)),
  },
];

export const SWAP_STEPS = [
  ...NATURE_PLACES_STEPS.slice(0, 2),
  {
    name: "swap",
    play: (context) => fishAtJetty(context, true),
    watchMs: 1000,
    verify: ({ played }) => {
      return played.answer?.length === 2 && keptAcrossLake(played.answer)
        ? completed(played)
        : failed("The chosen room missed its fish", played);
    },
  },
];
