import { vi } from "vitest";

import { LAB_GUARDIAN } from "@/shell/lab/app-lab-fixtures";
import { useIdentitySessionStore } from "@/hooks/context/identity-session";

export const TEST_CHAIN = "0x1";

const PLAYER = "0x2";

export const signInWithReads = (games: () => readonly object[] = () => []): string => {
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: PLAYER },
      user: { id: PLAYER, realmsId: PLAYER, address: null, name: "Ysolde", email: "player@mail.test" },
    },
  });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    if (pathname === "/api/directory")
      return Response.json({
        shard: { url: "https://herald.test", chainId: TEST_CHAIN, manifest: null, games: games() },
      });
    if (pathname === "/api/guardian") return Response.json(LAB_GUARDIAN);
    return Response.json({ games: [], next: null, failures: [], profiles: {} });
  });
  return PLAYER;
};
