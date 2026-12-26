import { type ComponentType, useEffect, useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

import { useBootDocumentState } from "@/ui/modules/boot-loader";
import { leavePageOnEscape } from "@/utils/page-layers";

import { BeforeView } from "./before/before-view";
import { letGoOfTheGate, useNavigateOffTheGate } from "./gate/crossing";
import { FoundingView } from "./founding/founding-view";
import { HallView } from "./hall/hall-view";
import { HomeView } from "./home/home-view";
import { GamesView } from "./games/games-view";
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
  liftFirstScreenOffTheGate,
  type PlaceName,
  prepareNeighbours,
  useHasLanded,
  useStandingPlace,
} from "./standing";
import { useIsWindowOpen } from "./windows/open-windows";

const VIEWS: Record<PlaceName, ComponentType> = {
  home: HomeView,
  games: GamesView,
  gate: GamesView,
  before: BeforeView,
  founding: FoundingView,
  victory: VictoryView,
  shop: ShopView,
  skins: SkinsView,
  hall: HallView,
  season: SeasonView,
};

const usePlaceMark = (mark: "place" | "landed", name: PlaceName | null): void =>
  useLayoutEffect(() => {
    if (name === null) return;
    const { dataset } = document.documentElement;
    dataset[mark] = name;
    return () => {
      delete dataset[mark];
    };
  }, [mark, name]);

const useHomeOnEscape = (name: PlaceName): void => {
  const navigate = useNavigateOffTheGate();
  useEffect(() => {
    if (name !== "home") return leavePageOnEscape(() => navigate("/"));
  }, [name, navigate]);
};

export const PlacePage = ({ name }: { name: PlaceName }) => {
  const shown = useStandingPlace(({ standing }) => standing?.name ?? null);
  const stands = shown === name;
  const { key } = useLocation();
  const waits = useStandingPlace(({ wanted, opened, standing }) => wanted === name && opened && standing === null);
  const troubled = useStandingPlace((state) => state.trouble !== null);
  const isHeld = useStandingPlace((state) => state.waits && state.wanted === name);
  const View = shown && VIEWS[shown];
  useBootDocumentState(shown !== null || waits || troubled ? "app-ready" : null);
  const underWindow = useIsWindowOpen();
  useOpeningCover(name);
  useLayoutEffect(() => {
    return dropStandingPlace;
  }, []);
  useEffect(() => {
    endTravelTo(name);
  }, [key, name]);
  useEffect(() => {
    if (name !== "gate") letGoOfTheGate();
    void enterPlace(name);
    return leavePlaces;
  }, [name]);
  useEffect(() => {
    if (name === "gate" && underWindow) liftFirstScreenOffTheGate();
  }, [name, underWindow]);
  useEffect(() => {
    if (stands) prepareNeighbours(name);
  }, [stands, name]);
  useHomeOnEscape(stands && !underWindow ? name : "home");
  const hasLanded = useHasLanded();
  usePlaceMark("place", shown);
  usePlaceMark("landed", hasLanded ? shown : null);
  return (
    <>
      {View && <View />}
      {(waits || isHeld) && <PlaceWait name={name} />}
    </>
  );
};
