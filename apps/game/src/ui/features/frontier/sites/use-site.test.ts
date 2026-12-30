import { expect, it, vi } from "vitest";
import { words } from "@/ui/design-system/kit/words";
import { ActionNotAppliedError } from "@/sync/action-outcome";

const refusal = vi.hoisted(() => ({ error: undefined as unknown, told: [] as string[] }));
vi.mock("@/hooks/store/use-actions-in-flight", () => ({ sendOnce: () => Promise.reject(refusal.error) }));
vi.mock("@/ui/features/event-feed/notify", () => ({
  toast: { failed: (_error: unknown, line: string) => refusal.told.push(line) },
}));

const { sendSiteUse } = await import("./use-site");

const useWell = (error: unknown) => {
  refusal.error = error;
  refusal.told = [];
  return sendSiteUse({
    systemCalls: { interact_site: vi.fn() },
    signer: {} as never,
    explorerId: 7,
    troop: undefined,
    site: { kind: "Well", tile: { alt: false, col: 3, row: 4 } } as never,
  }).then(() => refusal.told);
};

it.each([
  ["refused", "tile is not a shrine or well"],
  [
    "reverted",
    'Transaction execution has failed:\n0: Error in the called contract:\n"tile is not a shrine or well".\n',
  ],
])("says a site another army emptied is already used, when the game %s the use", async (_how, reason) => {
  expect(await useWell(new ActionNotAppliedError(reason))).toEqual([words.siteUse.alreadyUsed]);
});

it("says a use failed for any other reason the game gives", async () => {
  expect(await useWell(new ActionNotAppliedError("insufficient stamina, you need: 20, and have: 4"))).toEqual([
    words.siteUse.failed,
  ]);
});
