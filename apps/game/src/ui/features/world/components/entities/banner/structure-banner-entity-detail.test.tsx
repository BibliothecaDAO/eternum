import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { getStructureName } from "@bibliothecadao/eternum";
import { RIFT_MINE_KIND, StructureType, sharedWords } from "@bibliothecadao/types";

import { InGame } from "@/testing/in-game";
import { BASE_REALM_ID, installBlitzBase } from "@/testing/frontier/blitz-base-fixture";
import { installLabGame } from "@/testing/frontier/fixture-game";
import { words } from "@/ui/design-system/kit/words";
import { StructureBannerEntityDetail } from "./structure-banner-entity-detail";

const FIND = 41;

let unmount = () => {};
afterEach(() => unmount());

const openFind = (category: StructureType, mine_kind: number) => {
  const store = installLabGame("blitz", false);
  installBlitzBase(store, {});
  const home = store.require("Structure", { game_id: 1, entity_id: BASE_REALM_ID });
  store.applyFacts([
    {
      model: "Structure",
      key: "0xf1",
      value: {
        ...home,
        entity_id: FIND,
        owner: "0x0",
        base: { ...home.base, category, level: 0, troop_max_guard_count: 0 },
        metadata: { ...home.metadata, mine_kind },
      },
    },
  ] as never);
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <InGame store={store}>
        <StructureBannerEntityDetail structureEntityId={FIND} coordsLabel="Tile" />
      </InGame>,
    ),
  );
  unmount = () => act(() => root.unmount());
  return { host, name: getStructureName(store.require("Structure", { game_id: 1, entity_id: FIND }), store).name };
};

it.each([
  [StructureType.Mine, RIFT_MINE_KIND, sharedWords.mineNames[RIFT_MINE_KIND].one, "rift"],
  [StructureType.Camp, 0, sharedWords.structureNames[StructureType.Camp].one, "camp"],
  [StructureType.Beasts, 0, sharedWords.lair, "beasts"],
])("a Blitz find of kind %s says what it is beside its name", (category, mineKind, word, icon) => {
  const { host, name } = openFind(category, mineKind);
  expect(host.textContent).toContain(words.siteTitle(name, word, undefined));
  expect(host.querySelector(`[data-icon="${icon}"]`)).not.toBeNull();
});
