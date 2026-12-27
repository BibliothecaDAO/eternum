import "./interface-stage.css";

import { HudNotice } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

import type { useInterfaceStage } from "./use-interface-stage";

export const InterfaceStage = ({ canvasHost, surface, ready, blocked }: ReturnType<typeof useInterfaceStage>) => (
  <div
    className="interface-stage"
    data-interface-stage
    data-ready={ready || undefined}
    data-blocked={blocked || undefined}
  >
    <div ref={canvasHost} className="interface-stage__canvas" aria-hidden />
    <div ref={surface} className="interface-stage__surface" />
    {blocked && <HudNotice tone="bad" line={words.doorway.graphicsBlocked} />}
  </div>
);
