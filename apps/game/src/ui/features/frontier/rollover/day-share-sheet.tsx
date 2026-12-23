import { configManager, getStructureName } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { formatShort } from "@bibliothecadao/types";
import { useEffect, useRef, useState } from "react";

import { useGame } from "@/hooks/context/game-context";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useGameView } from "@/hooks/use-game-view";
import { usePlayerName, usePlayerNames } from "@/hooks/use-player-profile";
import { getActiveGame } from "@/runtime/world";
import { ageOf } from "@/shell/play/ages";
import { type CardWays, useCardWays } from "@/shell/share/card-ways";
import { DayCard, type SharedDay } from "@/shell/share/day-card";
import { useShareLink, useShareTally } from "@/shell/share/own-shares";
import { usePreparedCard } from "@/shell/share/prepared-card";
import { words } from "@/ui/design-system/kit/words";
import { CARD_CUTS, canCopyCard, canShareCardFile, type CardCut, cardFile, cardJpeg } from "@/utils/card-image";

import type { usePlayerDay } from "../log/player-day";
import { useClosingRankChange } from "./day-ranks";
import { dayBest, dayPostText, dayTrail } from "./day-share";
import { dayShareScreen, type DayShareView } from "./day-share-screen";

export const DayShareSheet = ({ shared, onClose }: { shared: SharedDay; onClose: () => void }) => {
  const phone = useHudLayout() === "phone";
  const cut: CardCut = phone ? "tall" : "wide";
  const size = CARD_CUTS[cut];
  const [card, setCard] = useState<HTMLDivElement | null>(null);
  const [wide, setWide] = useState<HTMLDivElement | null>(null);
  const link = useShareLink({ kind: "frontier-day", ...shared.game, moment: shared.day });
  const names = usePlayerNames();
  const drawn = usePlayerName(shared.player)?.state !== "waiting" && shared.rank !== undefined;
  const drawnFrom = [JSON.stringify(shared), names];
  const fileName = words.dayShare.fileName(shared.day);
  const picture = usePreparedCard(card, [...drawnFrom, cut], drawn, (node) => cardFile(node, size, fileName));
  const publish = useCardPublication(link, cut === "wide" ? card : wide, drawnFrom, drawn);
  const told = dayPostText({ ...shared, game: ageOf("frontier").name });
  const ways = useCardWays({ image: picture.image, line: told, link, onSend: publish });
  const view: DayShareView = {
    card: { size, url: useImageUrl(picture.image), told },
    hint: canCopyCard() ? words.share.copyHint : words.share.saveHint,
    tally: useTallyLine(),
    failed: picture.failed ? words.share.failed : ways.failed,
    ...verbsOf(ways, picture, drawn),
    share: phone && canShareCardFile() ? shareVerb(ways, picture, link) : null,
    close: onClose,
  };
  useGameView("popup", "frontier", (look, page) => dayShareScreen(view, look, page));
  return (
    <>
      <CardToImage cut={cut} shared={shared} cardRef={setCard} />
      {cut !== "wide" && <CardToImage cut="wide" shared={shared} cardRef={setWide} />}
    </>
  );
};

const CardToImage = ({
  cut,
  shared,
  cardRef,
}: {
  cut: CardCut;
  shared: SharedDay;
  cardRef: (card: HTMLDivElement | null) => void;
}) => (
  <div data-surface="shell" data-card-to-image={cut} className="pointer-events-none fixed right-full top-0" aria-hidden>
    <DayCard cardRef={cardRef} cut={cut} shared={shared} />
  </div>
);

type SheetPicture = Pick<ReturnType<typeof usePreparedCard<File>>, "image" | "failed" | "makeAgain">;

const verbsOf = (
  { take, taken, post }: CardWays,
  picture: SheetPicture,
  drawn: boolean,
): Pick<DayShareView, "take" | "post"> => ({
  take: { word: takeWord(taken), press: picture.failed ? picture.makeAgain : take, busy: isMaking(picture) },
  post: { word: words.share.post, press: post, busy: !drawn },
});

const shareVerb = (
  { share }: CardWays,
  picture: SheetPicture,
  link: ReturnType<typeof useShareLink>,
): NonNullable<DayShareView["share"]> => ({
  word: words.share.share,
  press: picture.failed ? picture.makeAgain : share,
  busy: isMaking(picture) || isLinkAwaited(link),
});

const isMaking = ({ image, failed }: SheetPicture): boolean => !image && !failed;

