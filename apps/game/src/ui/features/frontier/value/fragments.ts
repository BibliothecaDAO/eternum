import { useGame } from "@/hooks/context/game-context";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import {
  configManager,
  fragmentCommandSold,
  fragmentsSold,
  visibleFragmentsBalance,
  type FragmentSpendCommand,
} from "@bibliothecadao/eternum";

const FRAGMENT_MODELS = ["Fragments", "GameRelease", "SliceRules"] as const;

export const useFragmentsSold = (): boolean => {
  const { setup } = useGame();
  useNativeRevision(FRAGMENT_MODELS);
  return fragmentsSold(setup.store, configManager.getActiveGameId());
};

export const useFragmentCommandEnabled = (command: FragmentSpendCommand): boolean => {
  const { setup } = useGame();
  useNativeRevision(FRAGMENT_MODELS);
  return fragmentCommandSold(setup.store, configManager.getActiveGameId(), command);
};

export const useFragmentsHeld = (): number | null => {
  const { setup, account } = useGame();
  const sold = useFragmentsSold();
  const gameId = configManager.getActiveGameId();
  const key = { game_id: gameId, account: BigInt(account.account.address) };
  const row = setup.store.get("Fragments", key);
  const balance = row ? Number(row.balance) : setup.store.absenceKnown("Fragments", key).known ? 0 : null;
  return visibleFragmentsBalance(balance, sold);
};
