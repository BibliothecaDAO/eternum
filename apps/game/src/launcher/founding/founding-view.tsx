import { createContext, useCallback, useContext } from "react";

import type { PlaceScreen } from "@/three/launcher/place";

import { usePlaceView } from "../use-place-view";
import { type FoundingFacts, foundingScreen } from "./founding-screen";

export const FoundingContext = createContext<FoundingFacts | null>(null);

const Drawn = ({ facts }: { facts: FoundingFacts }) => {
  usePlaceView(useCallback((screen: PlaceScreen) => foundingScreen(facts, screen), [facts]));
  return null;
};

export const FoundingView = () => {
  const facts = useContext(FoundingContext);
  return facts && <Drawn facts={facts} />;
};
