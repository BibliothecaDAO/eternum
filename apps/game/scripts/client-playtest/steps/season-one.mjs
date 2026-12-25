import { deepAxialToTile, nativeQuestConstants as quest } from "@bibliothecadao/eternum/game-client";
import { aspects, dailyQuests, Direction, getHexDistance, getNeighborHexes } from "@bibliothecadao/types";
import { readFileSync } from "node:fs";
import { boxOfFace, KEY_OF_FACE, labelFaces } from "../map-labels.mjs";
import { FIGHT_PLACES } from "../offered-fight.mjs";
import { readUntil } from "../wait.mjs";
import { wordTemplateAt } from "../../words-table.mjs";
import { answerStandingPrompts, ENTRY_BUTTON, findGameEntry, OPEN_PLACE } from "../player-entry.mjs";
import { SENT_ACTIONS } from "../chain-receipts.mjs";
import {
  ASPECT_CHOICES,
  askedForAnAspect,
  BARRACKS,
  BUILD_BARRACKS_STEP,
  DEEP_LAYER,
  DEEP_SITE_NAMES,
  FRONTIER_MAP,
  HUD_WORDS,
  NEIGHBOUR_RING,
  OATH_PICK,
  ORDER_LINE,
  ORDER_OUTCOME_WAIT_MS,
  PLAYABLE_WAIT_MS,
  RACE_BOARD_STATE,
  READ_GATES,
  REHEARSAL_WORDS,
  SHEET_WAIT_MS,
  SITE_MODEL_BELOW_PLATE,
  armyOnScreen,
  buttonLabelled,
  chooseAspect,
  claimTheDailyQuest,
  deployAnArmy,
  elementAt,
  findTheAttack,
  focusTheArmyFromItsDock,
  foundHostRealm,
  goTo,
  inScene,
  isIn,
  knightsAtHome,
  onADesktop,
  openPlace,
  openTheWaitingOath,
  pickArmy,
  pressSpire,
  readTheArmyPanel,
  readTheQuestObjective,
  receiptOfTheNextAction,
  rehearsalStep,
  sameHex,
  selectArmy,
  sendOneOrder,
  sheetButton,
  takeASeat,
  waitFor,
} from "./shared.mjs";

const buttonIn = (selector, pattern) => `JSON.stringify((() => {
  const nameOf = (candidate) => candidate.getAttribute("aria-label") || candidate.textContent.trim();
  const button = [...document.querySelectorAll(${JSON.stringify(selector)})].flatMap((place) => [...place.querySelectorAll("button")])
    .find((candidate) => new RegExp(${JSON.stringify(pattern)}).test(nameOf(candidate)));
  if (!button) return null;
  const rect = button.getBoundingClientRect();
  return { name: nameOf(button), offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)] };
})())`;

const DEEP_SITE_FACES = `[...document.querySelectorAll('${labelFaces("deep-site")}')]`;

const DEEP_SITE_KEYS = new Set(DEEP_SITE_NAMES.map(({ name }) => name));

const DEEP_SITE_PLATES = `JSON.stringify(${DEEP_SITE_FACES}.flatMap((face) => {
    const box = ${boxOfFace("face")};
    if (!box) return [];
    if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) return [];
    return [{ key: ${KEY_OF_FACE}(face),
      token: [Math.round(box.left + box.width / 2 - innerWidth / 2), Math.round(box.bottom + ${SITE_MODEL_BELOW_PLATE} - innerHeight / 2)] }];
  }))`;

const DEEP_SITE_CARD = `JSON.stringify((() => {
  const sheet = document.querySelector("[data-kit-sheet]");
  return {
    name: sheet?.getAttribute("aria-label") ?? null,
    text: sheet?.textContent ?? "",
    holder: sheet?.querySelector("[data-deep-side]")?.dataset.deepSide ?? null,
    guard: sheet?.querySelector("[data-deep-guard]")?.dataset.deepGuard ?? null,
    occupiedSlots: Number(sheet?.querySelector("[data-deep-guards-on]")?.dataset.deepGuardsOn ?? NaN),
    buttons: [...(sheet?.querySelectorAll("button:not([disabled])") ?? [])].map((button) => button.getAttribute("aria-label") || button.textContent.trim()),
  };
})())`;

