import { useCopy } from "@/hooks/use-copy";
import { useInviteClaimOpen, useJoinedShare, useOwnInvite } from "@/shell/share/own-shares";

export const useHallInvite = (isShown: boolean) => {
  const link = useOwnInvite(isShown);
  const copying = useCopy<"link" | "code">();
  const isClaimOpen = useInviteClaimOpen(isShown);
  const joined = useJoinedShare();
  return {
    link,
    isMaking: link.code === undefined && !link.failed,
    copying,
    joined: isClaimOpen === false && joined.status === "ready" ? joined.joined : null,
  };
};

export type HallInvite = ReturnType<typeof useHallInvite>;
