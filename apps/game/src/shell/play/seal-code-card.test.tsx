import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

const directory = vi.hoisted(() => ({ games: undefined as object[] | undefined }));
vi.mock("../herald", async (original) => ({
  ...(await original<typeof import("../herald")>()),
  useDirectory: () => ({ data: directory.games && { games: directory.games } }),
}));

import { identityClient } from "@/hooks/context/identity-session";
import { SEAL_CODE_WORDS, SHOP_WORDS, TRY_AGAIN } from "@/ui/design-system/kit/words";
import { IdentityRequestError, type SealCode } from "@realms-world/identity";

import { SealCodeCard } from "./seal-code-card";

const unmounts: (() => Promise<void>)[] = [];

afterEach(async () => {
  directory.games = undefined;
  for (const unmount of unmounts.splice(0)) await unmount();
  vi.restoreAllMocks();
});

const mount = async (entry: string, options: { compact?: boolean; embedded?: boolean; owner?: string | null } = {}) => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  let navigateTo: ((to: string) => void) | null = null;
  const Harness = () => {
    navigateTo = useNavigate();
    return <SealCodeCard owner={options.owner ?? "0xa1"} compact={options.compact} embedded={options.embedded} />;
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="*" element={<Harness />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  unmounts.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return {
    container,
    navigate: async (to: string) => {
      await act(async () => navigateTo!(to));
    },
  };
};

it("prefills the Redeem input from /shop?code=<CODE>, submits it cleanly, and updates on navigation", async () => {
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const redeem = vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue({ held: true });

  const { container, navigate } = await mount("/shop?code=CHAR-M234");
  await vi.waitFor(() => expect(container.querySelector('[data-seal-code="open"]')).not.toBeNull());
  const input = container.querySelector<HTMLInputElement>('[data-seal-code="open"] input')!;
  expect(input.value).toBe("CHAR-M234");
  const submitButton = container.querySelector<HTMLButtonElement>('[data-seal-code="open"] button[type="submit"]')!;
  expect(submitButton.disabled).toBe(false);

  await navigate("/shop?code=BRAV-E234");
  expect(input.value).toBe("BRAV-E234");

  await act(async () => {
    container.querySelector<HTMLFormElement>('[data-seal-code="open"] form')!.requestSubmit();
  });
  expect(redeem).toHaveBeenCalledWith("BRAV-E234");
  await vi.waitFor(() => expect(container.querySelector('[data-seal-code="held"]')).not.toBeNull());
  expect(container.textContent).toContain(SEAL_CODE_WORDS.held);
});

it("auto-expands the compact disclosure when ?code=<CODE> is present and keeps it collapsed otherwise", async () => {
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });

  const plain = await mount("/play", { compact: true });
  await vi.waitFor(() => expect(plain.container.querySelector('[data-seal-code="open"]')).not.toBeNull());
  expect(plain.container.querySelector("input")).toBeNull();

  const prefilled = await mount("/play?code=GIFT-2345", { compact: true });
  await vi.waitFor(() => expect(prefilled.container.querySelector('[data-seal-code="open"] input')).not.toBeNull());
  expect(prefilled.container.querySelector<HTMLInputElement>("input")!.value).toBe("GIFT-2345");
});

it("preserves the embedded shop-code-well layout while prefilling ?code=<CODE>", async () => {
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  const redeem = vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue({ held: true });

  const { container } = await mount("/shop?code=SHOP-2345", { embedded: true });
  await vi.waitFor(() => expect(container.querySelector("section.shop-code-well")).not.toBeNull());
  expect(container.querySelector<HTMLInputElement>("input")!.value).toBe("SHOP-2345");

  await act(async () => {
    container.querySelector<HTMLFormElement>("section.shop-code-well form")!.requestSubmit();
  });
  expect(redeem).toHaveBeenCalledWith("SHOP-2345");
  await vi.waitFor(() =>
    expect(container.querySelector('section.shop-code-well[data-seal-code="held"]')).not.toBeNull(),
  );
});

const holderForms = [
  ["full", {}, "/shop"],
  ["embedded", { embedded: true }, "/shop"],
  ["compact", { compact: true }, "/play"],
] as const;

const mountForHolder = async (options: { compact?: boolean; embedded?: boolean }, path: string, code: string) => {
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: true });
  const { container } = await mount(`${path}?code=${code}`, options);
  await vi.waitFor(() => expect(container.querySelector('[data-seal-code="held"] input')).not.toBeNull());
  expect(container.textContent).toContain(SEAL_CODE_WORDS.held);
  expect(container.querySelector<HTMLInputElement>("input")!.value).toBe(code);
  return container;
};

const submitCode = (container: HTMLElement) =>
  act(async () => container.querySelector<HTMLFormElement>("form")!.requestSubmit());

it.each(holderForms)(
  "lets a Seal holder redeem a Welcome code from a link in the %s form",
  async (_, options, path) => {
    const container = await mountForHolder(options, path, "WELC2345");
    const redeem = vi
      .spyOn(identityClient, "redeemSealCode")
      .mockResolvedValue({ held: true, granted: "welcome-pack" });
    await submitCode(container);
    expect(redeem).toHaveBeenCalledWith("WELC2345");
    await vi.waitFor(() => expect(container.textContent).toContain(SEAL_CODE_WORDS.welcomePackGranted));
    expect(container.querySelector<HTMLInputElement>("input")!.value).toBe("");
  },
);

