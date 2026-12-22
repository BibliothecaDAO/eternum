import { type ComponentType, useEffect } from "react";

import { AppNotice } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";
import { useBootDocumentState } from "@/ui/modules/boot-loader";

import { GateView } from "./gate/gate-view";
import { HomeView } from "./home/home-view";
import { IslandsView } from "./islands/islands-view";
import { enterPlace, leavePlaces, type PlaceName, preparePlace, useStandingPlace } from "./standing";

const PLACES: Record<PlaceName, { View: ComponentType; next: PlaceName | null }> = {
  home: { View: HomeView, next: "islands" },
  islands: { View: IslandsView, next: "gate" },
  gate: { View: GateView, next: null },
};

export const PlacePage = ({ name }: { name: PlaceName }) => {
  const stands = useStandingPlace(({ standing }) => standing?.name === name);
  const blocked = useStandingPlace((state) => state.blocked);
  const { View, next } = PLACES[name];
  useBootDocumentState(stands || blocked ? "app-ready" : null);
  useEffect(() => {
    void enterPlace(name);
    return leavePlaces;
  }, [name]);
  useEffect(() => {
    if (stands && next) preparePlace(next);
  }, [stands, next]);
  if (blocked) return <AppNotice tone="bad" line={words.doorway.graphicsBlocked} />;
  return stands ? <View /> : null;
};
