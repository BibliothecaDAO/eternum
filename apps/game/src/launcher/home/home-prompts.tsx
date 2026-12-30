import { type ComponentType, useState } from "react";

import { useControllerWallet } from "@/hooks/context/controller-wallet";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { words } from "@/ui/design-system/kit/words";

import { StarknetBunkerAskPopup } from "@/shell/cosmetics/starknet-bunker-ask";
import { PartnerCheckPopup } from "@/shell/partners/partner-check";
import {
  HOME_PROMPTS,
  type HomePrompt,
  useClearPlace,
  useIsStandingPromptOpen,
  useStandingPrompt,
} from "@/shell/standing-prompts";

import { useStandingPlace } from "../standing";
import { useIsMatchInFront } from "../use-place-view";
import { MessageCard } from "../windows/message-card";
import { PrizeWalletWindow } from "../windows/prize-wallet-window";
import { NewsPrompt } from "../windows/news-card";
import { useIsWindowOpen } from "../windows/open-windows";
import { InvitePopup } from "./invite-popup";

const ControllerMigration = () => {
  const identity = useIdentitySession();
  const linked = identity.status === "signed-in" ? payoutAddressOf(identity.session.user) : null;
  const controller = useControllerWallet(linked);
  const [changing, setChanging] = useState(false);
  const prompt = useStandingPrompt("controller-migration", controller === true || changing);
  if (!prompt.open) return null;
  const close = () => {
    setChanging(false);
    prompt.close();
  };
  if (changing) return <PrizeWalletWindow replacing onClose={close} />;
  return (
    <MessageCard
      name="controller-migration"
      title={words.wallet.switchWallet}
      painting="season-citadel"
      medal="backpack"
      close={close}
      lines={[{ text: words.wallet.controllerMove }]}
      action={{ label: words.wallet.changePayout, press: () => setChanging(true) }}
    />
  );
};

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
