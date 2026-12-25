import { useCallback, useEffect, useState } from "react";
import { NavigationType, useNavigate, useNavigationType } from "react-router-dom";

import type { PlaceScreen } from "@/three/launcher/place";
import { leavePageOnEscape } from "@/utils/page-layers";

import { HOME_PATH } from "./places-route";
import { enterPlace, type PlaceName, useStandingPlace } from "./standing";
import { usePercentReached } from "./use-percent-reached";
import { usePlaceView } from "./use-place-view";
import { waitScreen } from "./wait-screen";
import { useIsWindowOpen } from "./windows/open-windows";

const RING_AFTER_MS = 250;

const useWayBack = (name: PlaceName): (() => void) | null => {
  const navigate = useNavigate();
  const cameByPress = useNavigationType() === NavigationType.Push;
  const goBack = useCallback(() => (cameByPress ? navigate(-1) : navigate(HOME_PATH)), [cameByPress, navigate]);
  return cameByPress || name !== "home" ? goBack : null;
};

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
  const percent = usePercentReached(name);
  const hasFailed = useStandingPlace(({ trouble }) => trouble !== null);
  const back = useWayBack(name);
  const underWindow = useIsWindowOpen();
  const navigate = useNavigate();
  useEffect(() => {
    if (back) return leavePageOnEscape(back);
  }, [back]);
  usePlaceView(
    useCallback(
      (screen: PlaceScreen) => {
        const home = name === "home" ? null : () => navigate(HOME_PATH);
        const failed = hasFailed ? { retry: () => void enterPlace(name), home } : null;
        return waitScreen({ name, isLong, percent, underWindow, failed }, screen);
      },
      [name, isLong, percent, underWindow, hasFailed, navigate],
    ),
  );
  return null;
};
