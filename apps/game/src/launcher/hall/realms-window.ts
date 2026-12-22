import { MARKET } from "@/shell/community";
import { button, icon, listRow } from "@/three/ui/ui-kit";
import { iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import type { HeldRealm } from "./use-hall-you";

const ORDER_ICON = 24;

export const RealmsWindow = ({ realms, onClose }: { realms: readonly HeldRealm[]; onClose: () => void }) => {
  useSmallWindow(
    smallWindow({
      title: words.homeStep.yourRealmsCount(realms.length),
      close: onClose,
      body: () => [
        ...realms.map(({ id, name, mapUrl, order, bonus }) =>
          listRow({
            key: `realm-${id}`,
            pictureUrl: mapUrl ?? iconUrl("realm"),
            title: name,
            detail: bonus ?? order?.orderName,
            end: order ? [icon(iconUrl(orderMeaning(order.orderId)), ORDER_ICON)] : undefined,
          }),
        ),
        button(words.app.market, () => void window.open(MARKET, "_blank", "noopener"), { iconUrl: iconUrl("trade") }),
      ],
    }),
  );
  return null;
};
