import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import {
  IdentityRequestError,
  isSealCodeRefusal,
  isShopRelayRefusal,
  type RedeemCodeKind,
  type SealCode,
} from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";
import { seeLine } from "@/ui/features/frontier/opening/opening-store";
import { playSound } from "@/audio/sound-cues";
import { shopPackMeaning } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";

import { type DirectoryGame, useDirectory } from "../herald";
import { invalidateOwnShares } from "../share/own-shares";
import { seasonTitle } from "../season";

export const prefilledCode = (search: string): string => new URLSearchParams(search).get("code")?.trim() ?? "";

const sealCodeKey = (owner: string | null) => ["sealCode", owner] as const;

export const useSealCode = (owner: string | null) =>
  useQuery({
    queryKey: sealCodeKey(owner),
    queryFn: () => identityClient.getSealCode(),
    enabled: owner !== null,
  });

export const heldLineOf = (code: SealCode): string | null => {
  if (!code.held) return null;
  return code.season ? words.sealCode.boundLine : words.sealCode.heldLine;
};

export const useRedeemSealCode = (
  owner: string | null,
  { initialCode = "", onGranted }: { initialCode?: string; onGranted?: (kind: RedeemCodeKind) => void } = {},
) => {
  const client = useQueryClient();
  const games = useDirectory().data?.games;
  const [code, setCode] = useState(initialCode);
  const redeem = useMutation({
    mutationFn: (typed: string) => identityClient.redeemSealCode(typed),
    onSuccess: (saved, sent) => {
      client.setQueryData(sealCodeKey(owner), saved);
      if (!saved.granted && !saved.invite) return;
      setCode((typed) => (typed === sent ? "" : typed));
      if (saved.invite) void invalidateOwnShares(client);
      if (!saved.granted) return;
      playSound("shop.reward");
      if (saved.giftLine) void seeLine(saved.giftLine);
      onGranted?.(saved.granted);
    },
  });
  const { reset } = redeem;
  const typeCode = useCallback(
    (typed: string) => {
      setCode(typed);
      reset();
    },
    [reset],
  );
  return {
    redeem,
    code,
    typeCode,
    apply: () => redeem.mutate(code),
    refusalLine: refusalLineOf(redeem.error),
    notice: noticeOf(redeem.data, games),
  };
};

const noticeOf = (
  saved: SealCode | undefined,
  games: readonly DirectoryGame[] | undefined,
): { icon: IconMeaning; line: string } | undefined => {
  if (saved?.invite) return { icon: "people", line: words.sealCode.joinedInvite(saved.invite.name) };
  if (saved?.granted === "welcome-pack" || (saved?.redeemed?.kind === "welcome-pack" && saved.redeemed.queued))
    return { icon: shopPackMeaning("Welcome"), line: words.sealCode.welcomePackGranted };
  if (saved?.redeemed?.kind === "welcome-pack")
    return { icon: shopPackMeaning("Welcome"), line: words.sealCode.refused.welcome_pack_held };
  if (saved?.redeemed?.kind === "seal")
    return { icon: "final-seal", line: redeemedSealLine(saved.redeemed.season, games) };
  return undefined;
};

type RedeemedSeason = NonNullable<NonNullable<SealCode["redeemed"]>["season"]>;

const redeemedSealLine = (season: RedeemedSeason | undefined, games: readonly DirectoryGame[] | undefined): string => {
  if (!season) return words.sealCode.heldLine;
  if (!season.open) return words.sealCode.refused.code_unavailable;
  const game = games?.find((listed) => listed.chainId === season.chainId && listed.game_id === season.gameId);
  return game ? words.sealCode.usedFor(seasonTitle(game)) : words.sealCode.boundLine;
};

const refusalLineOf = (error: unknown): string | undefined => {
  if (!(error instanceof IdentityRequestError)) return undefined;
  if (isSealCodeRefusal(error.code)) return words.sealCode.refused[error.code];
  if (isShopRelayRefusal(error.code)) return words.shop.refused[error.code];
  return undefined;
};
