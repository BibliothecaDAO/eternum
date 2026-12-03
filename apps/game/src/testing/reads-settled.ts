import { notifyManager, type QueryClient } from "@tanstack/react-query";
import { act } from "react";
import { expect, vi } from "vitest";

export async function readsSettled(client: QueryClient): Promise<void> {
  do {
    await act(() => vi.waitFor(() => expect(client.isFetching(), "reads in flight").toBe(0)));
    await act(() => new Promise<void>((delivered) => notifyManager.schedule(delivered)));
  } while (client.isFetching() > 0);
}
