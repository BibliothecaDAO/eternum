import { useEffect, useLayoutEffect } from "react";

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
  const cover = useStandingPlace(({ trouble, opened }) => (opened ? null : (trouble ?? OPENING)));
  const share = useStandingPlace((state) => state.share);
  useCover(cover);
  useEffect(() => {
    document.documentElement.style.setProperty(SHARE_VARIABLE, String(share));
  }, [share]);
};
