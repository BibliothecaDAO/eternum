import { create } from "zustand";

export const useAlertsAttention = create<{ retry: (() => void) | null }>(() => ({ retry: null }));
