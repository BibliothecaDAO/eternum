import "./build-view.css";

import { formatShortDuration, rankName } from "@bibliothecadao/types";
import { Icon as SemanticIcon, type IconMeaning } from "@/ui/design-system/icon";
import {
  HudButton,
  HudCard,
  HudChip,
  HudPrice,
  HudRanked,
  HudSheet,
  HudWindowFoot,
  rankedTip,
} from "@/ui/design-system/kit/hud-elements";
import type { Wait } from "@/ui/design-system/kit/reasons";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import { words as wordTable, type RankedWords } from "@/ui/design-system/kit/words";

import { type Price } from "@/ui/design-system/kit/price-faces";
import type { ReactNode } from "react";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { RefusedVerb } from "../refused-verb";
import type { BuildGroup } from "./build-options";

export type BuildTile = {
  key: string;
  group: BuildGroup;
  opensAt: number;
  icon: IconMeaning;
  name: string;
  does: RankedWords | string;
  gives: { icon: IconMeaning; value?: ReactNode };
  standing:
    | {
        kind: "price";
        prices: readonly (Price & { short: boolean })[];
        raised?: string;
        short?: { of: Price["of"]; wait: Wait | undefined };
      }
    | { kind: "built" }
    | { kind: "level"; level: number; prices: readonly Price[] };
};

