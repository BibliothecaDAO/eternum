import { useCallback, useState } from "react";

import { useOnline } from "@/hooks/use-online";
import type { ThingName } from "@/three/launcher/things";
import { type PlaceScreen, placeScreen, wholeScreenOf } from "@/three/launcher/place";

import { useOwnLook } from "../skins/use-own-look";
import { useBuiltPlace } from "../standing";
import { usePlaceView } from "../use-place-view";
import { usePressedThings } from "../use-pressed-things";
import { useIsWindowOpen } from "../windows/open-windows";
import { HomePrompts } from "./home-prompts";
import { homeScreen, type IslandPosition } from "./home-screen";
import { useHomeFacts } from "./use-home-facts";
import { thingDoorsOf, thingWaysOf } from "./thing-ways";

export const HomeView = () => {
  const facts = useHomeFacts();
  const online = useOnline();
  const underWindow = useIsWindowOpen();
  const place = useBuiltPlace("home");
  const doors = thingDoorsOf(facts);
  useOwnLook(place);
  const [lit, setLit] = useState<ThingName>();
  usePressedThings(place, thingWaysOf(doors), setLit);
  const sign = lit === "army" ? "castle" : lit;
  const position: IslandPosition = useCallback(
    (thing, screen) => {
      if (!place?.things) return null;
      const page = placeScreen();
      const anchor = place.things.signAt(thing, place.stand(page), wholeScreenOf(screen));
      return anchor ? [anchor[0], anchor[1] - (screen.headInset ?? 0), anchor[2]] : null;
    },
    [place],
  );
  usePlaceView(
    useCallback(
      (screen: PlaceScreen) =>
        homeScreen(online ? facts : { ...facts, news: null }, screen, position, doors, sign, underWindow),
      [facts, online, position, doors, sign, underWindow],
    ),
  );
  return <HomePrompts />;
};
