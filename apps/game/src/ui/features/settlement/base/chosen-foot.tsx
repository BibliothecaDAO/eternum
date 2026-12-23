import "./chosen-foot.css";

import { Icon as SemanticIcon, type IconMeaning } from "@/ui/design-system/icon";
import { HudButton, HudPrice, HudWindowFoot } from "@/ui/design-system/kit/hud-elements";
import type { Price } from "@/ui/design-system/kit/price-faces";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { RefusedVerb } from "@/ui/features/frontier/refused-verb";
import type { ReactNode } from "react";

export const ChosenFoot = ({
  name,
  count = 1,
  refusal,
  sending,
  onBuild,
  children,
}: {
  name: string;
  count?: number;
  refusal: Refusal | undefined;
  sending: boolean;
  onBuild: () => void;
  children: ReactNode;
}) => {
  const note = (
    <span data-build-chosen className="build-chosen">
      <b data-chosen-name className="build-chosen__name">
        {name}
      </b>
      {children}
      {refusal?.fix?.prices && <HudPrice prices={refusal.fix.prices} />}
    </span>
  );
  if (refusal) return <RefusedVerb word={wordTable.build} icon="build" refusal={refusal} note={note} />;
  return (
    <HudWindowFoot note={note}>
      <HudButton kind="primary" icon="build" busy={sending ? wordTable.building : undefined} onClick={onBuild}>
        {wordTable.buildCount(count)}
      </HudButton>
    </HudWindowFoot>
  );
};

export const RaisedPrice = ({ prices, raised }: { prices: readonly Price[]; raised: string | undefined }) => (
  <>
    <HudPrice prices={prices} />
    {raised && (
      <span role="img" aria-label={raised} data-price-raised={raised} data-tip={raised} className="text-hud-warn">
        ↑
      </span>
    )}
  </>
);

export const Gives = ({ gives }: { gives: { icon: IconMeaning; value: string } }) => (
  <span data-gives className="build-tile-gives">
    {gives.value}
    <SemanticIcon name={gives.icon} size={16} />
  </span>
);
