import { vi } from "vitest";

export const screen = (desktop: boolean) => {
  const [width, height] = desktop ? [1440, 900] : [390, 844];
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: desktop && query.includes("min-width"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
};
