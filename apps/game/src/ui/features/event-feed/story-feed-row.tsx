import {
  extractRoleLabel,
  findSegmentValue,
  normalizePresentationTroops,
  parsePresentationDescription,
} from "@/ui/features/story-events/story-event-utils";
import { linkFrom, openOnMap } from "@/play/navigation/open-place";
import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { Position, configManager, structureMapPosition, entityMapPosition } from "@bibliothecadao/eternum";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useCallback, useMemo } from "react";
import { formatClockTime } from "@bibliothecadao/types";
import { HudEventRow, HudRanked } from "@/ui/design-system/kit/hud-elements";
import { storyMeaning } from "@/ui/design-system/domain-icon-meaning";
import { storyPayloadId } from "@/utils/native-id";
import { words } from "@/ui/design-system/kit/words";

type StoryPlace = { x: number; y: number };

const placeOf = ({ x, y }: { x: unknown; y: unknown }): StoryPlace => ({ x: Number(x), y: Number(y) });

function storyPlace(event: ProcessedStoryEvent, store: NativeFactStore): StoryPlace | null {
  const coord = event.storyPayload.end_coord ?? event.storyPayload.coord;
  if (coord && typeof coord === "object" && "x" in coord && "y" in coord) return placeOf(coord);
  // Battle stories contain participant IDs but no historical hex. Resolve surviving entities from native facts.
  for (const id of [event.storyPayload.defender_id, event.entity_id, event.storyPayload.attacker_id]) {
    if (id == null) continue;
    const key = { game_id: configManager.getActiveGameId(), entity_id: storyPayloadId(id) };
    const structure = store.get("Structure", key);
    const site = structure && structureMapPosition(store, structure);
    if (site) return placeOf(site);
    const army = store.get("ExplorerTroops", { game_id: key.game_id, explorer_id: key.entity_id });
    if (army) return placeOf(entityMapPosition(store, army.game_id, army.explorer_id));
  }
  return null;
}

const STORY_PLACE_MODELS = ["Structure", "ExplorerTroops", "TileOccupancy"] as const;

export type StoryOpener = (() => void) | null;

export const useStoryOpeners = (events: readonly ProcessedStoryEvent[]): readonly StoryOpener[] => {
  const select = useCallback((store: NativeFactStore) => events.map((event) => storyPlace(event, store)), [events]);
  const places = useNativeSelection(STORY_PLACE_MODELS, select);
  return places.map(
    (place, index) =>
      place && linkFrom(events[index]!.timestampMs / 1000, () => openOnMap(Position.fromContract(place), "tile")),
  );
};

export function useStoryOpener(event: ProcessedStoryEvent): StoryOpener {
  return useStoryOpeners(useMemo(() => [event], [event]))[0]!;
}

/** A world story in the Log: what happened and its line (a fight's sides, forces and rolls), and its time. */
export const StoryFeedRow = ({ event }: { event: ProcessedStoryEvent }) => {
  const open = useStoryOpener(event);
  // The row's second line and its tip are the same words, ranks and all: the tip says them whole where the line is cut.
  const description = event.presentation.ranked?.description ?? event.presentation.description;
  return (
    <HudEventRow
      time={formatClockTime(event.timestampMs / 1000)}
      icon={storyMeaning(event.story)}
      tip={open ? description : words.events.locationGone}
      onOpen={open ?? undefined}
    >
      {event.story === "BattleEvent" ? (
        <BattleDetails description={event.presentation.description} />
      ) : (
        <span className="flex flex-col">
          <span className="truncate">
            <HudRanked words={event.presentation.ranked?.title ?? event.presentation.title} />
          </span>
          <span className="line-clamp-2 text-hud-label text-hud-muted">
            <HudRanked words={description ?? ""} />
          </span>
        </span>
      )}
    </HudEventRow>
  );
};

function BattleDetails({ description }: { description?: string }) {
  const segments = parsePresentationDescription(description);
  const attacker = extractRoleLabel(description, "Attacker");
  const defender = extractRoleLabel(description, "Defender");
  const forces = (role: string) =>
    normalizePresentationTroops(findSegmentValue(segments, (label) => label === `${role} forces`));
  const outcome = findSegmentValue(segments, (label) => label === "Outcome");
  return (
    <span className="flex flex-col">
      <span className="truncate">
        {attacker} <span className="text-hud-muted">{words.events.vs}</span> {defender}
      </span>
      <span className="text-hud-label text-hud-muted">
        {forces("Attacker")} {words.events.vs} {forces("Defender")}
      </span>
      {outcome && <span className="text-hud-label text-hud-good">{outcome}</span>}
    </span>
  );
}
