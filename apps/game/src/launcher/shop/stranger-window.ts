import type { HallVisitor } from "@/launcher/hall/use-hall-visitor";
import { button, loadingRows, read } from "@/three/ui/ui-kit";
import { column, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { purchaseItems } from "@/ui/features/frontier/value/shop-items";

import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import { rewardRows } from "./reward-rows";
import type { WantedPurchase } from "./wanted-purchase";

interface StrangerWindowProps {
  visitor: Exclude<HallVisitor, { state: "player" }>;
  wanted: WantedPurchase | null;
  questBonusPercent: number | null;
  onClose: () => void;
}

const askedFor = (wanted: WantedPurchase | null): string => {
  switch (wanted?.kind) {
    case "seal":
      return words.shop.pass;
    case "pack":
      return words.shop.packs[wanted.packId];
    case "fragments":
      return words.fragmentsPage.pack(wanted.fragments);
    case "item":
      return words.shop.items[wanted.item].name;
    case "code":
      return words.sealCode.haveCode;
    case undefined:
      return words.app.shop;
  }
};

const contentsOf = (wanted: WantedPurchase | null, questBonusPercent: number | null): UiChildren => {
  switch (wanted?.kind) {
    case "seal":
      return [
        read(words.shop.passOptional, { align: "center" }),
        ...rewardRows(purchaseItems({ kind: "seal" }, questBonusPercent)),
      ];
    case "pack":
      return rewardRows(purchaseItems(wanted, questBonusPercent));
    case "item":
      return [read(words.shop.items[wanted.item].detail, { align: "center" })];
    default:
      return [];
  }
};

export const StrangerWindow = ({ visitor, wanted, questBonusPercent, onClose }: StrangerWindowProps) => {
  const title = askedFor(wanted);
  const contents = contentsOf(wanted, questBonusPercent);
  useSmallWindow(
    smallWindow({
      title,
      close: onClose,
      body: (_width, _height, phone) =>
        visitor.state === "loading"
          ? [loadingRows(words.homeStep.loading, 1)]
          : [
              phone && wanted && read(title),
              contents.length > 0 && column(contents),
              visitor.line !== null && read(visitor.line),
            ],
      actions:
        visitor.state === "loading"
          ? undefined
          : [button(visitor.verb, visitor.signIn, { kind: "send", size: "large", iconUrl: iconUrl("person") })],
    }),
  );
  return null;
};
