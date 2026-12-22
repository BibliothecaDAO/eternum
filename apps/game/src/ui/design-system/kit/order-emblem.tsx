import { realmOrderAspect } from "@bibliothecadao/eternum";
import { aspectName, catalogOrder, type AspectId } from "@bibliothecadao/types";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import { iconUrl, type IconMeaning, orderMeaning } from "@/ui/design-system/icon-meaning";

export const orderEmblem = (order: number): { art: string; name: string } => {
  const meaning = orderMeaning(order);
  return { art: iconUrl(meaning), name: catalogOrder(order).fullOrderName };
};

export const OrderEmblem = ({
  order,
  size = 24,
  decorative = false,
}: {
  order: number;
  size?: number;
  decorative?: boolean;
}) => <Icon name={orderMeaning(order)} size={size} alt={decorative ? "" : catalogOrder(order).fullOrderName} />;

type RealmAllegiance = { aspect: AspectId; order: { name: string; crest: IconMeaning } | undefined };

export const realmAllegiance = (orderId: number | undefined, homeAspect?: AspectId | null): RealmAllegiance | null => {
  const aspect = realmOrderAspect(orderId, homeAspect);
  if (aspect === null) {
    if (import.meta.env.DEV) console.error("realm_without_aspect", { order: orderId ?? null });
    return null;
  }
  return {
    aspect,
    order: orderId ? { name: catalogOrder(orderId).fullOrderName, crest: orderMeaning(orderId) } : undefined,
  };
};

export const RealmAspectLine = ({
  orderId,
  homeAspect,
  size = 14,
  className,
}: {
  orderId: number | undefined;
  homeAspect?: AspectId | null;
  size?: number;
  className?: string;
}) => {
  const allegiance = realmAllegiance(orderId, homeAspect);
  if (!allegiance) return null;
  return (
    <span
      className={className}
      data-realm-aspect={allegiance.aspect}
      data-tip={allegiance.order?.name}
      data-tip-icon={allegiance.order?.crest}
    >
      <AspectMark aspect={allegiance.aspect} size={size} decorative />
      <span className="truncate">{aspectName(allegiance.aspect)}</span>
    </span>
  );
};

export const RealmAspectMark = ({ orderId, size = 24 }: { orderId: number | undefined; size?: number }) => {
  const allegiance = realmAllegiance(orderId);
  if (!allegiance) return null;
  return (
    <span
      className="inline-flex shrink-0"
      data-realm-aspect={allegiance.aspect}
      data-tip={allegiance.order?.name}
      data-tip-icon={allegiance.order?.crest}
    >
      <AspectMark aspect={allegiance.aspect} size={size} />
    </span>
  );
};