export function s1RehearsalSteps() {
  const shared = {
    game: null,
    aspect: null,
    link: null,
    deepArmy: null,
    allyDeepArmy: null,
  };
  return [
    rehearsalStep({ name: "found-the-host-realm", play: (context) => foundHostRealm(context, shared) }),
    rehearsalStep({ name: "answer-a-standing-oath", play: answerAStandingOath, sends: 0 }),
    { ...FRONTIER_MAP.opening[0], name: "host-on-map", play: goTo("Map", "map") },
    rehearsalStep({ name: "copy-the-invite-link", play: (context) => copyInviteLink(context, shared), sends: 0 }),
    rehearsalStep({
      name: "ally-founds-from-the-invite",
      as: "ally",
      play: (context) => foundFromInvite(context, shared),
    }),
    rehearsalStep({
      name: "ally-shares-the-aspect",
      as: "ally",
      play: (context) => readOwnAspect(context, shared),
      sends: 0,
    }),
    { ...FRONTIER_MAP.opening[0], name: "ally-on-map", as: "ally", play: goTo("Map", "map") },
    rehearsalStep({
      name: "ally-sends-an-army",
      as: "ally",
      play: (context) => sendOneOrder(context, REHEARSAL_WORDS.explore),
      sends: 0,
    }),
    rehearsalStep({ name: "ally-fights-on-the-surface", as: "ally", play: fightOnTheSurface, sends: 0 }),
    { name: "ally-opens-realm", as: "ally", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
    rehearsalStep({ name: "ally-builds-a-barracks", as: "ally", play: buildABarracksOnce }),
    { ...FRONTIER_MAP.opening[0], name: "ally-back-on-map", as: "ally", play: goTo("Map", "map") },
    { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
    rehearsalStep({ name: "build-barracks", play: buildABarracksOnce }),
    { ...FRONTIER_MAP.opening[0], name: "back-on-map", play: goTo("Map", "map") },
    rehearsalStep({
      name: "send-an-army",
      play: (context) => sendOneOrder(context, REHEARSAL_WORDS.explore),
      sends: 0,
    }),
    rehearsalStep({ name: "fragment-spends-are-off", play: fragmentSpendsAreOff, sends: 0 }),
    rehearsalStep({ name: "fight-on-the-surface", play: fightOnTheSurface, sends: 0 }),
    rehearsalStep({ name: "enter-the-deep", sends: 0, play: (context) => enterTheDeep(context, shared, "deepArmy") }),
    rehearsalStep({
      name: "fight-a-beast",
      play: (context) => actAtADeepSite(context, shared, "deepArmy", BEAST_SITE),
    }),
    rehearsalStep({
      name: "ally-enters-the-deep",
      sends: 0,
      as: "ally",
      play: (context) => enterTheDeep(context, shared, "allyDeepArmy"),
    }),
    rehearsalStep({
      name: "ally-fights-a-guard",
      as: "ally",
      play: (context) => actAtADeepSite(context, shared, "allyDeepArmy", RIVAL_SITE),
    }),
    rehearsalStep({
      name: "ally-takes-an-empty-site",
      as: "ally",
      play: (context) => actAtADeepSite(context, shared, "allyDeepArmy", EMPTY_SITE),
    }),
  ];
}

export function s1TestnetSteps() {
  const shared = { game: null, aspect: null };
  return [
    rehearsalStep({ name: "found-the-host-realm", play: (context) => foundHostRealm(context, shared) }),
    { ...FRONTIER_MAP.opening[0], name: "host-on-map", play: goTo("Map", "map") },
    rehearsalStep({
      name: "send-an-army",
      play: (context) => sendOneOrder(context, REHEARSAL_WORDS.explore),
      sends: 0,
    }),
    rehearsalStep({ name: "fragment-spends-are-off", play: fragmentSpendsAreOff, sends: 0 }),
  ];
}

export function seatThen(step) {
  const shared = { game: null, aspect: null };
  return [rehearsalStep({ name: "seat-in-the-game", play: (context) => takeASeat(context, shared) }), step];
}

export function dailyQuestSteps() {
  return [
    ...seatThen(rehearsalStep({ name: "play-the-daily-quest", play: playTheQuest })),
    rehearsalStep({ name: "claim-the-daily-quest", play: claimTheQuestOnce }),
  ];
}

const QUEST_STANDING = `JSON.stringify(document.querySelector("[data-quest-standing]")?.dataset.questStanding ?? null)`;

const standIn = (place, scene) => async (context) =>
  isIn(context.browser.observe(), place, scene) ? null : goTo(place, scene)(context);

const QUEST_PLAYS = {
  [quest.DEPLOY]: { reach: standIn("Map", "map"), play: (context) => deployAnArmy(context, QUEST_ARMY_TROOPS) },
  [quest.MAP]: {
    reach: standIn("Map", "map"),
    play: (context) => sendOneOrder(context, REHEARSAL_WORDS.explore),
  },
  [quest.HUNT]: { reach: standIn("Map", "map"), play: huntAGuard },
  [quest.UPGRADE]: { reach: standIn("Realm", "hex"), play: BUILD_BARRACKS_STEP.play },
};

const HUNT_STEPS = 16;

async function huntAGuard(context) {
  const { browser } = context;
  const home = browser.read(MAP_CENTRE_HEX);
  const hunt = { guards: await guardsBesideTheArmies(browser), refused: [], steps: [] };
  while (hunt.steps.length < HUNT_STEPS) {
    if (!hunt.raised && shouldRaiseAnArmy(browser, hunt)) {
      hunt.raised = await deployAnArmy(context, Infinity);
      if (hunt.raised.failed) return { ...hunt, failed: hunt.raised.failed };
    }
    const hunter = strongestArmy(browser);
    if (!hunter) return { ...hunt, blocked: "the dock holds no army to hunt with" };
    const fight = await strikeTheGuardBeside(context, hunter);
    if (fight.failed || fight.receipt) return { ...hunt, ...fight };
    if (fight.hex) {
      hunt.refused.push(fight);
      hunt.guards.push(fight);
      if (!hunt.raised && shouldRaiseAnArmy(browser, hunt)) continue;
    }
    const prey = hunt.guards.find(({ hex }) => !hasRefused(hunt, fight.army, hex));
    const step = prey
      ? await stepTowards(context, hunter, REHEARSAL_WORDS.move, prey.hex)
      : await stepTowards(context, hunter, REHEARSAL_WORDS.explore, home);
    hunt.steps.push(step);
    if (step.blocked || !step.receipt?.applied)
      return { ...hunt, blocked: step.blocked ?? "the chain did not apply the hunting army's order" };
  }
  return { ...hunt, blocked: `no guard was beaten in ${HUNT_STEPS} steps` };
}

const shouldRaiseAnArmy = (browser, { guards }) =>
  Boolean(browser.read(buttonLabelled("^Deploy"))) && (guards.length > 0 || browser.armies().length === 0);

const hasRefused = ({ refused }, hunter, guard) =>
  refused.some(({ army, hex }) => army === hunter && sameHex(hex, guard));

const MAP_CENTRE_HEX = `JSON.stringify(window.__eternumMapSelection?.camera ?? null)`;

const troopsIn = ({ label }) => Number(label.match(/[\d,]+/)?.[0].replaceAll(",", "") ?? 0);

const strongestArmy = (browser) =>
  browser.armies().toSorted((left, right) => troopsIn(right) - troopsIn(left))[0]?.label ?? null;

async function guardsBesideTheArmies(browser) {
  const guards = [];
  for (const { label } of browser.armies()) {
    const { army, hex } = await findTheGuardBeside(browser, label);
    if (hex) guards.push({ army, hex });
  }
  return guards;
}

async function findTheGuardBeside(browser, label) {
  await pickArmy(browser, label);
  const army = browser.observe().selection?.army ?? null;
  const armyAt = armyOnScreen(browser, army?.id);
  if (!armyAt) return { army: army?.id ?? null, hex: null };
  const { offset } = await findTheAttack(browser, armyAt);
  const beside = tilesBeside(army.hex, armyAt).find(({ at }) => offset && at[0] === offset[0] && at[1] === offset[1]);
  return { army: army.id, hex: beside?.hex ?? null, offset };
}

const RING_DIRECTIONS = [
  Direction.SOUTH_EAST,
  Direction.EAST,
  Direction.NORTH_EAST,
  Direction.NORTH_WEST,
  Direction.WEST,
  Direction.SOUTH_WEST,
];

const tilesBeside = ({ col, row }, [x, y]) =>
  NEIGHBOUR_RING.map(([dx, dy], index) => {
    const beside = getNeighborHexes(col, row).find(({ direction }) => direction === RING_DIRECTIONS[index]);
    return { at: [x + dx, y + dy], hex: { col: beside.col, row: beside.row } };
  });

async function strikeTheGuardBeside(context, label) {
  const { browser, extraScreenshot } = context;
  const { army, hex, offset } = await findTheGuardBeside(browser, label);
  if (!hex) return { army };
  const before = browser.read(SENT_ACTIONS);
  browser.rightClick(offset);
  const attack = await readUntil(
    () => browser.read(buttonIn(FIGHT_PLACES, `^${REHEARSAL_WORDS.attack}$`)),
    Boolean,
    SHEET_WAIT_MS,
  );
  extraScreenshot("hunt-attack-offered");
  if (!attack) return { army, failed: "the guard beside the army opened no card offering Attack" };
  const forecast = browser.read(FIGHT_FORECAST);
  const [ours, theirs] = ["ours", "theirs"].map((side) => browser.read(sideCounts(side)));
  if (!winsByStriking(forecast, ours, theirs)) {
    browser.press("Escape");
    return { army, hex, forecast, ours, theirs };
  }
  browser.tap(attack.offset);
  const receipt = await receiptOfTheNextAction(context, before);
  if (!receipt?.applied) return { army, forecast, receipt, failed: "the chain did not apply the attack" };
  const oath = await chooseAnOfferedOath(context);
  const refused = oathRefusal(oath);
  return { army, forecast, ours, theirs, receipt, oath, ...(refused && { failed: refused }) };
}

const sideCounts = (side) => `JSON.stringify(document
  .querySelector('[data-fight-side="${side}"]')
  ?.getAttribute("aria-label")
  .match(/([\\d,]+) → ([\\d,]+)/)
  ?.slice(1)
  .map((count) => Number(count.replaceAll(",", ""))) ?? null)`;

const shareKept = ([before, kept]) => kept / before;

const winsByStriking = (forecast, ours, theirs) =>
  WINNING_FORECASTS.includes(forecast) ||
  (forecast === REHEARSAL_WORDS.forecasts.holds && ours && theirs && shareKept(ours) > shareKept(theirs));

async function stepTowards(context, label, verb, goal) {
  const { browser } = context;
  await pickArmy(browser, label);
  const army = browser.observe().selection?.army;
  const armyAt = armyOnScreen(browser, army?.id);
  if (!army || !armyAt) return { label, blocked: "the army is not on screen" };
  const nearestFirst = tilesBeside(army.hex, armyAt).toSorted(
    (left, right) => getHexDistance(goal, left.hex) - getHexDistance(goal, right.hex),
  );
  for (const { at, hex } of nearestFirst) {
    browser.hover(at);
    const offered = await readUntil(
      () => browser.read(ORDER_LINE),
      (title) => title === verb,
      SHEET_WAIT_MS / 3,
    );
    if (offered !== verb) continue;
    const before = browser.read(SENT_ACTIONS);
    browser.rightClick(at);
    const receipt = await receiptOfTheNextAction(context, before);
    const step = { verb, from: army.hex, to: hex, receipt };
    if (verb !== REHEARSAL_WORDS.move || !receipt?.applied) return step;
    const arrived = await readUntil(
      () => browser.observe().selection?.army?.hex ?? null,
      (at) => sameHex(at, hex),
      ORDER_OUTCOME_WAIT_MS,
    );
    return sameHex(arrived, hex) ? step : { ...step, arrived, blocked: "the army is not on the tile it was sent to" };
  }
  return { verb, from: army.hex, blocked: `no tile beside the army offers ${verb}` };
}

const QUEST_ARMY_TROOPS = 100;

const PLAYS_A_UNIT = 6;

const unitsAsked = (objective) => Number(objective.match(/[\d,]+/)[0].replaceAll(",", ""));

async function playTheQuest(context) {
  const { browser } = context;
  if (!onADesktop()) return { blocked: "the daily quest is played at a desktop size" };
  const standing = await readUntil(() => browser.read(QUEST_STANDING), Boolean, PLAYABLE_WAIT_MS);
  if (!standing) return { failed: "the top bar shows no daily quest" };
  if (standing !== "running") return { standing, already: "the day's quest needs no play" };
  const objective = await readTheQuestObjective(browser);
  const today = dailyQuests.find(({ verb }) => objective?.startsWith(verb));
  if (!today) return { objective, failed: "the quest panel names no quest the game has" };
  const { reach, play } = QUEST_PLAYS[today.id];
  await reach(context);
  const plays = [];
  const playsAtMost = unitsAsked(objective) * PLAYS_A_UNIT;
  while (plays.length < playsAtMost) {
    const played = await play(context);
    plays.push(played);
    if (played.failed || played.blocked) return { ...played, objective, plays };
    const done = await readUntil(
      () => browser.read(QUEST_STANDING),
      (now) => now !== "running",
      ORDER_OUTCOME_WAIT_MS,
    );
    if (done && done !== "running") return { objective, plays, standing: done };
  }
  return { objective, plays, failed: `the day's quest still runs after ${plays.length} plays` };
}

async function claimTheQuestOnce(context) {
  const claim = await claimTheDailyQuest(context);
  if (!claim.collected) return { ...claim, failed: "the day's quest was not claimed" };
  return claim.ready.collect ? claim : { ...claim, already: "the day's quest was claimed earlier" };
}

async function openTheSeason(browser) {
  await openPlace(browser, HUD_WORDS.season);
  return readUntil(
    () => browser.read(RACE_BOARD_STATE),
    (state) => state.race.visible,
    PLAYABLE_WAIT_MS,
  );
}

const INVITE_WINDOW = `[role="dialog"][aria-label="${REHEARSAL_WORDS.invite}"]`;

const INVITE_LINES = `JSON.stringify(document.querySelector(${JSON.stringify(INVITE_WINDOW)})?.textContent ?? null)`;

function readerOfTheAspectFriendsStartIn() {
  const startsIn = aspects.map(({ name }) => ({ name, line: wordTemplateAt("referrals.startsIn", [name]) }));
  return (said) => startsIn.find(({ line }) => said?.includes(line))?.name ?? null;
}

async function copyInviteLink({ browser, extraScreenshot }, shared) {
  const game = browser.read("JSON.stringify(location.href)");
  browser.run(["open", `${new URL(game).origin}/referrals`]);
  await readUntil(() => browser.read(LAUNCHER_STANDS), Boolean, PLAYABLE_WAIT_MS);
  const invite = await readUntil(
    () => browser.read(buttonIn("body", `^${REHEARSAL_WORDS.invite}$`)),
    Boolean,
    PLAYABLE_WAIT_MS,
  );
  if (!invite) return { failed: "the Friends tab offers no invite" };
  browser.tap(invite.offset);
  const aspectFriendsStartIn = readerOfTheAspectFriendsStartIn();
  const lines = await readUntil(() => browser.read(INVITE_LINES), aspectFriendsStartIn, PLAYABLE_WAIT_MS);
  const aspect = aspectFriendsStartIn(lines);
  if (!aspect) return { lines, failed: "the invite does not say which Aspect friends start in" };
  if (shared.aspect && shared.aspect !== aspect)
    return { lines, failed: `the invite does not say friends start in ${shared.aspect}` };
  shared.aspect = aspect;
  browser.read(`(() => {
    const write = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = (text) => { window.__copiedInvite = text; return write(text); };
    return true;
  })()`);
  const copy = await readUntil(
    () => browser.read(buttonIn(INVITE_WINDOW, `^${REHEARSAL_WORDS.copyLink}$`)),
    Boolean,
    PLAYABLE_WAIT_MS,
  );
  if (!copy) return { lines, failed: "the invite's link was never made" };
  browser.tap(copy.offset);
  shared.link = await readUntil(
    () => browser.read("JSON.stringify(window.__copiedInvite ?? null)"),
    Boolean,
    SHEET_WAIT_MS,
  );
  extraScreenshot("invite-copied");
  browser.run(["open", game]);
  await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
  if (!shared.link || !/\/s\/[A-Za-z0-9]{8}\?via=system$/.test(shared.link))
    return { lines, link: shared.link, failed: "Copy link wrote no invite link" };
  return { lines, aspect: shared.aspect, link: shared.link };
}

const LAUNCHER_STANDS = `JSON.stringify(document.querySelector(${JSON.stringify(OPEN_PLACE)}) !== null && location.pathname)`;

async function foundFromInvite({ browser, owner, extraScreenshot }, shared) {
  if (!shared.link || !shared.game) return { blocked: "the host made no invite link" };
  browser.run(["open", shared.link]);
  const landing = await readUntil(() => browser.read(LAUNCHER_STANDS), Boolean, PLAYABLE_WAIT_MS);
  extraScreenshot("invite-landing");
  await answerStandingPrompts(browser, owner);
  const game = { chainId: shared.game.chainId, gameId: shared.game.gameId };
  await findGameEntry(browser, owner, PLAYABLE_WAIT_MS, game);
  browser.run(["click", ENTRY_BUTTON]);
  const choices = await readUntil(() => browser.read(ASPECT_CHOICES), askedForAnAspect, PLAYABLE_WAIT_MS);
  extraScreenshot("invited-aspect-step");
  if (!askedForAnAspect(choices)) return { landing, already: "the friend founded in this game earlier" };
  if (!choices.some(({ name }) => name === shared.aspect))
    return { landing, choices, failed: `the friend was not offered ${shared.aspect}` };
  const tagged = choices[0].name === shared.aspect;
  const order = await chooseAspect(browser, shared.aspect);
  await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
  return { landing, choices, tagged, order, ...(await knightsAtHome(browser)) };
}

const OWN_ASPECT = `JSON.stringify(document.querySelector("[data-season-board] [data-aspect-id][data-own]")?.getAttribute("aria-label") ?? null)`;

async function readOwnAspect({ browser }, shared) {
  await openTheSeason(browser);
  const standing = await readUntil(() => browser.read(OWN_ASPECT), Boolean, PLAYABLE_WAIT_MS);
  browser.press("Escape");
  return standing?.startsWith(shared.aspect)
    ? { standing }
    : { standing, failed: `the friend's home is not in ${shared.aspect}` };
}

function secondDeepArrival(size, gate, spacing) {
  const fields = readFileSync(
    new URL("../../../../../contracts/l3/world-native/tests/fixtures/deep-map-arrivals.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(Number);
  const count = fields.shift();
  const tile = (q, r) => deepAxialToTile(spacing, [q - 36, r - 36]);
  for (let index = 0; index < count; index++) {
    const [candidate, , , occupied] = fields.splice(0, 4);
    fields.splice(0, occupied);
    const [, tiles] = fields.splice(0, 2);
    const prefix = fields.splice(0, tiles * 2);
    const first = tile(prefix[0], prefix[1]);
    if (candidate === size && first.col === gate.col && first.row === gate.row) return tile(prefix[2], prefix[3]);
  }
  throw new Error(`No arrival vector for the size ${size} gate at ${gate.col}, ${gate.row}`);
}

async function enterTheDeep(context, shared, slot) {
  const { browser, extraScreenshot } = context;
  await focusTheArmyFromItsDock(browser);
  const panel = await readTheArmyPanel({ browser });
  if (!panel.leadsTo) return { blocked: "no army stands beside its realm's Spire", panel: panel.state };
  const { state } = await pressSpire({ browser });
  const deep = state.depths.find(({ depth }) => depth === DEEP_LAYER);
  if (!deep)
    return { blocked: `the Spire offers no ${DEEP_LAYER} row: its depth is not researched`, depths: state.depths };
  if (!deep.enabled)
    return {
      blocked: `the Spire offers no ${REHEARSAL_WORDS.enter} to the ${DEEP_LAYER}: ${deep.line}`,
      depths: state.depths,
    };
  shared[slot] = state.army?.id ?? null;
  const aspect = aspects.find(({ name }) => name === shared.aspect)?.id;
  const board = browser.read(READ_GATES);
  const gate = board.gates[aspect];
  if (!gate || !board.day) return { failed: "The gate for today's Aspect is missing", board, aspect };
  const occupant = board.occupants[aspect];
  if (occupant && (slot === "deepArmy" || occupant !== shared.deepArmy))
    return { failed: `The gate is occupied by entity ${occupant}`, board, aspect };
  const before = browser.read(SENT_ACTIONS);
  browser.click(`${REHEARSAL_WORDS.enter} ${DEEP_LAYER}`);
  const arrived = await waitFor(browser, (seen) => isIn(seen, DEEP_LAYER, "map"), PLAYABLE_WAIT_MS);
  extraScreenshot("arrived-at-the-gate");
  if (!arrived) return { depths: state.depths, failed: `Enter did not bring the army's camera into the ${DEEP_LAYER}` };
  const receipt = await receiptOfTheNextAction(context, before);
  if (!receipt?.applied) return { failed: "The chain did not apply entry to the Deep", receipt };
  const expected = occupant ? secondDeepArrival(board.day.size, gate, board.spacing) : gate;
  const selection = await readUntil(
    () => browser.observe().selection?.army ?? null,
    (army) => army?.id === Number(shared[slot]) && army.hex?.col === expected.col && army.hex?.row === expected.row,
    ORDER_OUTCOME_WAIT_MS,
  );
  if (selection?.hex?.col !== expected.col || selection?.hex?.row !== expected.row)
    return {
      failed: "The army missed the first available tile in today's arrival order",
      expected,
      selection,
      receipt,
    };
  return { depths: state.depths, army: state.army, expected, selection, receipt };
}

const BEAST_SITE = {
  verb: REHEARSAL_WORDS.attack,
  matches: (card) => card.guard === "beast",
  missing: `no ${DEEP_LAYER} site in view holds today's beast`,
};

const RIVAL_SITE = {
  verb: REHEARSAL_WORDS.attack,
  matches: (card) => card.holder === "rival" && card.occupiedSlots > 0,
  missing: `no rival Aspect holds a ${DEEP_LAYER} site in view`,
};

const EMPTY_SITE = {
  verb: REHEARSAL_WORDS.take,
  matches: (card) => card.guard === "open" || (card.holder === "rival" && card.occupiedSlots === 0),
  missing: `no ${DEEP_LAYER} site in view stands empty: each holds today's beast or a guard`,
};

const SELECTED_HEX = `JSON.stringify(window.__eternumMapSelection?.hex ?? null)`;

async function openDeepSite(browser, plate) {
  const before = JSON.stringify(browser.read(SELECTED_HEX));
  browser.tap(plate.token);
  await readUntil(
    () => JSON.stringify(browser.read(SELECTED_HEX)),
    (hex) => hex !== before,
    SHEET_WAIT_MS,
  );
  return readUntil(
    () => browser.read(DEEP_SITE_CARD),
    (card) => DEEP_SITE_KEYS.has(card.name),
    SHEET_WAIT_MS,
  );
}

async function actAtADeepSite({ browser, extraScreenshot }, shared, slot, want) {
  const army = shared[slot];
  if (army === null) return { blocked: `no army entered the ${DEEP_LAYER}` };
  if (!(await selectArmy(browser, army))) return { army, blocked: `the army that entered the ${DEEP_LAYER} is gone` };
  const seen = [];
  for (const plate of browser.read(DEEP_SITE_PLATES)) {
    const card = await openDeepSite(browser, plate);
    seen.push({ name: card.name, buttons: card.buttons });
    if (want.matches(card)) return actOnTheSite({ browser, extraScreenshot }, want);
  }
  return { army, seen, blocked: want.missing };
}

async function actOnTheSite({ browser, extraScreenshot }, want) {
  const sheetButton = (label) => browser.read(buttonIn("[data-kit-sheet]", `^${label}(?:\\s|$)`));
  const move = sheetButton(REHEARSAL_WORDS.move);
  if (move) browser.tap(move.offset);
  const verb = await readUntil(() => sheetButton(want.verb), Boolean, ORDER_OUTCOME_WAIT_MS);
  const card = browser.read(DEEP_SITE_CARD);
  extraScreenshot(`${want.verb.toLowerCase()}-offered`);
  if (!verb)
    return { card, moved: Boolean(move), blocked: `the ${card.name} never offered ${want.verb}: ${card.text}` };
  browser.tap(verb.offset);
  const claimed = (now) => now.name === card.name && now.holder === "own" && now.occupiedSlots === 0;
  const after = await readUntil(() => browser.read(DEEP_SITE_CARD), claimed, ORDER_OUTCOME_WAIT_MS);
  extraScreenshot(`after-${want.verb.toLowerCase()}`);
  if (!claimed(after))
    return { card, after, failed: `the ${card.name} was not claimed with empty slots after ${want.verb}` };
  return { site: card.name, moved: Boolean(move), card, after };
}

const SITE_SEARCH_REVEALS = 6;

async function buildABarracksOnce(context) {
  const built = await BUILD_BARRACKS_STEP.play(context);
  const stands = !built.plot && built.tapped?.some(({ sheet }) => sheet === BARRACKS);
  return stands ? { ...built, already: "the realm holds a Barracks built in this game earlier" } : built;
}

const OATH_CARD = "[data-oath-id]";

const OATH_SWEAR = "[data-oath-swear]";

const OATH_REDRAW = "[data-reroll-oath]";

const OATH_CARD_TEXTS = `JSON.stringify([...document.querySelectorAll(${JSON.stringify(OATH_CARD)})].map((card) => card.textContent.trim()))`;

const REROLL_OATH = "RerollOath";

const FRAGMENT_SPENDS = "JSON.stringify(window.__eternumFragmentSpends?.() ?? null)";

const gameSpends = (browser) => browser.read(FRAGMENT_SPENDS) ?? [];

const FRAGMENT_SPEND_CONTROLS = {
  refill: buttonLabelled("Refill"),
  shop: buttonLabelled("^(Fragments [0-9,]+|Shop)$"),
};

async function fragmentSpendsAreOff({ browser, extraScreenshot }) {
  const enabled = browser.read(FRAGMENT_SPENDS);
  if (enabled === null) return { failed: "the page reports no rules for the game" };
  if (enabled.length > 0) return { enabled, failed: `the game's rules enable ${enabled.join(", ")}` };
  const army = await focusTheArmyFromItsDock(browser);
  if (!army) return { blocked: "the dock holds no army whose panel would offer a refill" };
  extraScreenshot("army-panel");
  const controls = Object.keys(FRAGMENT_SPEND_CONTROLS);
  const shown = controls.filter((control) => browser.read(FRAGMENT_SPEND_CONTROLS[control]));
  if (shown.length > 0)
    return { army, shown, failed: `the page offers ${shown.join(" and ")} with Fragment spends off` };
  return { army, absent: controls, enabledForTheGame: enabled };
}

async function chooseAnOfferedOath(context) {
  const { browser, extraScreenshot } = context;
  const pick = await openTheWaitingOath(browser);
  if (!pick) return null;
  extraScreenshot("oath-pick");
  const cards = browser.read(OATH_CARD_TEXTS);
  const redraw = Boolean(browser.read(elementAt(OATH_REDRAW)));
  if (redraw && !gameSpends(browser).includes(REROLL_OATH))
    return { redraw, refused: "the Oath pick offers a Redraw the game's rules turn off" };
  const before = browser.read(SENT_ACTIONS);
  browser.tap(browser.read(elementAt(OATH_CARD)).offset);
  browser.tap(browser.read(elementAt(OATH_SWEAR)).offset);
  const receipt = await receiptOfTheNextAction(context, before);
  const closed = await readUntil(() => browser.read(elementAt(OATH_PICK)) === null, Boolean, ORDER_OUTCOME_WAIT_MS);
  return { cards, receipt, closed, redraw };
}

const oathRefusal = (oath) => {
  if (oath === null) return null;
  if (oath.refused) return oath.refused;
  if (!oath.receipt?.applied) return "the chain did not apply the Oath choice";
  return oath.closed ? null : "the Oath pick stayed open after its choice";
};

async function answerAStandingOath(context) {
  const oath = await chooseAnOfferedOath(context);
  const refused = oathRefusal(oath);
  if (refused) return { oath, failed: refused };
  return oath ? { oath } : { none: "no Oath pick stands over the map" };
}

async function fightOnTheSurface(context) {
  const reveals = [];
  let raised = null;
  for (let reveal = 0; ; reveal += 1) {
    const fight = await attackBesideAnArmy(context);
    if (fight.failed) return { reveals, raised, ...fight };
    if (fight.receipt) {
      const oath = await chooseAnOfferedOath(context);
      const refused = oathRefusal(oath);
      return refused ? { reveals, raised, ...fight, oath, failed: refused } : { reveals, raised, ...fight, oath };
    }
    if (fight.declined.length > 0 && !raised) {
      raised = await deployAnArmy(context, Infinity);
      if (raised.failed) return { reveals, ...fight, raised, failed: raised.failed };
    }
    if (reveal === SITE_SEARCH_REVEALS)
      return { reveals, raised, ...fight, blocked: `no site beside an army forecasts a win after ${reveal} reveals` };
    const revealed = await sendOneOrder(context, REHEARSAL_WORDS.explore);
    if (!revealed.receipt?.applied) return { reveals, ...revealed };
    reveals.push(revealed.receipt);
  }
}

const FIGHT_FORECAST = `JSON.stringify(${JSON.stringify(Object.values(REHEARSAL_WORDS.forecasts))}
  .find((word) => [...document.querySelectorAll("${FIGHT_PLACES}")].some((place) => place.textContent.includes(word))) ?? null)`;

const WINNING_FORECASTS = [REHEARSAL_WORDS.forecasts.victory];

async function attackBesideAnArmy(context) {
  const { browser, extraScreenshot } = context;
  const offered = [];
  const declined = [];
  for (const { label } of browser.armies()) {
    await pickArmy(browser, label);
    const army = browser.observe().selection?.army?.id ?? null;
    const armyAt = armyOnScreen(browser, army);
    if (!armyAt) continue;
    const target = await findTheAttack(browser, armyAt);
    offered.push({ army, offered: target.offered });
    if (!target.offset) continue;
    const before = browser.read(SENT_ACTIONS);
    if (onADesktop()) browser.rightClick(target.offset);
    else if (!target.opened) browser.tap(target.offset);
    const attack = await readUntil(
      () => browser.read(buttonIn(FIGHT_PLACES, `^${REHEARSAL_WORDS.attack}$`)),
      Boolean,
      SHEET_WAIT_MS,
    );
    extraScreenshot("attack-offered");
    if (!attack) return { army, offered, failed: "the site beside the army opened no card offering Attack" };
    const forecast = browser.read(FIGHT_FORECAST);
    if (!WINNING_FORECASTS.includes(forecast)) {
      declined.push({ army, forecast });
      browser.press("Escape");
      continue;
    }
    browser.tap(attack.offset);
    const receipt = await receiptOfTheNextAction(context, before);
    extraScreenshot("after-attack");
    if (!receipt?.applied) return { army, offered, forecast, receipt, failed: "the chain did not apply the attack" };
    return { army, offered, declined, forecast, receipt };
  }
  return { offered, declined };
}
