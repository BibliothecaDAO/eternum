import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";

import { useRealtimeChatActions, useRealtimeChatSelector } from "./use-realtime-chat";

export const useMute = (playerId: string) => {
  const actions = useRealtimeChatActions();
  const muted = useRealtimeChatSelector((state) => state.blockList?.blocked.includes(playerId) ?? false);
  const toggle = () =>
    (muted ? actions.unblockPlayer(playerId) : actions.blockPlayer(playerId)).catch((error: unknown) =>
      toast.failed(error, muted ? words.chat.unmuteFailed : words.chat.muteFailed),
    );
  return { muted, toggle };
};
