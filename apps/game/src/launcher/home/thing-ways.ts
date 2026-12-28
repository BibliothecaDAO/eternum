import { ARMY_SKINS_PATH } from "@/shell/cosmetics/cosmetics-route";
import type { HomeIsles } from "@/three/launcher/home-isles";
import type { ThingName } from "@/three/launcher/things";

import type { HomeFacts } from "./home-screen";

interface ThingDoor {
  word: string;
  press: () => void;
}

export type ThingDoors = Readonly<Partial<Record<ThingName, ThingDoor>>>;

export const thingDoorsOf = ({ doors, play, follow }: HomeFacts) => {
  if (!doors) return null;
  const { skins, shop, season } = doors;
  const leadingTo = ({ word, href }: { word: string; href: string }): ThingDoor => ({
    word,
    press: () => follow(href),
  });
  return {
    castle: leadingTo(skins),
    army: leadingTo({ word: skins.word, href: ARMY_SKINS_PATH }),
    spire: play,
    shop: leadingTo(shop),
    season: leadingTo(season),
  } satisfies ThingDoors & Record<keyof HomeIsles, ThingDoor>;
};

export const thingWaysOf = (doors: ThingDoors | null) =>
  doors && Object.fromEntries(Object.entries(doors).map(([thing, { press }]) => [thing, press]));
