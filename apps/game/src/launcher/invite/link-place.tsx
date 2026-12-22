import { useSeasonCalendar } from "@/shell/season-calendar";
import { seasonOpening } from "@/shell/season";
import { useWallClockSeconds } from "@/shell/use-now";

import { PlacePage } from "../place-page";

export const LinkPlace = () => {
  const { data, isPending } = useSeasonCalendar();
  const now = useWallClockSeconds();
  if (isPending) return null;
  return <PlacePage name={data && seasonOpening(data.phases, now) ? "before" : "home"} />;
};