it.each(holderForms)(
  "tells a Seal holder a second Seal code gives nothing, in the %s form",
  async (_, options, path) => {
    const container = await mountForHolder(options, path, "SEAL2345");
    vi.spyOn(identityClient, "redeemSealCode").mockRejectedValue(new IdentityRequestError(409, "seal_already_held"));
    await submitCode(container);
    await vi.waitFor(() => expect(container.textContent).toContain(SHOP_WORDS.refused.seal_already_held));
    expect(container.querySelector("input")).not.toBeNull();
  },
);

it.each<[string, SealCode, string]>([
  ["a Seal not bound yet", { held: true, redeemed: { kind: "seal", queued: false } }, SEAL_CODE_WORDS.heldLine],
  [
    "a Welcome Pack on its way",
    { held: true, redeemed: { kind: "welcome-pack", queued: true } },
    SEAL_CODE_WORDS.welcomePackGranted,
  ],
  [
    "a delivered Welcome Pack",
    { held: true, redeemed: { kind: "welcome-pack", queued: false } },
    SEAL_CODE_WORDS.refused.welcome_pack_held,
  ],
])("says what the player's own code already gave when it is typed again: %s", async (_, answer, line) => {
  const container = await mountForHolder({}, "/shop", "MINE2345");
  vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue(answer);
  await submitCode(container);
  await vi.waitFor(() =>
    expect([...container.querySelectorAll("form .app-notice")].map((notice) => notice.textContent)).toEqual([line]),
  );
  expect(container.querySelector('[role="dialog"]')).toBeNull();
});

it("keeps the typed code and Try again after the service fails, and empties the field when Try again is granted", async () => {
  const container = await mountForHolder({}, "/shop", "WELC2345");
  const read = vi.mocked(identityClient.getSealCode);
  const reads = read.mock.calls.length;
  const redeem = vi
    .spyOn(identityClient, "redeemSealCode")
    .mockRejectedValueOnce(new IdentityRequestError(503, "seal_codes_unavailable"))
    .mockResolvedValue({ held: true, granted: "welcome-pack" });
  await submitCode(container);
  const tryAgain = () =>
    [...container.querySelectorAll("button")].find((button) => button.textContent?.includes(TRY_AGAIN));
  await vi.waitFor(() => expect(tryAgain()).toBeDefined());
  expect(container.querySelector<HTMLInputElement>("input")!.value).toBe("WELC2345");
  expect(read.mock.calls.length).toBe(reads);

  await act(async () => tryAgain()!.click());
  await vi.waitFor(() => expect(container.textContent).toContain(SEAL_CODE_WORDS.welcomePackGranted));
  expect(redeem.mock.calls).toEqual([["WELC2345"], ["WELC2345"]]);
  expect(container.querySelector<HTMLInputElement>("input")!.value).toBe("");
});

const SEASON = { chainId: "0x1", gameId: 7 };
const seasonGame = (status: string) => ({
  chainId: "0x1",
  game_id: 7,
  name: "frontier-1900000000",
  season_number: 3,
  clock_scale: 1,
  status,
  clock: { start_main_at: 1_900_000_000, end_at: 1_950_000_000 },
});

const shownHeld = async (code: SealCode) => {
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue(code);
  const { container } = await mount("/shop");
  await vi.waitFor(() => expect(container.querySelector("[data-seal-code]")).not.toBeNull());
  return { held: container.querySelector("[data-seal-code]")!.getAttribute("data-seal-code"), container };
};

it("says whose season a held Seal is for, and asks for a code once the server says none is held, whatever the directory lists", async () => {
  for (const games of [undefined, [], [seasonGame("Live")], [seasonGame("Ended")]]) {
    directory.games = games;
    const unbound = await shownHeld({ held: true });
    expect([unbound.held, unbound.container.textContent?.includes(SEAL_CODE_WORDS.heldLine)]).toEqual(["held", true]);
    const bound = await shownHeld({ held: true, season: SEASON });
    expect([bound.held, bound.container.textContent?.includes(SEAL_CODE_WORDS.boundLine)]).toEqual(["held", true]);
    expect((await shownHeld({ held: false })).held).toBe("open");
  }
});

it("names the season a code typed again was used for", async () => {
  directory.games = [seasonGame("Live")];
  const container = await mountForHolder({}, "/shop", "MINE2345");
  vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue({
    held: true,
    season: SEASON,
    redeemed: { kind: "seal", queued: false, season: { ...SEASON, open: true } },
  });
  await submitCode(container);
  await vi.waitFor(() => expect(container.textContent).toContain(SEAL_CODE_WORDS.usedFor("Season 3")));
});

it.each([
  ["open, unlisted by the directory", true, SEAL_CODE_WORDS.boundLine],
  ["ended", false, SEAL_CODE_WORDS.refused.code_unavailable],
])("says what a code typed again was used for when its season is %s", async (_, open, line) => {
  directory.games = [];
  const container = await mountForHolder({}, "/shop", "MINE2345");
  vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue({
    held: open,
    redeemed: { kind: "seal", queued: false, season: { ...SEASON, open } },
  });
  await submitCode(container);
  await vi.waitFor(() => expect(container.textContent).toContain(line));
});
