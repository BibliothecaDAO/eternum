import type { HallVisitor } from "@/launcher/hall/use-hall-visitor";
import { button, loadingRows, read } from "@/three/ui/ui-kit";
import { image, row } from "@/three/ui/ui-node";
import { fragmentsArt, SEAL_ART_URL, shopItemMeaning, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import type { WantedPurchase } from "./wanted-purchase";

const PICTURE = 100;

interface StrangerWindowProps {
  visitor: Exclude<HallVisitor, { state: "player" }>;
  wanted: WantedPurchase | null;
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

export const StrangerWindow = ({ visitor, wanted, onClose }: StrangerWindowProps) => {
  const { title, pictureUrl } = askedFor(wanted);
  useSmallWindow(
    smallWindow({
      title,
      close: onClose,
      body: () =>
        visitor.state === "loading"
          ? [loadingRows(words.homeStep.loading, 1)]
          : [
              pictureUrl !== undefined && row([image(pictureUrl, PICTURE)], { justify: "center" }),
              visitor.line !== null && read(visitor.line),
              button(visitor.verb, visitor.signIn, { kind: "primary", size: "large", iconUrl: iconUrl("person") }),
            ],
    }),
  );
  return null;
};
