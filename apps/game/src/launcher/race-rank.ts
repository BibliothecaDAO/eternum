import { aspects } from "@bibliothecadao/types";

import { type DirectoryGame, gameRefOf, isAspectSeason, useAllAspectRosters } from "@/shell/herald";
import { seasonRealm } from "@/shell/season-pick";
import { mergeAspectRosters, racePlaceOf } from "@/shell/season-tab/glory-rows";

export const useRaceRank = (season: DirectoryGame | null): number | null => {
  const realm = season ? seasonRealm(season) : null;
  const rosters = useAllAspectRosters(season && realm && isAspectSeason(season) ? gameRefOf(season) : null);
  const served = rosters.flatMap(({ data }, index) => (data ? [{ aspect: aspects[index]!.id, roster: data }] : []));
  if (!realm || served.length < aspects.length) return null;
  return racePlaceOf(
    mergeAspectRosters(served).rows.find(({ member }) => member.entity_id === String(realm.entity_id)),
  );
};
