import { configManager, getStructureName } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { formatShort } from "@bibliothecadao/types";
import { useEffect, useRef, useState } from "react";

import { useGame } from "@/hooks/context/game-context";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useGameView } from "@/hooks/use-game-view";
import { usePlayerName, usePlayerProfile } from "@/hooks/use-player-profile";
import { getActiveGame } from "@/runtime/world";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { ageOf } from "@/shell/play/ages";
import { type CardWays, useCardWays } from "@/shell/share/card-ways";
import { type CardPlayer, dayCard, type SharedDay } from "@/shell/share/day-card";
import { useShareLink, useShareTally } from "@/shell/share/own-shares";
import { usePreparedCard } from "@/shell/share/prepared-card";
import { wordsDrawn } from "@/three/ui/drawn-words";
import { words } from "@/ui/design-system/kit/words";
import { CARD_CUTS, canCopyCard, canShareCardFile, type CardCut, cardFile, cardJpeg } from "@/utils/card-image";

import type { usePlayerDay } from "../log/player-day";
import { useClosingRankChange } from "./day-ranks";
import { dayBest, dayPostText, dayTrail } from "./day-share";
import { dayShareScreen, type DayShareView } from "./day-share-screen";

export const DayShareSheet = ({ shared, onClose }: { shared: SharedDay; onClose: () => void }) => {
  const phone = useHudLayout() === "phone";
  const cut = cutFor(phone);
  const size = CARD_CUTS[cut];
  const link = useShareLink({ kind: "frontier-day", ...shared.game, moment: shared.day });
  const player = useCardPlayer(shared.player);
  const drawn = player !== null && shared.rank !== undefined;
  const cardIn = (asked: CardCut) => dayCard(shared, player!, asked);
  const drawnFrom = JSON.stringify([shared, player]);
  const fileName = words.dayShare.fileName(shared.day);
  const picture = usePreparedCard(`${cut} ${drawnFrom}`, drawn, async () => {
    const card = cardIn(cut);
    return { file: await cardFile(card, size, fileName), told: wordsDrawn(card).join(" ") };
  });
  const publish = useCardPublication(link, drawnFrom, drawn, () => cardJpeg(cardIn("wide"), CARD_CUTS.wide));
  const line = dayPostText({ ...shared, game: ageOf("frontier").name });
  const ways = useCardWays({ image: picture.image?.file, line, link, onSend: publish });
  const view: DayShareView = {
    card: { size, url: useImageUrl(picture.image?.file), told: picture.image?.told ?? line },
    hint: canCopyCard() ? words.share.copyHint : words.share.saveHint,
    tally: useTallyLine(),
    failed: picture.failed ? words.share.failed : ways.failed,
    ...verbsOf(ways, picture, drawn),
    share: phone && canShareCardFile() ? shareVerb(ways, picture, link) : null,
    close: onClose,
  };
  useGameView("popup", "frontier", (look, page) => dayShareScreen(view, look, page));
  return null;
};

const cutFor = (phone: boolean): CardCut => (phone ? "tall" : "wide");

const useCardPlayer = (address: string): CardPlayer | null => {
  const { portrait } = usePlayerProfile(address);
  const name = usePlayerName(address);
  if (name?.state === "waiting") return null;
  return { name: name?.text ?? "", portrait: playerPortraitUrl(address, portrait) };
};

type SheetPicture = Pick<ReturnType<typeof usePreparedCard>, "image" | "failed" | "makeAgain">;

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

const useCardPublication = (
  link: ReturnType<typeof useShareLink>,
  drawnFrom: string,
  ready: boolean,
  make: () => Promise<Blob>,
) => {
  const { image, failed, makeAgain } = usePreparedCard(drawnFrom, ready, make);
  const [asked, setAsked] = useState<{ drawnFrom: string } | null>(null);
  const published = useRef<string | null>(null);
  const uploads = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (asked?.drawnFrom !== drawnFrom || !image || published.current === drawnFrom) return;
    published.current = drawnFrom;
    uploads.current = uploads.current
      .then(() => link.publish(image))
      .catch(() => {
        if (published.current === drawnFrom) published.current = null;
      });
  }, [asked, drawnFrom, image, link]);
  return () => {
    if (!link.code) return;
    if (failed) makeAgain();
    setAsked({ drawnFrom });
  };
};
