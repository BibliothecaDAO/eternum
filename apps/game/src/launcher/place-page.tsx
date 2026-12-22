import { type ComponentType, useEffect } from "react";

import { useBootDocumentState } from "@/ui/modules/boot-loader";

import { GateView } from "./gate/gate-view";
import { HomeView } from "./home/home-view";
import { IslandsView } from "./islands/islands-view";
import { useOpeningCover } from "./opening-cover";
import { enterPlace, leavePlaces, type PlaceName, preparePlace, useStandingPlace } from "./standing";

const PLACES: Record<PlaceName, { View: ComponentType; next: PlaceName | null }> = {
  home: { View: HomeView, next: "islands" },
  islands: { View: IslandsView, next: "gate" },
  gate: { View: GateView, next: null },
};

export const PlacePage = ({ name }: { name: PlaceName }) => {
  const stands = useStandingPlace(({ standing }) => standing?.name === name);
  const troubled = useStandingPlace((state) => state.trouble !== null);
  const { View, next } = PLACES[name];
  useBootDocumentState(stands || troubled ? "app-ready" : null);
  useOpeningCover(name);
  useEffect(() => {
    void enterPlace(name);
    return leavePlaces;
  }, [name]);
  useEffect(() => {
    if (stands && next) preparePlace(next);
  }, [stands, next]);
  return stands ? <View /> : null;
};
