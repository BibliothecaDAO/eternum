import { create } from "zustand";

export const ABOUT_PATH = "#about";

const useAboutOpen = create<{ open: boolean }>(() => ({ open: false }));

export const useIsAboutOpen = (): boolean => useAboutOpen(({ open }) => open);
export const toggleAbout = (): void => useAboutOpen.setState(({ open }) => ({ open: !open }));
