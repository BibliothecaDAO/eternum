import { PROFILE_PATH } from "@/shell/profile/settings-route";
import type { HomeIsles } from "@/three/launcher/home-isles";

import type { HomeFacts } from "./home-screen";

type ThingWays = Readonly<Record<keyof HomeIsles, () => void>>;

export const thingWaysOf = ({ doors, play, follow }: HomeFacts): ThingWays | null =>
  doors && {
    castle: () => follow(PROFILE_PATH),
    spire: play.press,
    shop: () => follow(doors.shop.href),
    season: () => follow(doors.season.href),
  };
