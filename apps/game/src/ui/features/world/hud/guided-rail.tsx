import { useCoveredBySheet } from "@/ui/layouts/match-sheet-slot";
import { useQuery } from "@/hooks/helpers/use-query";
import { HUD_COLUMN_MARK } from "@/three/utils/labels/hud-clearance";
import { SelectedWorldmapEntity } from "@/ui/features/world/components/actions/selected-worldmap-entity";
import { useSelectedTileDetails } from "@/ui/features/world/components/bottom-right-panel";
import { ChatCorner } from "@/launcher/match-chat/chat-corner";
import { MatchChat } from "@/launcher/match-chat/match-chat";
import { type ReactNode, useCallback, useState } from "react";
import { EventsCard } from "./events-card";
import { words } from "@/ui/design-system/kit/words";

type Focus = "none" | "chat" | "log";

export const GuidedRail = ({ lead, picked = true }: { lead?: ReactNode; picked?: boolean }) => {
  const [focus, setFocus] = useState<Focus>("none");
  const toggleLog = useCallback(() => setFocus((current) => (current === "log" ? "none" : "log")), []);
  const setChatOpen = useCallback((open: boolean) => setFocus(open ? "chat" : "none"), []);
  const { isMapView } = useQuery();
  return (
    <RailFrame>
      <ChatCorner open={focus === "chat"} />
      <MatchChat open={focus === "chat"} onOpenChange={setChatOpen} />
      {lead}
      <EventsCard logOpen={focus === "log"} onLogToggle={toggleLog} />
      {picked && (isMapView ? <PickedMapTile /> : <PickedBuilding />)}
    </RailFrame>
  );
};

const RailFrame = ({ children }: { children: ReactNode }) => (
  <aside
    {...HUD_COLUMN_MARK}
    aria-label={words.hud.guidedRail}
    hidden={useCoveredBySheet() === "rail"}
    data-hud-rail
    className="pointer-events-none fixed bottom-hud-above-chat right-3 top-hud-header z-hud-rail flex w-hud-column flex-col gap-2"
  >
    <div className="no-scrollbar -mx-6 flex min-h-0 flex-col gap-2 overflow-y-auto overflow-x-hidden px-6">
      {children}
    </div>
  </aside>
);

/**
 * The picked tile's details in the rail, sized to what they hold and scrolling inside it once the rail gives them
 * less. They keep at least `details-least` (as tall as their `height`, or what they hold when that is less: flexbox's
 * own least size for an item that does not scroll), so a header and a body always show.
 */
const TileDetails = ({ children }: { children: ReactNode }) => (
  <div aria-label={words.hud.tileDetails} className="flex h-hud-details-least basis-content flex-col">
    <div className="pointer-events-auto flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden scrollbar-thin">
      {children}
    </div>
  </div>
);

/** The building picked in the realm view, with its actions, in one panel. */
const PickedBuilding = () => {
  const building = useSelectedTileDetails();
  return building ? <TileDetails>{building}</TileDetails> : null;
};

/** The picked map tile as the tile panel draws it: what stands on it, then its biome. */
const PickedMapTile = () => (
  <TileDetails>
    <SelectedWorldmapEntity />
  </TileDetails>
);
