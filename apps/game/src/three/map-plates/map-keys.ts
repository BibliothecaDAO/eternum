import type { HexPosition, ID } from "@bibliothecadao/types";
import { create } from "zustand";

import type { UiBox } from "@/three/ui/ui-node";

export interface MapKey {
  armyId: ID;
  beside?: HexPosition;
  piece: UiBox;
}

interface MapKeyStore {
  key: MapKey | null;
  stand: (key: MapKey | null) => void;
}

export const useMapKeyStore = create<MapKeyStore>((set) => ({ key: null, stand: (key) => set({ key }) }));
