import type { HallVisitor } from "@/launcher/hall/use-hall-visitor";
import { button, loadingRows, read } from "@/three/ui/ui-kit";
import { column, image, row, type UiChildren } from "@/three/ui/ui-node";
import { fragmentsArt, SEAL_ART_URL, shopItemMeaning, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { purchaseItems } from "@/ui/features/frontier/value/shop-items";

import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import { insideLines } from "./stall-shelf";
import type { WantedPurchase } from "./wanted-purchase";

const PICTURE = { phone: 140, desktop: 190 } as const;

interface StrangerWindowProps {
  visitor: Exclude<HallVisitor, { state: "player" }>;
  wanted: WantedPurchase | null;
  questBonusPercent: number | null;
  onClose: () => void;
}

const askedFor = (wanted: WantedPurchase | null): { title: string; pictureUrl?: string } => {
  switch (wanted?.kind) {
    case "seal":
      return { title: words.shop.pass, pictureUrl: SEAL_ART_URL };
    case "pack":
      return { title: words.shop.packs[wanted.packId], pictureUrl: shopPackArt(wanted.packId) };
    case "fragments":
      return { title: words.fragmentsPage.pack(wanted.fragments), pictureUrl: fragmentsArt(wanted.fragments) };
    case "item":
      return { title: words.shop.items[wanted.item].name, pictureUrl: iconUrl(shopItemMeaning(wanted.item), 256) };
    case "code":
      return { title: words.sealCode.haveCode };
    case undefined:
      return { title: words.app.shop };
  }
};

const contentsOf = (wanted: WantedPurchase | null, questBonusPercent: number | null): UiChildren => {
  switch (wanted?.kind) {
    case "seal":
      return [
        read(words.shop.passOptional, { align: "center" }),
        ...insideLines(purchaseItems({ kind: "seal" }, questBonusPercent)),
      ];
    case "pack":
      return insideLines(purchaseItems(wanted, questBonusPercent));
    case "item":
      return [read(words.shop.items[wanted.item].detail, { align: "center" })];
    default:
      return [];
  }
};

export const StrangerWindow = ({ visitor, wanted, questBonusPercent, onClose }: StrangerWindowProps) => {
  const { title, pictureUrl } = askedFor(wanted);
  const contents = contentsOf(wanted, questBonusPercent);
  useSmallWindow(
    smallWindow({
      title,
      close: onClose,
      body: (_width, _height, phone) =>
        visitor.state === "loading"
          ? [loadingRows(words.homeStep.loading, 1)]
          : [
              pictureUrl !== undefined &&
                row([image(pictureUrl, PICTURE[phone ? "phone" : "desktop"])], { justify: "center" }),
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
