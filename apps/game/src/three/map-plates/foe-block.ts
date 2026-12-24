import type { UiBox } from "@/three/ui/ui-node";
import type { ID } from "@bibliothecadao/types";
import { create } from "zustand";

export interface FoeBlock {
  ownId: ID;
  foeId: ID;
  line: UiBox;
  key: UiBox;
  tag: UiBox;
  ownTag: UiBox;
}

interface FoeBlockStore {
  block: FoeBlock | null;
  foughtId: ID | null;
  stand: (block: FoeBlock | null) => void;
  fight: (foeId: ID | null) => void;
}

export const useFoeBlockStore = create<FoeBlockStore>((set) => ({
  block: null,
  foughtId: null,
  stand: (block) => set({ block }),
  fight: (foughtId) => set({ foughtId }),
}));
