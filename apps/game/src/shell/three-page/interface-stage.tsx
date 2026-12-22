import "./interface-stage.css";

import { AppNotice } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import type { useInterfaceStage } from "./use-interface-stage";

export const InterfaceStage = ({
  canvasHost,
  surface,
  ready,
  blocked,
}: Omit<ReturnType<typeof useInterfaceStage>, "stage">) => (
  <div
    className="interface-stage"
    data-interface-stage
    data-ready={ready || undefined}
    data-blocked={blocked || undefined}
  >
    <div ref={canvasHost} className="interface-stage__canvas" aria-hidden />
    <div ref={surface} className="interface-stage__surface" />
    {blocked && <AppNotice tone="bad" line={words.doorway.graphicsBlocked} />}
  </div>
);
