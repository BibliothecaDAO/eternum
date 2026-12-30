import { words } from "@/ui/design-system/kit/words";
import { expect, it, vi } from "vitest";

import { ARMY_SKINS_PATH, COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";

import { GAMES_PATH } from "../places-route";
import type { HomeFacts } from "./home-screen";
import { thingDoorsOf, thingWaysOf } from "./thing-ways";

const door = (href: string) => ({ word: `word of ${href}`, iconUrl: "", href });
const doors = { skins: door(COSMETICS_PATH), shop: door("/shop"), season: door("/season") } as HomeFacts["doors"];

it("leads the castle and the soldiers to their own side of Skins, each other place to its door, the spire to Games independently of Play", () => {
  const [follow, press] = [vi.fn(), vi.fn()];
  const play = { word: "word of play", note: null, press };
  const things = thingDoorsOf({ doors, follow, play, player: { name: "Maelis" } } as unknown as HomeFacts)!;
  const ways = thingWaysOf(things)!;
  for (const thing of ["castle", "army", "shop", "season"]) ways[thing]!();
  expect(follow.mock.calls).toEqual([[COSMETICS_PATH], [ARMY_SKINS_PATH], ["/shop"], ["/season"]]);
  ways.spire!();
  expect(follow).toHaveBeenLastCalledWith(GAMES_PATH);
  expect(press).not.toHaveBeenCalled();
  expect([things.castle.word, things.army.word, things.spire.word]).toEqual([
    doors!.skins.word,
    doors!.skins.word,
    words.launcherHome.games,
  ]);
});

it("leads nowhere before Home's doors are known", () => {
  expect(thingWaysOf(thingDoorsOf({ doors: null } as HomeFacts))).toBeNull();
});

it.each([null, vi.fn()])("offers no island or soldier route without a player", (signIn) => {
  const things = thingDoorsOf({ doors, player: null, signIn } as HomeFacts);
  expect(thingWaysOf(things)).toEqual({});
});
