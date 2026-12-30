import { aspectName, aspects, type AspectId, catalogOrder } from "@bibliothecadao/types";
import { useState } from "react";

import { icon, listRow, read, tabs, typingField } from "@/three/ui/ui-kit";
import { iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { realmPicture } from "../realm-picture";
import { windowBanner, smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import type { HeldHome } from "./held-homes";

const CREST = 24;
const SEARCHED_FROM = 6;

const aspectOf = ({ order }: HeldHome) => catalogOrder(order).aspect ?? null;

const matches = (home: HeldHome, asked: string) =>
  home.name.toLowerCase().includes(asked) || String(home.realmId).startsWith(asked);

const homeRow = (home: HeldHome, chosen: number | null, pick: (realmId: number) => void) =>
  listRow({
    key: `realm-${home.realmId}`,
    lead: [realmPicture(home.map)],
    title: home.name,
    detail: home.taken ? words.homeStep.taken : (home.wonder ?? words.homeStep.realm(home.realmId)),
    chosen: home.realmId === chosen,
    press: home.taken ? undefined : () => pick(home.realmId),
    end: [icon(iconUrl(orderMeaning(home.order)), CREST)],
  });

interface HomesWindowProps {
  homes: readonly HeldHome[];
  chosen: number | null;
  onPick: (realmId: number) => void;
  onClose: () => void;
}

export const HomesWindow = ({ homes, chosen, onPick, onClose }: HomesWindowProps) => {
  const [query, setQuery] = useState("");
  const [aspect, setAspect] = useState<AspectId | 0>(0);
  const held = aspects.filter(({ id }) => homes.some((home) => aspectOf(home) === id));
  const asked = query.trim().toLowerCase();
  const found = homes.filter((home) => (aspect === 0 || aspectOf(home) === aspect) && matches(home, asked));
  useSmallWindow(
    smallWindow({
      banner: windowBanner("season-citadel", "realm"),
      title: words.homeStep.yourRealmsCount(homes.length),
      close: onClose,
      body: (_width, _height, phone) => [
        homes.length >= SEARCHED_FROM &&
          typingField({ label: words.homeStep.search(homes.length), value: query, onType: setQuery }),
        homes.length >= SEARCHED_FROM &&
          held.length > 1 &&
          tabs<AspectId | 0>({
            label: words.aspectStep.filterByAspect,
            phone,
            choices: [
              { key: 0, label: words.launcherFounding.all },
              ...held.map(({ id }) => ({ key: id, label: aspectName(id) })),
            ],
            chosen: aspect,
            choose: setAspect,
          }),
        found.length === 0 && read(words.homeStep.noMatch),
        ...found.map((home) => homeRow(home, chosen, onPick)),
      ],
    }),
  );
  return null;
};
