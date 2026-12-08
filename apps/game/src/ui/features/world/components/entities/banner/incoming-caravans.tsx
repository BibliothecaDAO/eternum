import { formatWait } from "@bibliothecadao/types";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useFactView } from "@/hooks/use-fact-view";
import { resourceArrivalsView } from "@/sync/fact-views";
import type { ResourceArrivalInfo } from "@bibliothecadao/types";
import { ENTITY_DETAIL_WORDS } from "@/ui/design-system/kit/words";

function summarizeIncomingCaravans(arrivals: readonly ResourceArrivalInfo[], structureId: number, now: number) {
  const incoming = arrivals.filter(
    (arrival) => arrival.structureEntityId === structureId && Number(arrival.arrivesAt) > now,
  );
  if (!incoming.length) return null;
  return {
    count: incoming.length,
    nextInSeconds: Math.min(...incoming.map((arrival) => Number(arrival.arrivesAt))) - now,
  };
}

export function IncomingCaravans({ structureId, isOwner }: { structureId: number; isOwner: boolean }) {
  const arrivals = useFactView(resourceArrivalsView);
  const now = useCurrentBlockTimestamp();
  const incoming = isOwner ? summarizeIncomingCaravans(arrivals, structureId, now) : null;
  if (!incoming) return null;
  return (
    <p className="px-3 py-2 text-hud-label text-hud-ink" aria-label={ENTITY_DETAIL_WORDS.incomingCaravans}>
      {ENTITY_DETAIL_WORDS.incoming(incoming.count, formatWait(incoming.nextInSeconds))}
    </p>
  );
}
