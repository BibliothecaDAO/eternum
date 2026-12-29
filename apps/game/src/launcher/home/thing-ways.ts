import { ARMY_SKINS_PATH } from "@/shell/cosmetics/cosmetics-route";
import type { HomeIsles } from "@/three/launcher/home-isles";
import { placePicture, type PlaceDoor } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";

import { GAMES_PATH } from "../places-route";
import type { HomeFacts } from "./home-screen";

interface ThingDoor extends Pick<PlaceDoor, "word" | "iconUrl" | "news"> {
  href?: string;
  press?: () => void;
}

type ThingDoors = Record<keyof HomeIsles | "army", ThingDoor>;

export const thingDoorsOf = ({ doors, follow, signIn }: HomeFacts): ThingDoors | null => {
  if (!doors) return null;
  const { skins, shop, season } = doors;
  const leadingTo = ({ word, iconUrl, href, news }: PlaceDoor): ThingDoor =>
    signIn ? { word, iconUrl } : { word, iconUrl, href, news, press: () => follow(href) };
  return {
    castle: leadingTo(skins),
    army: leadingTo({ ...skins, href: ARMY_SKINS_PATH }),
    spire: {
      word: words.launcherHome.games,
      iconUrl: placePicture("veil"),
      press: signIn ? undefined : () => follow(GAMES_PATH),
    },
    shop: leadingTo(shop),
    season: leadingTo(season),
  };
};

export const thingWaysOf = (doors: ThingDoors | null) =>
  doors &&
  Object.fromEntries(Object.entries(doors).flatMap(([thing, { press }]) => (press ? [[thing, press] as const] : [])));
