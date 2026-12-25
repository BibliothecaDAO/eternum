import type { HexPosition, ID } from "@bibliothecadao/types";
import { create } from "zustand";

import type { UiBox } from "@/three/ui/ui-node";

export type MapKeyName = "refill" | "spire";

export interface MapKey {
  armyId: ID;
  beside?: HexPosition;
  piece: UiBox;
}

interface MapKeysStore {
  keys: Partial<Record<MapKeyName, MapKey>>;
  stand: (name: MapKeyName, key: MapKey | null) => void;
}

export const useMapKeysStore = create<MapKeysStore>((set) => ({
  keys: {},
  stand: (name, key) => set(({ keys }) => ({ keys: { ...keys, [name]: key ?? undefined } })),
}));
