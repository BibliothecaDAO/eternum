import { formatDate } from "@bibliothecadao/types";
import { gameRefOf, type DirectoryGame } from "@/shell/herald";
import { archivedSeason, ARCHIVED_SEASONS } from "@/shell/season-tab/archive/archive";
import { words } from "@/ui/design-system/kit/words";

export const playtest = ARCHIVED_SEASONS.find(
  (game) => archivedSeason(gameRefOf(game))?.name === words.season.playtest,
)!;

export const expectedEnd = ({ clock }: Pick<DirectoryGame, "clock">) =>
  `${words.play.ended} ${formatDate(clock.end_at)}`;
