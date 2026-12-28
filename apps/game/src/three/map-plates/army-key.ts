import type { ID } from "@bibliothecadao/types";
import { create } from "zustand";

import type { UiBox } from "@/three/ui/ui-node";

export interface ArmyKey {
  armyId: ID;
  piece: UiBox;
}

export const useArmyKeyStore = create<{ key: ArmyKey | null }>(() => ({ key: null }));
