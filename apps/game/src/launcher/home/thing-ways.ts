import { iconUrl } from "@/ui/design-system/icon-meaning";
import { ARMY_SKINS_PATH } from "@/shell/cosmetics/cosmetics-route";
import type { HomeIsles } from "@/three/launcher/home-isles";
import { type PlaceDoor } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";

import { GAMES_PATH } from "../places-route";
import type { HomeFacts } from "./home-screen";

interface ThingDoor extends Pick<PlaceDoor, "word" | "iconUrl" | "news"> {
  href?: string;
  press?: () => void;
}

type ThingDoors = Record<keyof HomeIsles | "army", ThingDoor>;

export const thingDoorsOf = ({ doors, follow, player }: HomeFacts): ThingDoors | null => {
  if (!doors) return null;
  const { skins, shop, season } = doors;
  const leadingTo = ({ word, iconUrl, href, news }: PlaceDoor): ThingDoor =>
    player ? { word, iconUrl, href, news, press: () => follow(href) } : { word, iconUrl };
  return {
    castle: leadingTo(skins),
    army: leadingTo({ ...skins, href: ARMY_SKINS_PATH }),
    spire: {
      word: words.launcherHome.games,
      iconUrl: iconUrl("veil"),
      press: player ? () => follow(GAMES_PATH) : undefined,
    },
    shop: leadingTo(shop),
    season: leadingTo(season),
  };
};

export const thingWaysOf = (doors: ThingDoors | null) =>
  doors &&
  Object.fromEntries(Object.entries(doors).flatMap(([thing, { press }]) => (press ? [[thing, press] as const] : [])));
