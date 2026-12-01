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
import { SEAL_CODE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";

const sealCodeKey = (owner: string | null) => ["sealCode", owner] as const;

export const useSealCode = (owner: string | null) =>
  useQuery({
    queryKey: sealCodeKey(owner),
    queryFn: () => identityClient.getSealCode(),
    enabled: owner !== null,
  });

export const useRedeemSealCode = (
  owner: string | null,
  { initialCode = "", onGranted }: { initialCode?: string; onGranted?: (kind: RedeemCodeKind) => void } = {},
) => {
  const client = useQueryClient();
  const [code, setCode] = useState(initialCode);
  const redeem = useMutation({
    mutationFn: (typed: string) => identityClient.redeemSealCode(typed),
    onSuccess: (saved, sent) => {
      client.setQueryData(sealCodeKey(owner), saved);
      if (!saved.granted) return;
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
    notice: noticeOf(redeem.data),
  };
};

const noticeOf = (saved: SealCode | undefined): { icon: IconMeaning; line: string } | undefined => {
  if (saved?.granted === "welcome-pack" || (saved?.redeemed?.kind === "welcome-pack" && saved.redeemed.queued))
    return { icon: shopPackMeaning("Welcome"), line: SEAL_CODE_WORDS.welcomePackGranted };
  if (saved?.redeemed?.kind === "welcome-pack")
    return { icon: shopPackMeaning("Welcome"), line: SEAL_CODE_WORDS.refused.welcome_pack_held };
  if (saved?.redeemed?.kind === "seal") return { icon: "final-seal", line: SEAL_CODE_WORDS.held };
  return undefined;
};

const refusalLineOf = (error: unknown): string | undefined => {
  if (!(error instanceof IdentityRequestError)) return undefined;
  if (isSealCodeRefusal(error.code)) return SEAL_CODE_WORDS.refused[error.code];
  if (isShopRelayRefusal(error.code)) return SHOP_WORDS.refused[error.code];
  return undefined;
};
