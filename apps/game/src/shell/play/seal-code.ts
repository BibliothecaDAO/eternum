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
import { playSound } from "@/audio/sound-cues";
import { shopPackMeaning } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon";
import { isGameOver } from "@/runtime/world/directory";
import { SEAL_CODE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";

import { type DirectoryGame, useDirectory } from "../herald";

const sealCodeKey = (owner: string | null) => ["sealCode", owner] as const;

export const useSealCode = (owner: string | null) =>
  useQuery({
    queryKey: sealCodeKey(owner),
    queryFn: () => identityClient.getSealCode(),
    enabled: owner !== null,
  });

type CodeSeason = NonNullable<SealCode["season"]>;

const seasonGameOf = (games: readonly DirectoryGame[], season: CodeSeason) =>
  games.find((game) => game.chainId === season.chainId && game.game_id === season.gameId);

const isSeasonOver = (games: readonly DirectoryGame[] | undefined, season: CodeSeason): boolean => {
  if (!games) return false;
  const game = seasonGameOf(games, season);
  return !game || isGameOver(game);
};

export const heldLineOf = (code: SealCode, games: readonly DirectoryGame[] | undefined): string | null => {
  if (!code.held || (code.season && isSeasonOver(games, code.season))) return null;
  return code.season ? SEAL_CODE_WORDS.boundLine : SEAL_CODE_WORDS.heldLine;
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
      if (!saved.granted) return;
      void client.invalidateQueries({ queryKey: sealCodeKey(owner) });
      setCode((typed) => (typed === sent ? "" : typed));
      playSound("shop.reward");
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
  if (saved?.granted === "welcome-pack" || (saved?.redeemed?.kind === "welcome-pack" && saved.redeemed.queued))
    return { icon: shopPackMeaning("Welcome"), line: SEAL_CODE_WORDS.welcomePackGranted };
  if (saved?.redeemed?.kind === "welcome-pack")
    return { icon: shopPackMeaning("Welcome"), line: SEAL_CODE_WORDS.refused.welcome_pack_held };
  if (saved?.redeemed?.kind === "seal")
    return { icon: "final-seal", line: redeemedSealLine(saved.redeemed.season, games) };
  return undefined;
};

const redeemedSealLine = (season: CodeSeason | undefined, games: readonly DirectoryGame[] | undefined): string => {
  if (!season) return SEAL_CODE_WORDS.heldLine;
  const game = games && seasonGameOf(games, season);
  if (!game) return SEAL_CODE_WORDS.refused.code_unavailable;
  return game.season_number == null ? SEAL_CODE_WORDS.boundLine : SEAL_CODE_WORDS.usedFor(game.season_number);
};

const refusalLineOf = (error: unknown): string | undefined => {
  if (!(error instanceof IdentityRequestError)) return undefined;
  if (isSealCodeRefusal(error.code)) return SEAL_CODE_WORDS.refused[error.code];
  if (isShopRelayRefusal(error.code)) return SHOP_WORDS.refused[error.code];
  return undefined;
};
