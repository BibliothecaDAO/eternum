import "@/shell/season-tab/season-recap.css";
import "./day-card.css";

import { formatAmount, orderAspect } from "@bibliothecadao/types";
import type { Ref } from "react";

import { usePlayerDisplayName, usePlayerProfile } from "@/hooks/use-player-profile";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import { AGE_LOCKUP, iconDefinition, orderMeaning } from "@/ui/design-system/icon-meaning";
import { HudAspectName } from "@/ui/design-system/kit/hud-elements";
import { paintingFile } from "@/ui/design-system/kit/paintings";
import { DAY, DAY_SHARE_WORDS } from "@/ui/design-system/kit/words";
import { dayTotalCells, type DayTotals } from "@/ui/features/frontier/log/day-totals";
import { dayBestMoment, type DayBest, type DayMark, rankMove } from "@/ui/features/frontier/rollover/day-share";
import { CARD_CUTS, type CardCut } from "@/utils/card-image";

import { ageOf } from "../play/ages";
import { CardTile } from "./card-tile";

/** A Frontier day as its card and its post tell it: whose, which, its totals, rank, trail and best moment. */
export interface SharedDay {
  player: string;
  game: { chainId: string; gameId: number };
  day: number;
  totals: DayTotals;
  /** Its closing rank change: undefined while Herald's ranks are read, null where there is none (useClosingRankChange). */
  rank: { from: number; to: number } | null | undefined;
  /** The day in order, for the post's line of emoji. */
  trail: readonly DayMark[];
  /** The day's best moment, which the card is built round. */
  best: DayBest;
  /** The player's realm: its name, and its Order where it has one. */
  realm: { name: string; order: number | undefined };
}

/**
 * The day's card, the node the image is made of, a poster in the season recap's pieces (owner's pick, 10 November
 * 2026): its tiles, type and portrait ring, drawn from plain images, since the card is drawn inside the HUD, whose kit
 * it may not use. Frontier's painting is under all of it, the day's best moment large over its glow, the player beside it (under
 * it, tall) with their realm, the day and the rank it closed at, then only the numbers the day moved, in the recap's
 * tiles, and the recap's foot: Frontier's lockup, free to play, and this site's address.
 */
export const DayCard = ({
  cardRef,
  cut,
  shared,
}: {
  cardRef?: Ref<HTMLDivElement>;
  cut: CardCut;
  shared: SharedDay;
}) => (
  <div ref={cardRef} className="day-card" data-cut={cut} data-hero={heroKind(shared.best)} style={CARD_CUTS[cut]}>
    <img className="day-card__painting" alt="" src={paintingFile("frontier-mist")} />
    <div className="day-card__hero">
      <Hero best={shared.best} />
    </div>
    <div className="day-card__side">
      <Player shared={shared} />
      <Haul totals={shared.totals} />
    </div>
    <div className="day-card__foot">
      <img className="day-card__lockup" src={AGE_LOCKUP.frontier} alt={ageOf("frontier").name} />
      <span>{DAY_SHARE_WORDS.playFree}</span>
      <span>{window.location.host}</span>
    </div>
  </div>
);

/** The player: their portrait with their realm's Order, their name and realm, the day, and the rank it closed at. */
const Player = ({ shared }: { shared: SharedDay }) => {
  const profile = usePlayerProfile(shared.player);
  const name = usePlayerDisplayName(shared.player) ?? "";
  const aspect = shared.realm.order !== undefined ? orderAspect(shared.realm.order) : null;
  return (
    <div className="day-card__who">
      <span className="season-card__who">
        <img className="day-card__portrait" src={playerPortraitUrl(shared.player, profile.portrait)} alt={name} />
        {shared.realm.order !== undefined && (
          <span className="season-card__order">
            {aspect ? (
              <AspectMark aspect={aspect} size={56} decorative />
            ) : (
              <Icon
                name={orderMeaning(shared.realm.order)}
                size={56}
                alt={iconDefinition(orderMeaning(shared.realm.order)).label}
              />
            )}
          </span>
        )}
      </span>
      <HudAspectName aspect={aspect} className="season-card__name">
        {name}
      </HudAspectName>
      <span className="day-card__realm">{shared.realm.name}</span>
      <b className="season-card__big day-card__day">{`${DAY} ${shared.day}`}</b>
      {shared.rank && (
        <span className="season-card__prize">
          <Icon name="victory" size={30} />
          {[`#${formatAmount(shared.rank.to)}`, rankMove(shared.rank), DAY_SHARE_WORDS.rank].filter(Boolean).join(" ")}
        </span>
      )}
    </div>
  );
};

/** The best moment: its painting filling its frame, its headline, and the guard beaten or what it paid. */
const Hero = ({ best }: { best: DayBest }) => {
  const hero = dayBestMoment(best);
  return (
    <span className="day-card__moment">
      <span className="day-card__art">
        <Icon name={hero.icon} size={256} />
      </span>
      <b className="day-card__headline">{hero.title}</b>
      {hero.detail && <span className="day-card__detail">{hero.detail}</span>}
      {hero.paid && (
        <span className="season-card__prize day-card__paid">
          <Icon name={hero.paid.icon} size={34} />
          {`${hero.paid.value} ${hero.paid.name}`}
        </span>
      )}
    </span>
  );
};

/** The numbers the day moved, in the recap's tiles: a total the day left at zero is not on the card. */
const Haul = ({ totals }: { totals: DayTotals }) => {
  const cells = dayTotalCells(totals).filter(({ total }) => (totals[total] ?? 0) > 0);
  return (
    <div className="season-card__tiles day-card__haul" data-count={cells.length}>
      {cells.map((cell) => (
        <CardTile key={cell.total} icon={cell.icon} value={cell.value} label={cell.name} />
      ))}
    </div>
  );
};

const heroKind = (best: DayBest) => (best.kind === "clear" ? best.site : best.kind);
