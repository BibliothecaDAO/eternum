import { sharedWords } from "@bibliothecadao/types";
import { completed, failed } from "../evidence.mjs";
import { labelCount } from "../map-labels.mjs";
import { readUntil, readUntilStill } from "../wait.mjs";
import { wordAt, wordTemplateAt } from "../../words-table.mjs";
import { exploreBesideArmy, HUD_WORDS, inScene, openTheFeed, PICKED_ARMY } from "./shared.mjs";
import { RECORDED_DAY_2, readTheDaySummary, summaryShows } from "./day-turn.mjs";

const ENDS = [
  { name: "survived", armyFalls: false, foeFalls: false, feed: ["BattleEvent", sharedWords.guardHolds] },
  { name: "won", armyFalls: false, foeFalls: true, feed: ["SitePayout", "+4,800"] },
  { name: "lost", armyFalls: true, foeFalls: false, feed: ["BattleEvent", sharedWords.armyLost] },
];

const REPLAY_FRAMES = 18;

const ANSWER_WAIT_MS = 20_000;

const SHEET_WAIT_MS = 10_000;

const RECORD_THE_REPLAYS = `(() => {
  const scene = window.__gameRenderer?.worldmapScene;
  const replay = scene?.combatPresentationRuntime;
  if (!replay) return JSON.stringify(false);
  if (window.__fightReplays) return JSON.stringify(true);
  window.__fightReplays = [];
  new MutationObserver((changes) => {
    const added = changes.flatMap(({ addedNodes }) => [...addedNodes]).filter((node) => node instanceof Element);
    const burst = "[data-victory-burst]";
    if (added.some((node) => node.matches(burst) || node.querySelector(burst)))
      window.__fightReplays.at(-1).victory = true;
  }).observe(document.body, { childList: true, subtree: true });
  document.head.append(
    Object.assign(document.createElement("style"), {
      textContent: '.lil-gui, [data-testid="dev-sync-overlay"] { display: none !important; }',
    }),
  );
  const drawn = new Map();
  const noteFighter = (owner, name) => {
    const original = owner[name].bind(owner);
    owner[name] = (id, ...rest) => {
      const fighter = original(id, ...rest);
      drawn.set(Number(id), Boolean(fighter));
      return fighter;
    };
  };
  noteFighter(scene.armyManager, "combatFighter");
  noteFighter(replay.deps, "structureFighter");
  const arrive = replay.replayIndexed.bind(replay);
  replay.replayIndexed = (update) => {
    const { attackerId, defenderId } = update.battleData;
    const held = (id) => Boolean(scene.getArmyDisplayPosition(id) ?? scene.getStructureHexPosition(id));
    drawn.clear();
    window.__fightReplays.push({
      attackerId,
      defenderId,
      attackerHeld: held(attackerId),
      defenderHeld: held(defenderId),
      arrivedAt: performance.now(),
      played: false,
      victory: false,
    });
    arrive(update);
  };
  const begin = replay.play.bind(replay);
  replay.play = (...fight) => {
    begin(...fight);
    const { plan } = [...replay.fights].at(-1).player;
    const seen = window.__fightReplays.find(({ played }) => !played);
    Object.assign(seen, {
      played: true,
      waitedMs: Math.round(performance.now() - seen.arrivedAt),
      attackerDrawn: drawn.get(seen.attackerId) ?? false,
      defenderDrawn: drawn.get(seen.defenderId) ?? false,
      attackerBlowAt: plan.attacker.strike?.blowLandsAt ?? null,
      defenderBlowAt: plan.defender.strike?.blowLandsAt ?? null,
      attackerFallsAt: plan.attacker.fall?.at ?? null,
      defenderFallsAt: plan.defender.fall?.at ?? null,
    });
  };
  return JSON.stringify(true);
})()`;

const AMBUSH_STATE = `JSON.stringify({
  explored: (window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "Explore").length,
  replays: window.__fightReplays ?? [],
  armyToken: document.querySelector('${labelCount(`army:${PICKED_ARMY}`)}')?.dataset.strength ?? null,
})`;

const FEED_LINES = `JSON.stringify([...document.querySelectorAll("[data-feed-line]")].map((row) => ({
  story: row.dataset.story,
  text: row.textContent.replace(/\\s+/g, " ").trim(),
})))`;

