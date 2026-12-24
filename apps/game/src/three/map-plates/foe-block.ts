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

export const useFoeBlockStore = create<{ block: FoeBlock | null; stand: (block: FoeBlock | null) => void }>((set) => ({
  block: null,
  stand: (block) => set({ block }),
}));
