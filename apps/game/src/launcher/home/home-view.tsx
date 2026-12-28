import { useCallback } from "react";

import { useOnline } from "@/hooks/use-online";
import { type PlaceScreen, placeScreen } from "@/three/launcher/place";

import { useOwnLook } from "../skins/use-own-look";
import { useBuiltPlace } from "../standing";
import { usePlaceView } from "../use-place-view";
import { usePressedThings } from "../use-pressed-things";
import { HomePrompts } from "./home-prompts";
import { homeScreen, type ThingSign } from "./home-screen";
import { useHomeFacts } from "./use-home-facts";
import { type ThingDoors, thingDoorsOf, thingWaysOf } from "./thing-ways";

export const HomeView = () => {
  const facts = useHomeFacts();
  const online = useOnline();
  const place = useBuiltPlace("home");
  const doors: ThingDoors | null = thingDoorsOf(facts);
  useOwnLook(place);
  const pointed = usePressedThings(place, thingWaysOf(doors));
  const word = pointed && doors?.[pointed]?.word;
  const signOver = useCallback(
    ({ headInset = 0 }: PlaceScreen): ThingSign | null => {
      if (!place || !pointed || !word) return null;
      const page = placeScreen();
      const top = place.things?.topOf(pointed, place.stand(page), page);
      return top ? { word, at: [top[0], top[1] - headInset] } : null;
    },
    [place, pointed, word],
  );
  usePlaceView(
    useCallback(
      (screen: PlaceScreen) => homeScreen(online ? facts : { ...facts, news: null }, screen, signOver(screen)),
      [facts, online, signOver],
    ),
  );
  return <HomePrompts />;
};
