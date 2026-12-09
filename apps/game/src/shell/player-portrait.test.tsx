import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

const guardian = vi.hoisted(() => ({ failed: false }));
vi.mock("react-router-dom", async (original) => ({
  ...(await original<typeof import("react-router-dom")>()),
  useParams: () => ({ player: "qc7af5" }),
}));
// Identity has answered for the player: no portrait chosen.
vi.mock("@/hooks/use-player-profile", async (original) => ({
  ...(await original<typeof import("@/hooks/use-player-profile")>()),
  usePlayerProfile: () => ({ name: null, portrait: null, known: true }),
}));
vi.mock("./herald", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./herald")>()),
  useDirectory: () => ({ data: { games: [] } }),
  useRecentResults: () => ({ data: { games: [] }, isSuccess: true }),
  useLeaderboard: () => ({}),
  useRealmsAccount: (realmsId: string) => ({
    data: guardian.failed || realmsId !== "0x5eed6481" ? null : "0x111",
    isError: guardian.failed,
    error: guardian.failed ? new Error("Guardian answered 503") : null,
    refetch: () => undefined,
  }),
}));

import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import { PlayerPage } from "./profile/profile-pages";

it("uses the same unchosen portrait on the public profile and in the game", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <PlayerPage />
    </MemoryRouter>,
  );
  expect(html).toContain(`src="${playerPortraitUrl("0x111", null)}"`);
});

it("says identity failed, with Try again, when the guardian that names the player's account cannot be read", () => {
  guardian.failed = true;
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <PlayerPage />
    </MemoryRouter>,
  );
  guardian.failed = false;
  expect(html).toContain(failureLine("identity"));
  expect(html).toContain(words.tryAgain);
  expect(html).not.toContain(playerPortraitUrl("0x111", null));
});
