import { usePlayFacts } from "@/shell/play/play-facts";
import { useSeasonCalendar } from "@/shell/season-calendar";

import { useFactionAnswer } from "../aspects/faction-answer";
import { PlacePage } from "../place-page";
import { useInvitedSeason } from "./use-invited-season";

export const LinkPlace = () => {
  const { isPending: isCalendarPending } = useSeasonCalendar();
  const { opening } = usePlayFacts();
  const { isPending, invited } = useInvitedSeason();
  const awaitsAnswer = useFactionAnswer(({ held }) => held !== null);
  if (isCalendarPending) return null;
  if (opening || awaitsAnswer) return <PlacePage name="before" />;
  if (isPending) return null;
  return <PlacePage name={invited ? "before" : "home"} />;
};
