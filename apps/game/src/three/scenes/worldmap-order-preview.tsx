import { usePopoverStore } from "@/hooks/store/use-popover-store";
import { HudButton, HudCost, HudIconButton, HudRanked } from "@/ui/design-system/kit/hud-elements";
import { words, rankedText } from "@/ui/design-system/kit/words";
import type { OrderTip } from "@/ui/features/frontier/hud/order-tip";

export const ORDER_PREVIEW_SURFACE = "order-preview";

export const OrderPreview = ({ tip, onSend }: { tip: OrderTip; onSend: () => void }) => {
  const closeSurface = usePopoverStore((state) => state.closeSurface);
  const send = () => {
    closeSurface();
    onSend();
  };
  return (
    <div className="flex w-60 max-w-full flex-col gap-2 px-2.5 pb-2.5 pt-2">
      <div className="flex items-center gap-2">
        {tip.cost && <HudCost line={tip.cost} />}
        <span className="ml-auto">
          <HudIconButton
            icon="close"
            label={words.closeNamed(rankedText(tip.line))}
            kind="quiet"
            size="sm"
            onClick={closeSurface}
          />
        </span>
      </div>
      <HudButton kind="primary" size="sm" onClick={send}>
        <HudRanked words={tip.line} />
      </HudButton>
    </div>
  );
};
