import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useAccountAddress } from "@/hooks/store/use-account-store";
import { useFactView } from "@/hooks/use-fact-view";
import { Icon } from "@/ui/design-system/icon";
import { HudPage, HudPlaceMedal, HudTableHead, HudTableRow } from "@/ui/design-system/kit/hud-elements";
import { PlayerName } from "@/ui/design-system/kit/player-name";
import { words } from "@/ui/design-system/kit/words";
import { blitzPlaces, type BlitzPlace, type BlitzRace, shownPoints } from "@bibliothecadao/eternum";
import {
  formatAmount,
  formatExact,
  formatOrdinal,
  formatPoints,
  formatRate,
  StructureType,
  structurePlural,
} from "@bibliothecadao/types";

import { blitzRaceView, pointsToWin } from "./blitz-points";

export const BlitzStandings = ({ onClose }: { onClose: () => void }) => {
  const race = useFactView(blitzRaceView);
  const viewer = useAccountAddress();
  const now = useNowSeconds();
  const own = viewer === null ? null : BigInt(viewer);
  const toWin = pointsToWin(race);
  return (
    <HudPage
      label={words.standings}
      icon="crown"
      onClose={onClose}
      bodyClassName="gap-3 overflow-y-auto scrollbar-thin"
    >
      {toWin !== null && (
        <p data-blitz-to-win="" className="flex items-center gap-2 text-hud-body text-hud-muted">
          <Icon name="victory" size={20} />
          {words.blitzStandings.toWin(formatPoints(toWin))}
        </p>
      )}
      <RaceBoard places={blitzPlaces(race, BigInt(now))} own={own} />
      <HeldBoard hyperstructures={race.hyperstructures} own={own} />
    </HudPage>
  );
};

const RACE_COLS = "2.25rem minmax(0, 1fr) 5.5rem";

const RaceBoard = ({ places, own }: { places: readonly BlitzPlace[]; own: bigint | null }) => (
  <section role="table" aria-label={words.blitzStandings.race} data-blitz-race="">
    <HudTableHead cols={RACE_COLS}>
      <span className="text-center">{words.rank}</span>
      <span>{words.player}</span>
      <span className="text-right">{words.blitzStandings.points}</span>
    </HudTableHead>
    {places.map((place) => (
      <HudTableRow
        key={String(place.player)}
        cols={RACE_COLS}
        label={`${formatOrdinal(place.place)}, ${formatPoints(place.points)}`}
        own={place.player === own}
      >
        <span className="flex justify-center tabular-nums">
          <HudPlaceMedal place={place.place} below={formatAmount(place.place)} />
        </span>
        <span className="min-w-0 truncate">
          <PlayerName account={place.player} you={place.player === own} />
        </span>
        <span className="text-right tabular-nums">{formatExact(place.points)}</span>
      </HudTableRow>
    ))}
  </section>
);

const HELD_COLS = "1.75rem minmax(0, 1fr) 5.5rem";

type Hyperstructure = BlitzRace["hyperstructures"][number];

const HeldBoard = ({ hyperstructures, own }: { hyperstructures: readonly Hyperstructure[]; own: bigint | null }) => (
  <section role="table" aria-label={structurePlural(StructureType.Hyperstructure)} data-blitz-held="">
    <HudTableHead cols={HELD_COLS}>
      <span className="col-span-2">{structurePlural(StructureType.Hyperstructure)}</span>
      <span className="text-right">{words.blitzStandings.pays}</span>
    </HudTableHead>
    {hyperstructures
      .toSorted((a, b) => Number(b.perSecond - a.perSecond) || Number(a.entity - b.entity))
      .map((hyperstructure) => (
        <HeldRow key={String(hyperstructure.entity)} hyperstructure={hyperstructure} own={own} />
      ))}
  </section>
);

const HeldRow = ({ hyperstructure, own }: { hyperstructure: Hyperstructure; own: bigint | null }) => {
  const pays = formatRate(shownPoints(hyperstructure.perSecond));
  const held = hyperstructure.holder !== 0n;
  return (
    <HudTableRow cols={HELD_COLS} label={pays} own={held && hyperstructure.holder === own}>
      <Icon name="hyperstructure" size={22} />
      <span className="min-w-0 truncate">
        {held ? (
          <PlayerName account={hyperstructure.holder} you={hyperstructure.holder === own} />
        ) : (
          <span className="text-hud-muted">{words.blitzStandings.nobody}</span>
        )}
      </span>
      <span className="text-right tabular-nums">{pays}</span>
    </HudTableRow>
  );
};
