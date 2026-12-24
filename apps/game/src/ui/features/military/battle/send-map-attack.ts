import { sendOnce } from "@/hooks/store/use-actions-in-flight";
import { usePopoverStore } from "@/hooks/store/use-popover-store";
import type { SentCommand } from "@/sync/action-outcome";

export const sendMapAttack = ({
  attacker,
  targetId,
  send,
}: {
  attacker: { kind: "army" | "structure"; id: number };
  targetId: number;
  send: () => Promise<SentCommand>;
}): Promise<SentCommand | null> => {
  const sendAndClose = async () => {
    const sent = await send();
    usePopoverStore.getState().closeSurface();
    return sent;
  };
  return attacker.kind === "army"
    ? sendOnce("army", attacker.id, { order: "attack", target: targetId }, sendAndClose)
    : sendAndClose();
};
