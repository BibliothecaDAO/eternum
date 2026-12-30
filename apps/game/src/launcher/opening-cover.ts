import { useEffect, useLayoutEffect } from "react";

import { AudioManager } from "@/audio/core/AudioManager";

import { PLACE_TITLES } from "./place-titles";
import { type PlaceName, useStandingPlace } from "./standing";
import { usePercentReached } from "./use-percent-reached";

const COVER_MARK = "bootCover";
const SHARE_VARIABLE = "--boot-share";
const OPENING = "opening";
const covers = new Set<{ cover: string }>();

const soundProgress = (): void => {
  if (!navigator.userActivation?.hasBeenActive) return;
  const { dataset, style } = document.documentElement;
  const share = dataset[COVER_MARK] === OPENING ? Number(style.getPropertyValue(SHARE_VARIABLE)) : null;
  AudioManager.getInstance().setOpeningProgress(share);
};

const writeCover = (): void => {
  const { dataset } = document.documentElement;
  const wanted = [...covers].map(({ cover }) => cover);
  const shown = wanted.find((cover) => cover !== OPENING) ?? wanted[0];
  if (shown === undefined) delete dataset[COVER_MARK];
  else dataset[COVER_MARK] = shown;
  soundProgress();
};

export const useCover = (cover: string | null): void =>
  useLayoutEffect(() => {
    if (!cover) return;
    const held = { cover };
    covers.add(held);
    writeCover();
    return () => {
      covers.delete(held);
      writeCover();
    };
  }, [cover]);

const useProgress = (name: PlaceName, cover: string | null): void => {
  const percent = usePercentReached(name);
  useLayoutEffect(() => {
    if (cover !== OPENING) return;
    const { style } = document.documentElement;
    const share = percent / 100;
    const shown = useStandingPlace.getState().opened
      ? share
      : Math.max(share, Number(style.getPropertyValue(SHARE_VARIABLE)));
    style.setProperty(SHARE_VARIABLE, String(shown));
    soundProgress();
    document.querySelector("#boot-shell [role=meter]")?.setAttribute("aria-label", PLACE_TITLES[name]);
  }, [name, percent, cover]);
  useCover(cover);
};

export const useOpeningCover = (name: PlaceName, entering = false): void => {
  const cover = useStandingPlace(({ trouble, opened }) => (opened && !entering ? null : (trouble ?? OPENING)));
  useProgress(name, cover);
  useEffect(() => {
    if (cover !== OPENING) return;
    const wake = () => {
      if (!navigator.userActivation?.hasBeenActive) return;
      void AudioManager.getInstance()
        .initialize()
        .then(soundProgress)
        .catch(() => undefined);
    };
    window.addEventListener("pointerup", wake);
    window.addEventListener("keydown", wake);
    return () => {
      window.removeEventListener("pointerup", wake);
      window.removeEventListener("keydown", wake);
    };
  }, [cover]);
};

export const useTravelCover = (name: PlaceName, show: boolean): void => useProgress(name, show ? OPENING : null);
