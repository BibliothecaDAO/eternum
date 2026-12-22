import { useCallback } from "react";

import type { PlaceScreen } from "@/three/launcher/place";

import { usePlaceView } from "../use-place-view";
import { homeScreen } from "./home-screen";
import { useHomeFacts } from "./use-home-facts";

export const HomeView = () => {
  const facts = useHomeFacts();
  usePlaceView(useCallback((screen: PlaceScreen) => homeScreen(facts, screen), [facts]));
  return null;
};
