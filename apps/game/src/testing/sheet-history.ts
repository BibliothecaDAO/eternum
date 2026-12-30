import { expect, vi } from "vitest";

export const sheetsInHistory = (): string[] =>
  (window.history.state as { kitSheets?: string[] } | null)?.kitSheets ?? [];

export const sheetsSteppedBack = (): Promise<void> =>
  vi.waitFor(() => expect(sheetsInHistory(), "sheets still holding a history entry").toEqual([]), { interval: 5 });
