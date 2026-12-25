import { StarknetBunkerAskPopup } from "@/shell/cosmetics/starknet-bunker-ask";
import { PartnerCheckPopup } from "@/shell/partners/partner-check";
import { useClearPlace, useIsStandingPromptOpen } from "@/shell/standing-prompts";

import { useStandingPlace } from "../standing";
import { useIsMatchInFront } from "../use-place-view";
import { NewsPrompt } from "../windows/news-card";
import { useIsWindowOpen } from "../windows/open-windows";
import { InvitePopup } from "./invite-popup";

const useIsHomeClear = (): boolean => {
  const isDrawn = useStandingPlace(({ drawn }) => drawn);
  const isMatchInFront = useIsMatchInFront();
  const isOtherWindowOpen = useIsWindowOpen();
  const isPromptOpen = useIsStandingPromptOpen();
  return isDrawn && !isMatchInFront && (isPromptOpen || !isOtherWindowOpen);
};

export const HomePrompts = () => {
  useClearPlace("home", useIsHomeClear());
  return (
    <>
      <NewsPrompt />
      <InvitePopup />
      <StarknetBunkerAskPopup />
      <PartnerCheckPopup />
    </>
  );
};
