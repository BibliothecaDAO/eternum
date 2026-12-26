import { useCallback } from "react";

import { useOnline } from "@/hooks/use-online";
import type { PlaceScreen } from "@/three/launcher/place";

import { useOwnLook } from "../skins/use-own-look";
import { useBuiltPlace } from "../standing";
import { usePlaceView } from "../use-place-view";
import { usePressedThings } from "../use-pressed-things";
import { HomePrompts } from "./home-prompts";
import { homeScreen } from "./home-screen";
import { useHomeFacts } from "./use-home-facts";
import { thingWaysOf } from "./thing-ways";

export const HomeView = () => {
  const facts = useHomeFacts();
  const online = useOnline();
  const place = useBuiltPlace("home");
  const ways = thingWaysOf(facts);
  useOwnLook(place);
  usePressedThings(place, ways);
  usePlaceView(
    useCallback(
      (screen: PlaceScreen) => homeScreen(online ? facts : { ...facts, news: null }, screen),
      [facts, online],
    ),
  );
  return <HomePrompts />;
};
