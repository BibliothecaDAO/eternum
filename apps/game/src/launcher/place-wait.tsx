import { useCallback, useEffect, useState } from "react";
import { NavigationType, useNavigate, useNavigationType } from "react-router-dom";

import type { PlaceScreen } from "@/three/launcher/place";

import { enterPlace, type PlaceName, useStandingPlace } from "./standing";
import { usePlaceView } from "./use-place-view";
import { waitScreen } from "./wait-screen";
import { useIsWindowOpen } from "./windows/open-windows";

const RING_AFTER_MS = 250;
const HOME_PATH = "/";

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
  const underWindow = useIsWindowOpen();
  const navigate = useNavigate();
  useBackOnEscape(underWindow ? null : back);
  usePlaceView(
    useCallback(
      (screen: PlaceScreen) => {
        const home = name === "home" ? null : () => navigate(HOME_PATH);
        const failed = hasFailed ? { retry: () => void enterPlace(name), home } : null;
        return waitScreen({ name, isLong, underWindow, back, failed }, screen);
      },
      [name, isLong, underWindow, back, hasFailed, navigate],
    ),
  );
  return null;
};
