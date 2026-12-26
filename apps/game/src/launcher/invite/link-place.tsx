import { usePlayFacts } from "@/shell/play/play-facts";
import { useSeasonCalendar } from "@/shell/season-calendar";

import { PlacePage } from "../place-page";
import { useInvitedSeason } from "./use-invited-season";

export const LinkPlace = () => {
  const { isPending: isCalendarPending } = useSeasonCalendar();
  const { opening } = usePlayFacts();
  const { isPending, invited } = useInvitedSeason();
  if (isCalendarPending) return null;
  if (opening) return <PlacePage name="before" />;
  if (isPending) return null;
  return <PlacePage name={invited ? "before" : "home"} />;
};
