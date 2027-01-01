import { createContext, useCallback, useContext, useEffect } from "react";

import type { PlaceScreen } from "@/three/launcher/place";

import { useCosmeticStanding } from "@/shell/cosmetics/cosmetic-facts";
import { ownLookOf } from "../skins/use-skins-view";
import { useBuiltPlace } from "../standing";
import { usePlaceView } from "../use-place-view";
import { type FoundingFacts, foundingScreen } from "./founding-screen";

export const FoundingContext = createContext<FoundingFacts | null>(null);

const Drawn = ({ facts }: { facts: FoundingFacts }) => {
  const place = useBuiltPlace("founding");
  const standing = useCosmeticStanding();
  useEffect(() => {
    if (place && standing) place.dressTroops(ownLookOf(standing).soldiers);
  }, [place, standing]);
  usePlaceView(useCallback((screen: PlaceScreen) => foundingScreen(facts, screen), [facts]));
  return null;
};

export const FoundingView = () => {
  const facts = useContext(FoundingContext);
  return facts && <Drawn facts={facts} />;
};
