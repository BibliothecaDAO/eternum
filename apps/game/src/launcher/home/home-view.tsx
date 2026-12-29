import { useCallback } from "react";

import { useOnline } from "@/hooks/use-online";
import { type PlaceScreen, placeScreen } from "@/three/launcher/place";

import { useOwnLook } from "../skins/use-own-look";
import { useBuiltPlace } from "../standing";
import { usePlaceView } from "../use-place-view";
import { usePressedThings } from "../use-pressed-things";
import { HomePrompts } from "./home-prompts";
import { homeScreen, type IslandPosition } from "./home-screen";
import { useHomeFacts } from "./use-home-facts";
import { type ThingDoors, thingDoorsOf, thingWaysOf } from "./thing-ways";

export const HomeView = () => {
  const facts = useHomeFacts();
  const online = useOnline();
  const place = useBuiltPlace("home");
  const doors: ThingDoors | null = thingDoorsOf(facts);
  useOwnLook(place);
  usePressedThings(place, thingWaysOf(doors));
  const position: IslandPosition = useCallback(
    (thing, screen) => {
      if (!place?.things) return null;
      const page = placeScreen();
      const top = place.things.topOf(thing, place.stand(page), page);
      return top ? [top[0], top[1] - (screen.headInset ?? 0)] : null;
    },
    [place],
  );
  usePlaceView(
    useCallback(
      (screen: PlaceScreen) => homeScreen(online ? facts : { ...facts, news: null }, screen, position),
      [facts, online, position],
    ),
  );
  return <HomePrompts />;
};