export const BuildView = ({
  tiles,
  chosen,
  plots,
  onChoose,
  prices,
  refusal,
  sending,
  onBuild,
  onClose,
}: {
  tiles: BuildTile[];
  chosen: number;
  plots?: { used: number; total: number };
  onChoose: (index: number) => void;
  prices: readonly Price[];
  refusal: Refusal | undefined;
  sending: boolean;
  onBuild: () => void;
  onClose: () => void;
}) => {
  const chosenTile = tiles[chosen];
  const desktop = useHudLayout() === "desktop";
  return (
    <HudSheet
      label={wordTable.build}
      cue={
        plots && (
          <HudChip icons={["hexagon"]} tip={wordTable.plotsUsed(plots.used, plots.total)}>
            {`${plots.used} / ${plots.total}`}
          </HudChip>
        )
      }
      onClose={onClose}
    >
      <div data-build-sheet className="build-sheet">
        <div className="build-groups">
          {groupedTiles(tiles).map(({ group, entries }) => (
            <section
              key={group}
              data-build-group={group}
              aria-label={wordTable.buildGroups[group]}
              className="build-group"
            >
              <header className="build-group__head">
                <SemanticIcon name={GROUP_ICONS[group]} size={16} />
                <span className="build-group__word">{wordTable.buildGroups[group]}</span>
              </header>
              <div data-build-grid className="build-grid">
                {entries.map(({ tile, index }) => (
                  <TileButton
                    key={tile.key}
                    tile={tile}
                    gainShown={desktop}
                    chosen={index === chosen}
                    onChoose={() => onChoose(index)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
        {chosenTile && (
          <ChosenFoot name={chosenTile.name} refusal={refusal} sending={sending} onBuild={onBuild}>
            <ChosenLine tile={chosenTile} prices={prices} />
          </ChosenFoot>
        )}
      </div>
    </HudSheet>
  );
};

type IndexedTile = { tile: BuildTile; index: number };

const GROUP_ICONS = { economy: "wheat", army: "barracks", unique: "crown" } as const satisfies Record<
  BuildGroup,
  IconMeaning
>;
const GROUP_ORDER = Object.keys(GROUP_ICONS) as BuildGroup[];

const groupedTiles = (tiles: readonly BuildTile[]): { group: BuildGroup; entries: IndexedTile[] }[] => {
  const indexed = tiles.map((tile, index) => ({ tile, index }));
  return GROUP_ORDER.map((group) => ({
    group,
    entries: indexed
      .filter(({ tile }) => tile.group === group)
      .toSorted((left, right) => left.tile.opensAt - right.tile.opensAt),
  })).filter(({ entries }) => entries.length > 0);
};

export const ChosenFoot = ({
  name,
  count = 1,
  refusal,
  sending,
  onBuild,
  children,
}: {
  name: string;
  count?: number;
  refusal: Refusal | undefined;
  sending: boolean;
  onBuild: () => void;
  children: ReactNode;
}) => {
  const note = (
    <span data-build-chosen className="build-chosen">
      <b data-chosen-name className="build-chosen__name">
        {name}
      </b>
      {children}
      {refusal?.fix?.prices && <HudPrice prices={refusal.fix.prices} />}
    </span>
  );
  if (refusal) return <RefusedVerb word={wordTable.build} icon="build" refusal={refusal} note={note} />;
  return (
    <HudWindowFoot note={note}>
      <HudButton kind="primary" icon="build" busy={sending ? wordTable.building : undefined} onClick={onBuild}>
        {wordTable.buildCount(count)}
      </HudButton>
    </HudWindowFoot>
  );
};

const ChosenLine = ({ tile, prices }: { tile: BuildTile; prices: readonly Price[] }) => {
  const raised = tile.standing.kind === "price" ? tile.standing.raised : undefined;
  return (
    <span className="build-chosen__line">
      {tile.standing.kind !== "built" && <RaisedPrice prices={prices} raised={raised} />}
      <span data-build-does className="build-does">
        {tile.gives.value !== undefined ? <Gives gives={tile.gives} /> : <HudRanked words={tile.does} />}
      </span>
    </span>
  );
};

export const RaisedPrice = ({ prices, raised }: { prices: readonly Price[]; raised: string | undefined }) => (
  <>
    <HudPrice prices={prices} />
    {raised && (
      <span role="img" aria-label={raised} data-price-raised={raised} data-tip={raised} className="text-hud-warn">
        ↑
      </span>
    )}
  </>
);

const TileButton = ({
  tile,
  gainShown,
  chosen,
  onChoose,
}: {
  tile: BuildTile;
  gainShown: boolean;
  chosen: boolean;
  onChoose: () => void;
}) => (
  <span {...rankedTip([`${tile.name}: `, ...asWords(tile.does)])} className="min-w-0">
    <HudCard
      size="sm"
      title={tile.name}
      picture={<SemanticIcon name={tile.icon} size={40} />}
      corner={tile.standing.kind === "built" ? undefined : <TileBadge standing={tile.standing} group={tile.group} />}
      detail={
        tile.standing.kind === "built" ? undefined : (
          <span className="build-tile-detail">
            {tile.standing.kind === "level" && (
              <span data-build-needs className="build-tile-needs">
                {wordTable.requiresRank(rankName(tile.standing.level))}
              </span>
            )}
            {gainShown && tile.gives.value !== undefined && tile.standing.kind === "price" && (
              <Gives gives={tile.gives} />
            )}
            <TilePrice standing={tile.standing} />
          </span>
        )
      }
      done={tile.standing.kind === "built"}
      selected={chosen}
      tone={chosen && tile.standing.kind === "price" && tile.standing.short ? "bad" : undefined}
      data-locked={isUnavailable(tile.standing) || undefined}
      onClick={tile.standing.kind === "built" ? undefined : onChoose}
    />
  </span>
);

const asWords = (words: RankedWords | string): RankedWords => (typeof words === "string" ? [words] : words);

const TileBadge = ({
  standing,
  group,
}: {
  standing: Exclude<BuildTile["standing"], { kind: "built" }>;
  group: BuildGroup;
}) => {
  if (standing.kind === "price")
    return group === "unique" ? (
      <span className="build-badge" data-standing="unique">
        {wordTable.onePerRealmMark}
      </span>
    ) : null;
  const line = rankName(standing.level);
  return (
    <span role="img" aria-label={line} data-tip={line} className="build-badge" data-standing={standing.kind}>
      <SemanticIcon name="lock" size={12} />
    </span>
  );
};

export const Gives = ({ gives }: { gives: BuildTile["gives"] }) => (
  <span data-gives className="build-tile-gives">
    {gives.value}
    <SemanticIcon name={gives.icon} size={16} />
  </span>
);

const isUnavailable = (standing: BuildTile["standing"]): boolean =>
  standing.kind === "level" || (standing.kind === "price" && standing.short !== undefined);

const TilePrice = ({ standing }: { standing: Exclude<BuildTile["standing"], { kind: "built" }> }) => {
  const short = standing.kind === "price" ? standing.short : undefined;
  return (
    <span data-build-price className="build-tile-price">
      <HudPrice prices={standing.prices} />
      {short?.wait !== undefined && (
        <span className="flex items-center gap-0.5 text-hud-muted">
          <SemanticIcon name="hourglass" size={12} />
          {short.wait === "never" ? wordTable.noProduction : formatShortDuration(short.wait)}
        </span>
      )}
    </span>
  );
};
