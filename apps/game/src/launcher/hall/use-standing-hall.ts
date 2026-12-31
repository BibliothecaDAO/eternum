import type { AspectId } from "@bibliothecadao/types";
import { useEffect, useMemo, useState } from "react";

import { ASPECT_HEX } from "@/tokens";
import type { GreatHall, HallShown } from "@/three/launcher/hall";
import type { HallView } from "@/three/launcher/hall-stands";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { aspectMeaning } from "@/ui/design-system/icon-meaning";

import { useBuiltPlace } from "../standing";
import { type HallRecord, TROPHY_PLACES } from "./hall-record";

const SIGNS_WAIT_MS = 1200;

const colours = (aspect: AspectId | null): Pick<HallShown, "colour" | "signUrl"> => ({
  colour: aspect === null ? null : ASPECT_HEX[aspect],
  signUrl: aspect === null ? null : courtIcon(aspectMeaning(aspect), 256),
});

const NOTHING_WON: Pick<HallShown, "seasons" | "metals" | "news"> = {
  seasons: { played: [], hasRank: false, hasGlory: false },
  metals: Object.fromEntries(TROPHY_PLACES.map((place) => [place, "stone"])) as HallShown["metals"],
  news: [],
};

const wonIn = ({ trophies, seasons: { played, rank, glory } }: HallRecord): typeof NOTHING_WON => ({
  seasons: { played, hasRank: rank !== null, hasGlory: glory !== null },
  metals: Object.fromEntries(trophies.map(({ place, metal }) => [place, metal])) as HallShown["metals"],
  news: trophies.filter(({ fresh }) => fresh.length > 0).map(({ place }) => place),
});

const useSignsOnceWalked = (view: HallView): boolean => {
  const [walkedTo, setWalkedTo] = useState<HallView>(view);
  useEffect(() => {
    const arriving = setTimeout(() => setWalkedTo(view), SIGNS_WAIT_MS);
    return () => clearTimeout(arriving);
  }, [view]);
  return view === null && walkedTo === null;
};

export const useStandingHall = (
  record: HallRecord | null,
  aspect: AspectId | null,
  view: HallView,
): GreatHall["spotsOf"] | null => {
  const hall = useBuiltPlace("hall")?.hall ?? null;
  const shown = useMemo(() => ({ ...(record ? wonIn(record) : NOTHING_WON), ...colours(aspect) }), [record, aspect]);
  useEffect(() => {
    hall?.show(shown);
  }, [hall, shown]);
  useEffect(() => {
    hall?.look(view);
  }, [hall, view]);
  useEffect(() => {
    return () => hall?.look(null);
  }, [hall]);
  const isWalked = useSignsOnceWalked(view);
  return hall && isWalked ? hall.spotsOf : null;
};
