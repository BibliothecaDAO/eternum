import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { configManager } from "@bibliothecadao/eternum";
import { useDockArmies, type DockArmy } from "../hud/dock-armies";
import { DEEP_DEPTH } from "@bibliothecadao/eternum";
import { type NativeRows } from "@bibliothecadao/eternum/game-client";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { usePlaceWindow } from "@/launcher/use-place-view";
import { matchLook } from "@/three/game-ui/match-look";
import { useFragmentCommandEnabled, useFragmentsHeld } from "../value/fragments";
import { useAccountItemCount } from "../value/shop-items";
import { usePickEffectBase } from "../pick-effect-text";
import { useVictoryBurstPlaying } from "../sites/victory-burst";
import { oathPickScreen } from "./oath-pick-screen";
import { useOathPick } from "./use-oath-pick";

const useWaitingPick = (explorerId: number) => {
  const { store } = useNativeFacts(["ArmyProgress"]);
  const progress = store.get("ArmyProgress", { game_id: configManager.getActiveGameId(), explorer_id: explorerId });
  return progress && progress.oath_pick !== 0 ? progress : undefined;
};

export const useOathWaiting = (explorerId: number) => useWaitingPick(explorerId) !== undefined;

export function FrontierOathPick({ realm }: { realm: NativeRows["Structure"] | null }) {
  const allowed = useUIStore(canIssueOrders);
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const army = useDockArmies(realm).find(({ explorerId }) => explorerId === selectedId);
  const canReroll = useFragmentCommandEnabled("RerollOath");
  const fragments = useFragmentsHeld();
  const rerollsHeld = useAccountItemCount("OathReroll");
  const victoryPlaying = useVictoryBurstPlaying();
  if (!allowed || !army || victoryPlaying) return null;
  const rerollAllowed = army.ethereal !== DEEP_DEPTH && canReroll;
  return (
    <WaitingOathPick
      army={army}
      fragments={rerollAllowed ? fragments : null}
      rerollsHeld={rerollAllowed ? (rerollsHeld ?? 0) : 0}
    />
  );
}

const WaitingOathPick = ({
  army,
  fragments,
  rerollsHeld,
}: {
  army: DockArmy;
  fragments: number | null;
  rerollsHeld: number;
}) => {
  const progress = useWaitingPick(army.explorerId);
  if (!progress) return null;
  return (
    <ArmyOathPick
      key={army.explorerId}
      army={army}
      progress={progress}
      fragments={fragments}
      rerollsHeld={rerollsHeld}
    />
  );
};

const ArmyOathPick = ({
  army,
  progress,
  fragments,
  rerollsHeld,
}: {
  army: DockArmy;
  progress: NativeRows["ArmyProgress"];
  fragments: number | null;
  rerollsHeld: number;
}) => {
  const pick = useOathPick(army, progress, fragments, rerollsHeld);
  const select = useUIStore((state) => state.selectOnMap);
  const baseFor = usePickEffectBase(army.explorerId);
  const close = pick.asking ? pick.stopAsking : pick.replacing ? () => pick.setReplacing(false) : () => select(null);
  usePlaceWindow(
    (page) =>
      oathPickScreen(
        { army, progress, pick, baseFor, rerollsHeld, close },
        { ...page, look: matchLook("frontier", page.phone) },
      ),
    close,
  );
  return null;
};
