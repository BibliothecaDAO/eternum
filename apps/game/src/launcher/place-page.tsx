import { type ComponentType, useEffect, useLayoutEffect } from "react";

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
import { enterPlace, leavePlaces, type PlaceName, preparePlace, useStandingPlace } from "./standing";

const PLACES: Record<PlaceName, { View: ComponentType; next: PlaceName | null }> = {
  home: { View: HomeView, next: "islands" },
  islands: { View: IslandsView, next: "gate" },
  gate: { View: GateView, next: null },
  before: { View: BeforeView, next: null },
  founding: { View: FoundingView, next: "gate" },
  victory: { View: VictoryView, next: null },
  shop: { View: ShopView, next: null },
  skins: { View: SkinsView, next: null },
  hall: { View: HallView, next: null },
  season: { View: SeasonView, next: null },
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
  usePlaceMark(stands ? name : null);
  return stands ? <View /> : null;
};
