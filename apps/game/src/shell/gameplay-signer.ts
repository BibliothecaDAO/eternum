import { joinGameplayAccount } from "@/hooks/context/gameplay-account-sync";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { requireOpenShard } from "@/runtime/world/shards";

export const gameplaySignerFor = async (chainId: string, realmsId: string, retrying: boolean) => {
  const { account, owner } = useAccountStore.getState();
  if (!retrying && account && owner === realmsId && BigInt(await account.getChainId()) === BigInt(chainId))
    return account;
  return joinGameplayAccount(await requireOpenShard(chainId), realmsId);
};
