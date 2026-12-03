import { notifyManager, type QueryClient } from "@tanstack/react-query";
import { act } from "react";
import { expect, vi } from "vitest";

export const stateSettles = (check: () => void, timeout?: number): Promise<void> =>
  act(async () => void (await vi.waitFor(check, timeout)));

export async function readsSettled(client: QueryClient, held = 0): Promise<void> {
  do {
    await stateSettles(() => expect(client.isFetching(), "reads in flight").toBe(held));
    await act(() => new Promise<void>((delivered) => notifyManager.schedule(delivered)));
  } while (client.isFetching() > held);
}
