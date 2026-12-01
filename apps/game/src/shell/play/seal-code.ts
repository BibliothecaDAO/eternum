import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  IdentityRequestError,
  isSealCodeRefusal,
  isShopRelayRefusal,
  type RedeemCodeKind,
} from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";
import { playSound } from "@/audio/sound-cues";
import { SEAL_CODE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";

const sealCodeKey = (owner: string | null) => ["sealCode", owner] as const;

export const useSealCode = (owner: string | null) =>
  useQuery({
    queryKey: sealCodeKey(owner),
    queryFn: () => identityClient.getSealCode(),
    enabled: owner !== null,
  });

export const useRedeemSealCode = (owner: string | null, onGranted?: (kind: RedeemCodeKind) => void) => {
  const client = useQueryClient();
  const redeem = useMutation({
    mutationFn: (typed: string) => identityClient.redeemSealCode(typed),
    onSuccess: (saved) => {
      client.setQueryData(sealCodeKey(owner), saved);
      if (!saved.granted) return;
      playSound("shop.reward");
      onGranted?.(saved.granted);
    },
  });
  return {
    redeem,
    refusalLine: refusalLineOf(redeem.error),
    grantedLine: redeem.data?.granted === "welcome-pack" ? SEAL_CODE_WORDS.welcomePackGranted : undefined,
  };
};

const refusalLineOf = (error: unknown): string | undefined => {
  if (!(error instanceof IdentityRequestError)) return undefined;
  if (isSealCodeRefusal(error.code)) return SEAL_CODE_WORDS.refused[error.code];
  if (isShopRelayRefusal(error.code)) return SHOP_WORDS.refused[error.code];
  return undefined;
};
