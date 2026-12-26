import type { AspectId } from "@bibliothecadao/types";
import { useEffect, useMemo, useState } from "react";

import { ASPECT_HEX } from "@/tokens";
import type { GreatHall, HallShown } from "@/three/launcher/hall";
import type { HallView } from "@/three/launcher/hall-stands";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";

import { useBuiltPlace } from "../standing";
import { type HallSeasons, type HallTrophy, sampleSeasons, sampleTrophies } from "./hall-standings";

const SIGNS_WAIT_MS = 1200;

const shownOf = (
  trophies: readonly HallTrophy[],
  { played, rank, glory }: HallSeasons,
  aspect: AspectId | null,
): HallShown => ({
  seasons: { played, hasRank: rank !== null, hasGlory: glory !== null },
  metals: Object.fromEntries(trophies.map(({ place, metal }) => [place, metal])) as HallShown["metals"],
  news: trophies.filter(({ fresh }) => fresh.length > 0).map(({ place }) => place),
  colour: aspect === null ? null : ASPECT_HEX[aspect],
  signUrl: aspect === null ? null : iconUrl(aspectMeaning(aspect), 256),
});

const useSignsOnceWalked = (view: HallView): boolean => {
  const [walkedTo, setWalkedTo] = useState<HallView>(view);
  useEffect(() => {
    const arriving = setTimeout(() => setWalkedTo(view), SIGNS_WAIT_MS);
    return () => clearTimeout(arriving);
  }, [view]);
  return view === null && walkedTo === null;
};

export const useStandingTrophies = (
  isPlayer: boolean,
  aspect: AspectId | null,
  view: HallView,
): { trophies: readonly HallTrophy[]; seasons: HallSeasons; signs: GreatHall["spotsOf"] | null } => {
  const hall = useBuiltPlace("hall")?.hall ?? null;
  const [asked] = useState(() => new URLSearchParams(window.location.search).get("hall"));
  const trophies = useMemo(() => sampleTrophies(asked, isPlayer), [asked, isPlayer]);
  const seasons = useMemo(() => sampleSeasons(asked, isPlayer), [asked, isPlayer]);
  useEffect(() => hall?.show(shownOf(trophies, seasons, aspect)), [hall, trophies, seasons, aspect]);
  useEffect(() => hall?.look(view), [hall, view]);
  useEffect(() => () => hall?.look(null), [hall]);
  const isWalked = useSignsOnceWalked(view);
  return { trophies, seasons, signs: hall && isWalked ? hall.spotsOf : null };
};
