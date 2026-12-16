import { AudioManager } from "@/audio/core/AudioManager";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { requireActiveGameClient } from "@/sync/active-game-client";
import { HudButton, HudNotice, HudPrice } from "@/ui/design-system/kit/hud-elements";
import { realmShortfall, reasonLine } from "@/ui/design-system/kit/reasons";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { realmPerHour } from "@/ui/features/frontier/hud/army-order";
import { knownAmount } from "@/ui/utils/utils";
import { campSettlingLabor, configManager, getBalance } from "@bibliothecadao/eternum";
import { ResourcesIds } from "@bibliothecadao/types";

const SETTLING_FACTS = ["Structure", "PlayerStock", "ResourceBalance", "ResourceProduction"] as const;

export const SettleCampOrder = ({ campId }: { campId: number }) => {
  const {
    account: { account },
  } = useGame();
  const { store } = useNativeFacts(SETTLING_FACTS);
  const tick = useCurrentDefaultTick();
  const labor = campSettlingLabor(store, configManager.getActiveGameId(), BigInt(account.address));
  const held = knownAmount(getBalance(campId, ResourcesIds.Labor, tick, store).balance) ?? 0;
  const short =
    held < labor
      ? realmShortfall("labor", held, labor, realmPerHour(store, campId, ResourcesIds.Labor, tick))
      : undefined;
  const sending = useInFlight("settle", campId) !== undefined;
  const settle = async () => {
    AudioManager.getInstance().play("ui.build_place");
    try {
      await sendOnce("settle", campId, true, () => requireActiveGameClient().actions.settleCamp({ campId }));
    } catch (error) {
      toast.failed(error, words.entityDetail.settleFailed);
    }
  };
  return (
    <div data-settle-camp className="flex flex-col gap-2">
      {short && <HudNotice tone="bad" line={reasonLine(short)} />}
      <HudButton kind="primary" disabled={sending || short !== undefined} aria-busy={sending} onClick={settle}>
        {words.entityDetail.settleAsRealm} <HudPrice prices={[{ of: "labor", amount: labor }]} />
      </HudButton>
    </div>
  );
};
