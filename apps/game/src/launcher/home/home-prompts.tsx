import type { ComponentType } from "react";

import { StarknetBunkerAskPopup } from "@/shell/cosmetics/starknet-bunker-ask";
import { PartnerCheckPopup } from "@/shell/partners/partner-check";
import { HOME_PROMPTS, type HomePrompt, useClearPlace, useIsStandingPromptOpen } from "@/shell/standing-prompts";

import { useStandingPlace } from "../standing";
import { useIsMatchInFront } from "../use-place-view";
import { ControllerMigration } from "../windows/controller-migration";
import { NewsPrompt } from "../windows/news-card";
import { useIsWindowOpen } from "../windows/open-windows";
import { InvitePopup } from "./invite-popup";

const POPUPS: Record<HomePrompt, ComponentType> = {
  "controller-migration": ControllerMigration,
  "whats-new": NewsPrompt,
  "invite-popup": InvitePopup,
  "starknet-bunker-ask": StarknetBunkerAskPopup,
  "partner-check": PartnerCheckPopup,
};

const useIsHomeClear = (): boolean => {
  const isDrawn = useStandingPlace(({ drawn }) => drawn);
  const isMatchInFront = useIsMatchInFront();
  const isOtherWindowOpen = useIsWindowOpen();
  const isPromptOpen = useIsStandingPromptOpen();
  return isDrawn && !isMatchInFront && (isPromptOpen || !isOtherWindowOpen);
};

export const HomePrompts = () => {
  useClearPlace("home", useIsHomeClear());
  return HOME_PROMPTS.map((prompt) => {
    const Popup = POPUPS[prompt];
    return <Popup key={prompt} />;
  });
};
