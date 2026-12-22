import { completed, failed } from "../evidence.mjs";
import { readUntil, watchFor } from "../wait.mjs";
import { wordAt } from "../../words-table.mjs";
import { exploreBesideArmy, HUD_WORDS, inScene, openTheFeed, PICKED_ARMY } from "./shared.mjs";
import { readTheDaySummary } from "./day-turn.mjs";

const ENDS = ["survived", "won", "lost"];

const REPLAY_FRAMES = 18;

const ANSWER_WAIT_MS = 20_000;

const SHEET_WAIT_MS = 10_000;

const FEED_AT_REST_MS = 1_500;

const RECORD_THE_REPLAYS = `(() => {
  const scene = window.__gameRenderer?.worldmapScene;
  const replay = scene?.combatPresentationRuntime;
  if (!replay) return JSON.stringify(false);
  if (window.__fightReplays) return JSON.stringify(true);
  window.__fightReplays = [];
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
  burst: document.querySelector("[data-victory-burst]")?.textContent ?? null,
  armyToken: document.querySelector('.mp-at[data-key="army:${PICKED_ARMY}"]')?.textContent ?? null,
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
  return { recording, pressedAt: explored.pressedAt ?? null, offered: explored.offered, answered };
}

function ambushTold(nth) {
  return ({ played }) => {
    if (!played.recording) return failed("the map offers no fight replay to record", played);
    if (played.answered.explored < nth) return failed(`Explore ${nth} was not sent`, played);
    const fight = played.answered.replays[nth - 1];
    if (!fight?.played) return failed("the map played no fight", played);
    if (!fight.attackerDrawn || !fight.defenderDrawn) return failed("a side of the fight is not drawn", played);
    const foeOpens = fight.attackerBlowAt < (fight.defenderBlowAt ?? Infinity);
    return foeOpens ? completed(played) : failed("the army struck before the foe that ambushed it", played);
  };
}

async function readTheAmbushesInTheFeed({ browser }) {
  const opened = browser.observe().panels.includes(HUD_WORDS.feed) || (await openTheFeed(browser));
  const lines = await readUntil(
    () => browser.read(FEED_LINES),
    (shown) => shown.length >= ENDS.length,
    ANSWER_WAIT_MS,
  );
  await watchFor(FEED_AT_REST_MS);
  return { opened, lines };
}

const everyAmbushIsTold = ({ played }) =>
  played.opened && played.lines.length >= ENDS.length ? completed(played) : failed("the feed misses an ambush", played);

export const LAB_AMBUSH_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  ...ENDS.map((ends, index) => ({
    name: ends,
    play: (context) => exploreIntoTheAmbush(context, index + 1),
    watchMs: 2_000,
    verify: ambushTold(index + 1),
  })),
  { name: "feed", play: readTheAmbushesInTheFeed, watchMs: 0, verify: everyAmbushIsTold },
];

const SHARE_CARD = `JSON.stringify(document.querySelector(".day-share")?.innerText.replace(/\\s+/g, " ").trim() ?? null)`;

async function shareTheDay({ browser }) {
  browser.click(wordAt("dayShare.share"));
  const card = await readUntil(() => browser.read(SHARE_CARD), Boolean, SHEET_WAIT_MS);
  await watchFor(FEED_AT_REST_MS);
  return { card };
}

export const LAB_AMBUSHED_DAY_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "day-summary",
    play: readTheDaySummary,
    watchMs: 0,
    verify: ({ played }) => (played.card ? completed(played) : failed("the day's summary did not open", played)),
  },
  {
    name: "share-the-day",
    play: shareTheDay,
    watchMs: 0,
    verify: ({ played }) => (played.card ? completed(played) : failed("the day's share did not open", played)),
  },
];
