import { useEffect, useLayoutEffect } from "react";
import { useNavigate } from "react-router-dom";

import { ISLANDS_PATH } from "./places-route";
import { type PlaceName, useStandingPlace } from "./standing";

const COVER_MARK = "bootCover";
const SHARE_VARIABLE = "--boot-share";
const OPENING = "opening";
const covers = new Set<{ cover: string }>();

const writeCover = (): void => {
  const { dataset } = document.documentElement;
  const wanted = [...covers].map(({ cover }) => cover);
  const shown = wanted.find((cover) => cover !== OPENING) ?? wanted[0];
  if (shown === undefined) delete dataset[COVER_MARK];
  else dataset[COVER_MARK] = shown;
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

export const useOpeningCover = (name: PlaceName): void => {
  const cover = useStandingPlace(({ trouble, drawn }) => trouble ?? (drawn ? null : OPENING));
  const share = useStandingPlace((state) => state.share);
  const leftMatch = useStandingPlace((state) => state.leftMatch);
  useCover(cover);
  useWay(name === "home" && leftMatch);
  useEffect(() => {
    document.documentElement.style.setProperty(SHARE_VARIABLE, String(share));
  }, [share]);
  usePlayAtOnce(name === "home");
};

const useWay = (isGoingHome: boolean): void =>
  useLayoutEffect(() => {
    if (!isGoingHome) return;
    const { dataset } = document.documentElement;
    dataset.way = "home";
    return () => {
      delete dataset.way;
    };
  }, [isGoingHome]);

const usePlayAtOnce = (offered: boolean): void => {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    const play = document.getElementById("boot-play");
    if (!play) return;
    const go = (event: MouseEvent) => {
      event.preventDefault();
      navigate(ISLANDS_PATH);
    };
    play.hidden = !offered;
    play.addEventListener("click", go);
    return () => {
      play.removeEventListener("click", go);
    };
  }, [offered, navigate]);
};
