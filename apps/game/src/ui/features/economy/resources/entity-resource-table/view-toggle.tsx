import { HudSwitch } from "@/ui/design-system/kit/hud-elements";
import React from "react";
import { RESOURCE_TABLE_WORDS } from "@/ui/design-system/kit/words";

/** Which balances the table shows: the selected realm's alone, or every realm's together. */
export const ViewToggle = React.memo(
  ({ useNewVersion, onToggle }: { useNewVersion: boolean; onToggle: (useNew: boolean) => void }) => (
    <span className="inline-flex items-center gap-2 text-hud-label">
      <span className={useNewVersion ? "text-hud-cue" : undefined}>{RESOURCE_TABLE_WORDS.singleRealmView}</span>
      <HudSwitch on={useNewVersion} label={RESOURCE_TABLE_WORDS.allRealmsView} onChange={onToggle} />
      <span className={useNewVersion ? undefined : "text-hud-cue"}>{RESOURCE_TABLE_WORDS.allRealmsView}</span>
    </span>
  ),
);
