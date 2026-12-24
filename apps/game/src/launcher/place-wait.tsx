import { useCallback, useEffect, useState } from "react";
import { NavigationType, useNavigate, useNavigationType } from "react-router-dom";

import type { PlaceScreen } from "@/three/launcher/place";
import { bigTitle, button, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { EDGE } from "./place-frame";
import { enterPlace, type PlaceName, useStandingPlace } from "./standing";
import { usePlaceView } from "./use-place-view";

const RING_AFTER_MS = 250;
const HOME_PATH = "/";

const PLACE_WORDS: Record<PlaceName, string> = {
  home: words.launcherVictory.home,
  islands: words.launcherHome.games,
  gate: words.doorway.entering,
  before: words.app.season,
  founding: words.homeStep.title,
  victory: words.app.results,
  shop: words.app.shop,
  skins: words.launcherHome.skins,
  hall: words.hall.title,
  season: words.app.season,
};

interface WaitView {
  name: PlaceName;
  isLong: boolean;
  back: (() => void) | null;
  failed: { retry: () => void; home: (() => void) | null } | null;
}

const failedLoad = ({ retry, home }: NonNullable<WaitView["failed"]>): UiChildren => [
  text(words.doorway.placeNotDrawn, TYPE.strong, TONE.ink, { align: "center" }),
  button(words.tryAgain, retry, { kind: "primary" }),
  home && button(words.launcherVictory.home, home),
];

const waitScreen = ({ name, isLong, back, failed }: WaitView, { width, height, phone }: PlaceScreen): UiBox => {
  const edge = EDGE[phone ? "phone" : "desktop"];
  return stack(
    [
      stack(
        [
          column(
            [
              bigTitle(PLACE_WORDS[name], { phone, tint: "lilac", waits: failed ? undefined : isLong }),
              ...(failed ? failedLoad(failed) : []),
            ],
            {
              gap: 16,
              align: "center",
              element: { tag: "div", attributes: { role: failed ? "alert" : "status" } },
            },
          ),
        ],
        { width, height, align: "center", justify: "center" },
      ),
      !failed && back && row([button(words.back, back)], { pad: [edge, edge, edge, edge] }),
    ],
    { width, height },
  );
};

const useWayBack = (name: PlaceName): (() => void) | null => {
  const navigate = useNavigate();
  const cameByPress = useNavigationType() === NavigationType.Push;
  const goBack = useCallback(() => (cameByPress ? navigate(-1) : navigate(HOME_PATH)), [cameByPress, navigate]);
  return cameByPress || name !== "home" ? goBack : null;
};

const useBackOnEscape = (back: (() => void) | null): void =>
  useEffect(() => {
    if (!back) return;
    const press = ({ key }: KeyboardEvent) => {
      if (key === "Escape") back();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [back]);

const useIsLong = (name: PlaceName): boolean => {
  const [long, setLong] = useState<PlaceName | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setLong(name), RING_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [name]);
  return long === name;
};

export const PlaceWait = ({ name }: { name: PlaceName }) => {
  const isLong = useIsLong(name);
  const hasFailed = useStandingPlace(({ trouble }) => trouble !== null);
  const back = useWayBack(name);
  const navigate = useNavigate();
  useBackOnEscape(back);
  usePlaceView(
    useCallback(
      (screen: PlaceScreen) => {
        const home = name === "home" ? null : () => navigate(HOME_PATH);
        const failed = hasFailed ? { retry: () => void enterPlace(name), home } : null;
        return waitScreen({ name, isLong, back, failed }, screen);
      },
      [name, isLong, back, hasFailed, navigate],
    ),
  );
  return null;
};
