import { Icon as SemanticIcon } from "@/ui/design-system/icon";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { HudButton, HudPanel } from "@/ui/design-system/kit/hud-elements";

import { RealmAspectMark } from "@/ui/design-system/kit/order-emblem";
import { words } from "@/ui/design-system/kit/words";
import type { ReactNode } from "react";

/**
 * Visiting another realm (wireframe 13): the eye, the realm's Order and name at the foot, and Leave, the one button;
 * nothing can be ordered. The name pulses until the realm's rows arrive. A spectator has no realm to go back to, so no
 * Leave.
 */
export const VisitFoot = ({
  label,
  order,
  name,
  arriving,
  onLeave,
}: {
  /** The realm's name as text, for a screen reader. */
  label: string;
  order: number | undefined;
  name: ReactNode;
  arriving: boolean;
  onLeave?: () => void;
}) => (
  <div role="status" aria-label={`${words.visit} ${label}`} className="pointer-events-auto">
    <HudPanel collapsible={false} bodyClassName="flex items-center gap-2">
      <SemanticIcon name="explore" size={24} />
      {order !== undefined && <RealmAspectMark orderId={order} />}
      <span className={cn("min-w-0 flex-1 truncate text-hud-body", arriving && "animate-pulse")}>{name}</span>
      {onLeave && (
        <HudButton kind="primary" icon="exit" onClick={onLeave}>
          {words.leave}
        </HudButton>
      )}
    </HudPanel>
  </div>
);
