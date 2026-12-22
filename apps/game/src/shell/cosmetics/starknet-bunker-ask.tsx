import { useNavigate } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { STARKNET_BUNKER_ICON } from "@/ui/design-system/domain-icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import { nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";
import { StandingPopup } from "@/ui/features/frontier/popups/standing-popup";

import { useDirectory } from "../herald";
import { WALLET_PATH } from "../profile/settings-route";
import { useStandingPrompt } from "../standing-prompts";

type StarknetBunkerAsk = { close: () => void };

const useHasNoStarknetWallet = () => {
  const identity = useIdentitySession();
  return identity.status === "signed-in" && payoutAddressOf(identity.session.user) === null;
};

const useBunkerHeld = (): boolean | undefined =>
  useDirectory().data?.games.some(
    (game) => game.player_state?.skins?.includes(REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN) === true,
  );

export const StarknetBunkerAskPopup = ({ clear }: { clear: boolean }) => {
  const unwalleted = useHasNoStarknetWallet();
  const held = useBunkerHeld();
  const prompt = useStandingPrompt("starknet-bunker-ask", clear && unwalleted && held === false);
  return prompt.open && <StarknetBunkerAskCard ask={{ close: prompt.close }} />;
};

export const StarknetBunkerAskCard = ({ ask }: { ask: StarknetBunkerAsk }) => {
  const navigate = useNavigate();
  return (
    <StandingPopup
      prompt="starknet-bunker-ask"
      title={words.cosmetics.bunkerAsk.title}
      painting="winter-fortress"
      focus={[0.5, 0.4]}
      medal={STARKNET_BUNKER_ICON}
      close={ask.close}
      lines={[{ text: words.cosmetics.bunkerAsk.line(nativeFragmentConstants.STARKNET_WALLET_FRAGMENTS) }]}
      action={{
        label: words.cosmetics.connectWallet,
        icon: "backpack",
        press: () => {
          ask.close();
          navigate(WALLET_PATH);
        },
      }}
    />
  );
};