const isLinkAwaited = ({ code, failed }: ReturnType<typeof useShareLink>): boolean => code === undefined && !failed;

const takeWord = (taken: boolean): string => {
  if (canCopyCard()) return taken ? words.share.copied : words.share.copy;
  return taken ? words.share.saved : words.share.save;
};

const useTallyLine = (): string | null => {
  const tally = useShareTally();
  if (!tally || tally.visits === 0) return null;
  return words.dayShare.brought(formatShort(tally.visits), formatShort(tally.joined));
};

const useImageUrl = (image: File | undefined): string | null => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!image) return;
    const made = URL.createObjectURL(image);
    setUrl(made);
    return () => {
      setUrl(null);
      URL.revokeObjectURL(made);
    };
  }, [image]);
  return url;
};

/** What sharing a day reads of the player's day (usePlayerDay). */
type PlayedDay = Pick<ReturnType<typeof usePlayerDay>, "history" | "totals" | "stories">;

/**
 * Sharing an ended day of a realm, for the day-done card and for Today's page of that day: the way to open its sheet,
 * absent when the day is not the signed-in player's to share, and the sheet while open. The realm is the card's one
 * source for whose day it is and what the card names: its owner, its name and its Order. Only the player's own realm's
 * day is theirs to share (Today also shows a watched realm's), only one they played (a day with none of their own
 * stories has nothing to share), and only whole: its card never shows a total the player's history only half gives.
 */
export const useDayShare = (realm: NativeRows["Structure"] | null, endedDay: number | undefined, played: PlayedDay) => {
  const { setup } = useGame();
  const signedIn = useAccountStore((state) => state.account?.address ?? null);
  const own = realm !== null && signedIn !== null && BigInt(realm.owner) === BigInt(signedIn);
  const rank = useClosingRankChange(own ? endedDay : undefined);
  const [openFor, setOpenFor] = useState<number | null>(null);
  const chainId = getActiveGame()?.chainId;
  const shared: SharedDay | null =
    own && endedDay !== undefined && chainId && played.history === "whole" && played.stories.length > 0
      ? {
          player: signedIn,
          game: { chainId, gameId: configManager.getActiveGameId() },
          day: endedDay,
          totals: played.totals,
          rank,
          trail: dayTrail(played.stories),
          best: dayBest(played.stories, played.totals.reveals ?? 0),
          realm: realmOnCard(realm, setup.store),
        }
      : null;
  return {
    onShare: shared ? () => setOpenFor(shared.day) : undefined,
    sheet: shared && openFor === shared.day && <DayShareSheet shared={shared} onClose={() => setOpenFor(null)} />,
  };
};

/** The realm as the card names it: its name, and its Order where it was given one. */
const realmOnCard = (realm: NativeRows["Structure"], store: NativeFactStore): SharedDay["realm"] => ({
  name: getStructureName(realm, store).name,
  order: realm.metadata.order > 0 ? realm.metadata.order : undefined,
});

/**
 * The card the link unfurls as, published by the player's press of a way to post (Post on X, Share) and by nothing
 * else, and only ever the card as drawn at that press. The wide card's JPEG is made ahead from the values it is drawn
 * from (usePreparedCard); a press asks for that snapshot, and it is handed to identity once made, usually before the
 * post's page has opened. A card not yet whole, or changed since the press, is not published: the link keeps the
 * game's own preview until a press finds a whole card. One upload per snapshot, however often it is pressed; a press
 * after the card changed publishes the new one. Uploads go one after another, so the link keeps the last press's card,
 * and a failed one lets the next press try again. Closing the sheet without a press publishes nothing.
 */
const useCardPublication = (
  link: ReturnType<typeof useShareLink>,
  card: HTMLDivElement | null,
  drawnFrom: readonly unknown[],
  ready: boolean,
) => {
  const prepared = usePreparedCard(card, drawnFrom, ready, (node) => cardJpeg(node, CARD_CUTS.wide));
  const [asked, setAsked] = useState<{ snapshot: unknown } | null>(null);
  const published = useRef<unknown>(null);
  const uploads = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    const { snapshot, image } = prepared;
    if (asked?.snapshot !== snapshot || !image || published.current === snapshot) return;
    published.current = snapshot;
    uploads.current = uploads.current
      .then(() => link.publish(image))
      .catch(() => {
        if (published.current === snapshot) published.current = null;
      });
  }, [asked, prepared, link]);
  return () => {
    if (!link.code) return;
    if (prepared.failed) prepared.makeAgain();
    setAsked({ snapshot: prepared.snapshot });
  };
};