async function exploreIntoTheAmbush(context, nth) {
  const { browser, extraScreenshot } = context;
  const recording = browser.read(RECORD_THE_REPLAYS);
  const explored = await exploreBesideArmy(context);
  const answered = await readUntil(
    () => browser.read(AMBUSH_STATE),
    (shown) => shown.replays.filter(({ played }) => played).length >= nth,
    ANSWER_WAIT_MS,
    { everyMs: 50 },
  );
  for (let frame = 1; frame <= REPLAY_FRAMES; frame += 1) extraScreenshot(`replay-${frame}`);
  const ended = browser.read(AMBUSH_STATE);
  return {
    recording,
    pressedAt: explored.pressedAt ?? null,
    offered: explored.offered,
    taps: explored.taps,
    answered,
    ended,
  };
}

function ambushTold({ armyFalls, foeFalls }, nth) {
  return ({ played }) => {
    if (!played.recording) return failed("the map offers no fight replay to record", played);
    if (played.answered.explored < nth) return failed(`Explore ${nth} was not sent`, played);
    const fight = played.answered.replays[nth - 1];
    if (!fight?.played) return failed("the map played no fight", played);
    if (!fight.attackerDrawn || !fight.defenderDrawn) return failed("a side of the fight is not drawn", played);
    if (fight.attackerBlowAt === null || fight.defenderBlowAt === null) return failed("a side never struck", played);
    if (fight.attackerBlowAt >= fight.defenderBlowAt)
      return failed("the army struck before the foe that ambushed it", played);
    if ((fight.attackerFallsAt !== null) !== foeFalls) return failed("the foe's fall is not the fight's end", played);
    if ((fight.defenderFallsAt !== null) !== armyFalls) return failed("the army's fall is not the fight's end", played);
    if (played.ended.replays[nth - 1].victory !== foeFalls) return failed("Victory is not the fight's end", played);
    if ((played.ended.armyToken === null) !== armyFalls) return failed("the army's token outlived its fight", played);
    return completed(played);
  };
}

async function readTheAmbushesInTheFeed({ browser }) {
  const opened = browser.observe().panels.includes(HUD_WORDS.feed) || (await openTheFeed(browser));
  const lines = await readUntilStill(() => browser.read(FEED_LINES), SHEET_WAIT_MS);
  return { opened, lines };
}

const FOUND = "ExplorationReward";

function everyAmbushIsTold({ played }) {
  const told = played.lines.filter(({ story }) => story !== FOUND);
  const expected = ENDS.map(({ feed }) => feed).reverse();
  const matches =
    told.length === expected.length &&
    expected.every(([story, verdict], index) => told[index].story === story && told[index].text.includes(verdict));
  return matches ? completed(played) : failed("the feed does not tell the three ambushes as they ended", played);
}

export const LAB_AMBUSH_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  ...ENDS.map((end, index) => ({
    name: end.name,
    play: (context) => exploreIntoTheAmbush(context, index + 1),
    watchMs: 2_000,
    verify: ambushTold(end, index + 1),
  })),
  { name: "feed", play: readTheAmbushesInTheFeed, watchMs: 0, verify: everyAmbushIsTold },
];

const SHARE_SHEET = `[role="dialog"][aria-label="${wordAt("dayShare.share")}"]`;
const SHARE_CARD = `JSON.stringify(
  document.querySelector('${SHARE_SHEET} [data-shared-card]') &&
    document.querySelector("[data-card-to-image]").innerText.replace(/\\s+/g, " ").trim(),
)`;

async function shareTheDay({ browser }) {
  browser.click(wordAt("dayShare.share"));
  await readUntil(() => browser.read(SHARE_CARD), Boolean, SHEET_WAIT_MS);
  return { card: await readUntilStill(() => browser.read(SHARE_CARD), SHEET_WAIT_MS) };
}

const RECORDED_DAY_2_SHARED = [
  wordTemplateAt("dayShare.guardBeaten", ["483"]),
  `5 ${wordAt("sitesCleared")}`,
  "+524 Labor",
  "+7,246 Essence",
];

function theSharedDayIsWhole({ played }) {
  const missing = RECORDED_DAY_2_SHARED.filter((told) => !played.card?.includes(told));
  return missing.length === 0 ? completed(played) : failed(`the shared day misses ${missing.join(", ")}`, played);
}

export const LAB_AMBUSHED_DAY_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "day-summary",
    play: readTheDaySummary,
    watchMs: 0,
    verify: summaryShows(RECORDED_DAY_2),
  },
  {
    name: "share-the-day",
    play: shareTheDay,
    watchMs: 0,
    verify: theSharedDayIsWhole,
  },
];
