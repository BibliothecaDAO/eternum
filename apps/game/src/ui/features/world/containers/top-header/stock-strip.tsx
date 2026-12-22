import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useResourceManager } from "@/hooks/helpers/use-resources";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { UNDEFINED_STRUCTURE_ENTITY_ID } from "@/utils/native-id";
import { Icon } from "@/ui/design-system/icon";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { HudPill } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { knownAmount } from "@/ui/utils/utils";
import { useIsWatching } from "@/utils/can-issue-orders";
import { formatShort, getResourceTiers, type ID, resourceName } from "@bibliothecadao/types";

export const StockStrip = () => {
  const realmId = useUIStore((state) => state.lastControlledStructureEntityId);
  const watching = useIsWatching();
  if (watching || realmId === UNDEFINED_STRUCTURE_ENTITY_ID) return null;
  return <Stock realmId={realmId} />;
};

const { food, labor, essence } = getResourceTiers();
const SHOWN = [...food, ...labor, ...essence];

const Stock = ({ realmId }: { realmId: ID }) => {
  const resources = useResourceManager(realmId);
  const tick = useCurrentDefaultTick();
  return (
    <HudPill
      role="group"
      label={words.realmCard.stores}
      className="pointer-events-auto w-full justify-between gap-2 px-3"
    >
      {SHOWN.map((resource) => {
        const held = knownAmount(resources.balanceWithProduction(tick, resource)?.balance);
        const amount = formatShort(held === undefined ? undefined : Math.floor(held));
        return (
          <span
            key={resource}
            role="img"
            data-stock={resource}
            aria-label={`${amount} ${resourceName(resource, false)}`}
            className="flex items-center gap-1 whitespace-nowrap text-hud-label tabular-nums"
          >
            <Icon name={resourceMeaning(resource)} size={20} />
            {amount}
          </span>
        );
      })}
    </HudPill>
  );
};
