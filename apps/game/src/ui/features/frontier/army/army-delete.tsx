import { useEffect, useRef } from "react";

import { useGame } from "@/hooks/context/game-context";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { HudConfirm, HudIconButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";

import type { DockArmy } from "../hud/dock-armies";
import { playOnApplied } from "@/audio/sound-cues";

export const ArmyDeleteButton = ({ army, onPress }: { army: DockArmy; onPress: () => void }) => {
  const ordersAllowed = useUIStore(canIssueOrders);
  const busy = useInFlight("army", army.explorerId) !== undefined;
  if (!ordersAllowed) return null;
  return (
    <HudIconButton
      icon="trash"
      label={words.armyManagement.remove}
      kind="danger"
      size="sm"
      disabled={busy}
      onClick={onPress}
    />
  );
};

/** What Delete loses, asked before the existing command removes the army for good; the panel closes once it is sent. */
export const ArmyDeleteConfirm = ({
  army,
  onCancel,
  onDeleted,
}: {
  army: DockArmy;
  onCancel: () => void;
  onDeleted: () => void;
}) => {
  const { setup, account } = useGame();
  const busy = useInFlight("army", army.explorerId) !== undefined;
  const asked = useRef<HTMLDivElement>(null);
  useEffect(() => {
    asked.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const remove = async () => {
    const signer = account.account;
    if (!signer || busy) return;
    try {
      const sent = await sendOnce("army", army.explorerId, { order: "use" }, () =>
        setup.systemCalls.explorer_delete({ signer, explorer_id: army.explorerId }),
      ).then(playOnApplied("army.delete"));
      if (sent) onDeleted();
    } catch (error) {
      toast.failed(error, words.armyManagement.deleteFailed);
    }
  };

  return (
    <div ref={asked}>
      <HudConfirm
        question={words.armyManagement.confirmDelete}
        verb={words.armyManagement.remove}
        tone="bad"
        onConfirm={remove}
        onCancel={() => !busy && onCancel()}
      >
        {words.armyManagement.loss}
      </HudConfirm>
    </div>
  );
};
