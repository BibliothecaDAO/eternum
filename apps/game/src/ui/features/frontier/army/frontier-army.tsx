import { useUIStore } from "@/hooks/store/use-ui-store";
import type { HudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { type DockArmy, type InspectedOtherArmy, useDockArmies } from "../hud/dock-armies";
import { useFrameForm } from "../frame/use-frame";
import { useFrameSheet } from "../use-frame-sheet";
import { FoeBlockView } from "../sites/foe-block-view";
import { armyPanel } from "./army-screen";
import { type EnemyFight, useEnemyFight, useOtherArmyPanel } from "./use-other-army-panel";
import { useOwnArmyPanel } from "./use-own-army-panel";

export const FrontierArmy = ({ realm, onClose }: { realm: NativeRows["Structure"]; onClose: () => void }) => {
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const army = useDockArmies(realm).find(({ explorerId }) => explorerId === selectedId);
  return army?.stamina ? <OwnArmyPanel key={army.explorerId} army={army} onClose={onClose} /> : null;
};

const OwnArmyPanel = ({ army, onClose }: { army: DockArmy; onClose: () => void }) => {
  const view = useOwnArmyPanel(army, onClose);
  const isBesideTheMap = useFrameForm() === "desktop";
  useFrameSheet({ label: view.label, isBesideTheMap, close: onClose, build: (space) => armyPanel(view, space) });
  return null;
};

interface InspectedArmy {
  inspected: InspectedOtherArmy;
  receipt?: (look: HudLook) => UiNode;
  onClose: () => void;
}

export const InspectedArmyCard = (drawn: InspectedArmy) => {
  const fight = useEnemyFight(drawn.inspected, drawn.onClose);
  return fight?.duel ? <FoeBlockView {...fight.duel} /> : <OtherArmySheet {...drawn} fight={fight} />;
};

const OtherArmySheet = ({ inspected, receipt, onClose, fight }: InspectedArmy & { fight: EnemyFight | undefined }) => {
  const view = useOtherArmyPanel(inspected, fight, receipt, onClose);
  useFrameSheet({ label: view.label, close: onClose, build: (space) => armyPanel(view, space) });
  return null;
};
