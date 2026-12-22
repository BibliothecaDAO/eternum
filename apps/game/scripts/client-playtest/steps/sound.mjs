import { failed } from "../evidence.mjs";
import { readUntil } from "../wait.mjs";

// The original takes that Frontier still uses.
const kept = {
  "ui.shovel": ["/sound/ui/shovel_1.mp3", "/sound/ui/shovel_2.mp3"],
  "ui.toggle_off": ["/sound/cb/toggle-off.mp3"],
  "building.construct.stables": ["/sound/buildings/stables.mp3"],
  "building.construct.market": ["/sound/buildings/market.mp3"],
  "building.destroy.wooden": ["/sound/buildings/destroy_wooden.mp3", "/sound/buildings/destroy_stone.mp3"],
  "resource.collect.wood": ["/sound/resources/wood.mp3"],
  "event.gong": ["/sound/events/gong.mp3"],
  "oath.deal": ["/sound/cb/oath-deal.mp3"],
  "oath.choose": ["/sound/cb/oath-choose.mp3"],
  "shop.open": ["/sound/cb/shop-open.mp3"],
  "shop.buy": ["/sound/cb/shop-buy.mp3", "/sound/cb/shop-buy-2.mp3", "/sound/cb/shop-buy-3.mp3"],
  "shop.reward": ["/sound/cb/shop-reward.mp3"],
  "quest.collect": ["/sound/cb/quest-collect.mp3"],
  "day.summary": ["/sound/cb/day-summary.mp3"],
};

// Observe the press itself, after any selection and aiming the order needed.
export const beginSounds = (browser) => browser.read("JSON.stringify((window.__eternumAudioStarts = []))");
const relevant = (id) => /^(voice\.|unit\.|map\.layer\.|building\.(tap|keep)$)/.test(id);
export async function readSounds(browser, count) {
  await readUntil(
    () => browser.read("JSON.stringify(window.__eternumAudioStarts)"),
    (starts) => !starts || starts.filter((start) => relevant(start.id)).length >= count,
    count ? 2000 : 0,
    { everyMs: 80 },
  );
  return browser.read("JSON.stringify(window.__eternumAudioStarts?.splice(0))") ?? [];
}

export function soundMismatch(starts, expected, filter) {
  const wrong = starts.find(
    ({ id, file, time }) =>
      !Number.isFinite(time) || (!file.startsWith("/sound/frontier/") && !kept[id]?.includes(file)),
  );
  if (wrong) return "Unexpected source " + JSON.stringify(wrong);
  const heard = starts.filter(({ id }) => (filter ? filter.includes(id) : relevant(id)));
  if (heard.map(({ id }) => id).join() !== expected.join())
    return "Expected " + JSON.stringify(expected) + " and heard " + JSON.stringify(heard);
  if (heard.some((s) => s.time !== heard[0].time)) return "The layers did not start together";
  return null;
}

export const withSound = (step, ...expected) => ({
  ...step,
  play: async (context) => {
    const begin = () => beginSounds(context.browser);
    if (!step.sends) begin();
    const played = await step.play({ ...context, beforeOrder: begin });
    return { ...played, sounds: await readSounds(context.browser, expected.length) };
  },
  verify: async (context) => {
    const verdict = await step.verify(context);
    if (verdict.status !== "completed") return verdict;
    const { sounds } = context.played;
    const reason = soundMismatch(sounds, expected);
    return reason ? failed(reason, { sounds }) : { ...verdict, sounds };
  },
});
