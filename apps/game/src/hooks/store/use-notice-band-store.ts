import { create } from "zustand";

export const useNoticeBandStore = create<{ foot: number }>(() => ({ foot: 0 }));
