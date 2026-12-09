import { RewardReveal } from "@/ui/features/frontier/shop/reward-reveal";
import { fragmentsItem, type OfferItem } from "@/ui/features/frontier/value/shop-items";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";

import { useDirectory } from "../herald";
import { useStandingPrompt } from "../standing-prompts";

const BUNKER_ICON = "starknet-realm-3";

const BUNKER_REWARDS: readonly OfferItem[] = [
  {
    icon: BUNKER_ICON,
    figure: words.cosmetics.bunkerReveal.figure,
    label: words.cosmetics.bunkerReveal.label,
    line: words.cosmetics.starknetBunker,
  },
  fragmentsItem(nativeFragmentConstants.STARKNET_WALLET_FRAGMENTS),
];

const useBunkerGranted = () =>
  useDirectory().data?.games.some((game) => game.player_state?.starknet_skin === true) === true;

export const StarknetBunkerReveal = ({ clear }: { clear: boolean }) => {
  const granted = useBunkerGranted();
  const prompt = useStandingPrompt("starknet-bunker", clear && granted);
  if (!prompt.open) return null;
  return (
    <RewardReveal
      title={words.cosmetics.bunkerReveal.title}
      art={iconUrl(BUNKER_ICON, 256)}
      rewards={BUNKER_REWARDS}
      onCollect={prompt.close}
    />
  );
};
