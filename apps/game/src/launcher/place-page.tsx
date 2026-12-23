import { type ComponentType, useEffect, useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

import { useBootDocumentState } from "@/ui/modules/boot-loader";

import { BeforeView } from "./before/before-view";
import { FoundingView } from "./founding/founding-view";
import { GateView } from "./gate/gate-view";
import { HallView } from "./hall/hall-view";
import { HomeView } from "./home/home-view";
import { IslandsView } from "./islands/islands-view";
import { SeasonView } from "./season/season-view";
import { ShopView } from "./shop/shop-view";
import { SkinsView } from "./skins/skins-view";
import { VictoryView } from "./victory/victory-view";
import { useOpeningCover } from "./opening-cover";
import { PlaceWait } from "./place-wait";
import {
  dropStandingPlace,
  endTravelTo,
  enterPlace,
  leavePlaces,
  type PlaceName,
  prepareNeighbours,
  useStandingPlace,
} from "./standing";

const PLACES: Record<PlaceName, { View: ComponentType; neighbours: readonly PlaceName[] }> = {
  home: { View: HomeView, neighbours: ["islands", "shop", "skins", "season", "hall"] },
  islands: { View: IslandsView, neighbours: ["gate"] },
  gate: { View: GateView, neighbours: [] },
  before: { View: BeforeView, neighbours: [] },
  founding: { View: FoundingView, neighbours: ["gate"] },
  victory: { View: VictoryView, neighbours: [] },
  shop: { View: ShopView, neighbours: [] },
  skins: { View: SkinsView, neighbours: [] },
  hall: { View: HallView, neighbours: [] },
  season: { View: SeasonView, neighbours: [] },
};

const usePlaceMark = (name: PlaceName | null): void =>
  useLayoutEffect(() => {
    if (name === null) return;
    const { dataset } = document.documentElement;
    dataset.place = name;
    return () => {
      delete dataset.place;
    };
  }, [name]);

export const PlacePage = ({ name }: { name: PlaceName }) => {
  const shown = useStandingPlace(({ standing }) => standing?.name ?? null);
  const stands = shown === name;
  const { key } = useLocation();
  const waits = useStandingPlace(({ wanted, opened, standing }) => wanted === name && opened && standing === null);
  const troubled = useStandingPlace((state) => state.trouble !== null);
  const { neighbours } = PLACES[name];
  const View = shown && PLACES[shown].View;
  useBootDocumentState(shown !== null || waits || troubled ? "app-ready" : null);
  useOpeningCover(name);
  useLayoutEffect(() => {
    return dropStandingPlace;
  }, []);
  useEffect(() => {
    endTravelTo(name);
  }, [key, name]);
  useEffect(() => {
    void enterPlace(name);
    return leavePlaces;
  }, [name]);
  useEffect(() => {
    if (stands) prepareNeighbours(name, neighbours);
  }, [stands, name, neighbours]);
  usePlaceMark(shown);
  if (View) return <View />;
  return waits ? <PlaceWait name={name} /> : null;
};
