import { sendOnce } from "@/hooks/store/use-actions-in-flight";
import { usePopoverStore } from "@/hooks/store/use-popover-store";
import type { SentCommand } from "@/sync/action-outcome";

export const sendMapAttack = async ({
  attacker,
  targetId,
  send,
}: {
  attacker: { kind: "army" | "structure"; id: number };
  targetId: number;
  send: () => Promise<SentCommand>;
}): Promise<void> => {
  const sendAndClose = async () => {
    const sent = await send();
    usePopoverStore.getState().closeSurface();
    return sent;
  };
  if (attacker.kind === "army")
    await sendOnce("army", attacker.id, { order: "attack", target: targetId }, sendAndClose);
  else await sendAndClose();
};
