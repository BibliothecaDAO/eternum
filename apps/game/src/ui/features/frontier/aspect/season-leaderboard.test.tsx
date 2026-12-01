import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

import {
  boardRows,
  globalPlaces,
  type GloryIdentity,
  gloryRowOf,
  mergeAspectRosters,
  nativeAspectRoster,
  nativeMember,
  type OwnGloryRow,
} from "@/shell/season-tab/glory-rows";
import { HUD_QUERIES } from "@/tokens";
import { ASPECT_PAGE_WORDS, DAY_BANNER_WORDS, SEASON_BOARD_WORDS, TRIUMPH_WORDS } from "@/ui/design-system/kit/words";
import type { RaceMemberRow } from "@bibliothecadao/eternum/game-client";
import { formatShort, RESOURCE_PRECISION, type AspectId } from "@bibliothecadao/types";
import { SeasonLeaderboard, type SeasonAspect, type SeasonStanding } from "./season-leaderboard";

vi.mock("@/hooks/use-player-profile", () => ({
  usePlayerName: (account: string | bigint | null | undefined) =>
    account == null ? null : { state: "named" as const, claimed: true, text: `Lord ${String(account)}` },
  usePlayerProfile: () => ({ name: null, portrait: null, known: true }),
}));

const ASPECTS = [1, 2, 3, 4] as const;
const OWN = 7n;

const member = (home: number, glory: number): RaceMemberRow => ({
  home: BigInt(home),
  glory: BigInt(glory) * BigInt(RESOURCE_PRECISION),
  contribution: BigInt(glory) * BigInt(RESOURCE_PRECISION),
  mine: BigInt(home) === OWN,
});

const SEAL_HOLDER = 11n;

const identityOf = (home: bigint): GloryIdentity => ({
  owner: `0x${(0x100n + home).toString(16)}`,
  realm_id: Number(home),
  ancient_seal: home === SEAL_HOLDER,
});

const nativeRosters = (
  native: Record<AspectId, RaceMemberRow[]>,
  named: (home: bigint) => GloryIdentity | null = identityOf,
) => {
  const places = placesOf(native);
  return ASPECTS.map((aspect) => ({ aspect, roster: nativeAspectRoster(native[aspect], named, places) }));
};

const placesOf = (native: Record<AspectId, RaceMemberRow[]>) =>
  globalPlaces(ASPECTS.map((aspect) => ({ members: native[aspect] })));

const ownRow = (native: Record<AspectId, RaceMemberRow[]>): OwnGloryRow => {
  const aspect = ASPECTS.find((each) => native[each].some((row) => row.mine))!;
  const aspectPlace = native[aspect].findIndex((row) => row.mine) + 1;
  const member = nativeMember(aspectPlace, native[aspect][aspectPlace - 1]!, identityOf)!;
  return { aspect, member, place: placesOf(native).get(OWN)!, aspectPlace };
};

const SMALL: Record<AspectId, RaceMemberRow[]> = {
  1: [member(9, 3750), member(7, 1250)],
  2: [member(11, 2100), member(12, 640)],
  3: [member(13, 1800)],
  4: [],
};

it("gives the game, ranked from native rows, the same board rows the app builds from Herald's roster", () => {
  const served = ASPECTS.map((aspect) => ({
    aspect,
    roster: {
      total: SMALL[aspect].length,
      members: SMALL[aspect].slice(0, 10).map((row, index) => nativeMember(index + 1, row, identityOf)!),
    },
  }));
  const app = mergeAspectRosters(served).rows.map(({ rank, member: row, aspect }) =>
    gloryRowOf(rank, row, row.entity_id === String(OWN), aspect),
  );
  const game = boardRows(nativeRosters(SMALL), 0, ownRow(SMALL));
  expect(game).toEqual(app);
  expect(game.map(({ key, rank, own }) => [key, rank, own])).toEqual([
    ["9", 1, false],
    ["11", 2, false],
    ["13", 3, false],
    ["7", 4, true],
    ["12", 5, false],
  ]);
});

it("keeps each Aspect's top ten that a source names, and adds the player's own row last with their place", () => {
  const crowd = Array.from({ length: 12 }, (_, index) => member(100 + index, 5000 - index * 100));
  const native: Record<AspectId, RaceMemberRow[]> = { 1: [...crowd, member(7, 40)], 2: [member(21, 60)], 3: [], 4: [] };
  const rows = boardRows(
    nativeRosters(native, (home) => (home === 21n ? null : identityOf(home))),
    0,
    ownRow(native),
  );
  expect(rows.map(({ key }) => key)).toEqual([...crowd.slice(0, 10).map(({ home }) => String(home)), "7"]);
  expect(rows.at(-1)).toMatchObject({ rank: 14, own: true, aspect: 1 });
  expect(boardRows(nativeRosters(native), 1, ownRow(native)).at(-1)).toMatchObject({ rank: 13, own: true });
  expect(boardRows(nativeRosters(native), 2, ownRow(native)).some((row) => row.own)).toBe(false);
});

it("draws one table row for each board row, the player's own lit and an Ancient Seal holder's name marked", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  const root = createRoot(host);
  const own = ownRow(SMALL);
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SeasonLeaderboard
            players={5}
            race={[]}
            finishHeight={10_000}
            stages={5}
            result={null}
            rosters={nativeRosters(SMALL)}
            own={own}
            standing={null}
            names="ready"
            onClose={() => undefined}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  const drawn = [...host.querySelectorAll(".ui-table-row")];
  const rows = boardRows(nativeRosters(SMALL), 0, own);
  expect(drawn).toHaveLength(rows.length);
  expect(drawn.map((row) => row.hasAttribute("data-own"))).toEqual(rows.map((row) => row.own));
  expect(drawn.map((row) => row.querySelector(".ui-aspect-name")?.getAttribute("data-aspect"))).toEqual(
    rows.map((row) => String(row.aspect)),
  );
  expect(drawn.map((row) => row.querySelector("[data-seal-holder]") !== null)).toEqual(
    rows.map((row) => row.key === String(SEAL_HOLDER)),
  );
  act(() => root.unmount());
});

it("keeps every drawn row's native place while a rival's name is still unknown", () => {
  const rivalsUnnamed = (home: bigint) => (home === 11n || home === 13n ? null : identityOf(home));
  const rows = boardRows(nativeRosters(SMALL, rivalsUnnamed), 0, ownRow(SMALL));
  expect(rows.map(({ key, rank, own }) => [key, rank, own])).toEqual([
    ["9", 1, false],
    ["7", 4, true],
    ["12", 5, false],
  ]);
});

it("offers a retry when the names cannot be read, and never calls an Aspect with members empty", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const retry = vi.fn();
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SeasonLeaderboard
            players={5}
            race={[]}
            finishHeight={10_000}
            stages={5}
            result={null}
            rosters={nativeRosters(SMALL, (home) => (home === 11n || home === 12n ? null : identityOf(home)))}
            own={ownRow(SMALL)}
            standing={null}
            names={{ retry }}
            onClose={() => undefined}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  act(() => host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());
  expect(retry).toHaveBeenCalledTimes(1);
  act(() => host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[2]!.click());
  expect(host.querySelector(".season-board__empty")).toBeNull();
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  act(() => root.unmount());
});

it("ranks the player's drawn row at the same global place as Your Standing when another Aspect's rivals are past its top ten", () => {
  const crowd = Array.from({ length: 12 }, (_, index) => member(200 + index, 5000 - index * 100));
  const native: Record<AspectId, RaceMemberRow[]> = { 1: [member(7, 40)], 2: crowd, 3: [], 4: [] };
  const own = ownRow(native);
  const drawn = boardRows(nativeRosters(native), 0, own).find((row) => row.own);
  expect(own.place).toBe(13);
  expect(drawn?.rank).toBe(own.place);
});

it("drops the LORDS word on phone Aspect cards while keeping the footer and desktop cards unchanged", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const race: SeasonAspect[] = [
    { aspectId: 1, rank: 1, height: 10_000, stage: 5, pool: 250_000, members: 40, own: false },
    { aspectId: 2, rank: 2, height: 3_100, stage: 2, pool: 31_000, members: 18, own: true },
    { aspectId: 3, rank: 3, height: 950, stage: 1, pool: 9_500, members: 12, own: false },
    { aspectId: 4, rank: 4, height: 0, stage: 1, pool: 0, members: 5, own: false },
  ];
  const standing: SeasonStanding = {
    realm: "Duskbite",
    aspectId: 2,
    aspectRank: 2,
    order: null,
    glory: 320,
    gloryRank: 4,
    shares: true,
    pool: 31_000,
    share: 148,
    stage: 2,
    triumphs: [],
    altar: null,
  };
  const renderAt = (desktop: boolean) => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: desktop && query === HUD_QUERIES.desktop,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() =>
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter>
            <SeasonLeaderboard
              players={75}
              race={race}
              finishHeight={10_000}
              stages={5}
              result={null}
              rosters={nativeRosters(SMALL)}
              own={ownRow(SMALL)}
              standing={standing}
              names="ready"
              onClose={() => undefined}
            />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    const pools = [...host.querySelectorAll(".season-aspect__pool")].map((el) => ({
      text: el.textContent,
      aria: el.getAttribute("aria-label"),
    }));
    const footer = host.querySelector(".season-board__phone-foot")?.textContent ?? "";
    act(() => root.unmount());
    vi.unstubAllGlobals();
    return { pools, footer };
  };

  const phone = renderAt(false);
  expect(phone.pools).toEqual(
    race.map((aspect) => ({ text: formatShort(aspect.pool), aria: SEASON_BOARD_WORDS.pool(aspect.pool) })),
  );
  expect(phone.footer).toContain(SEASON_BOARD_WORDS.footerPool(standing.pool, standing.share));

  const desktop = renderAt(true);
  expect(desktop.pools).toEqual(
    race.map((aspect) => ({ text: SEASON_BOARD_WORDS.pool(aspect.pool), aria: SEASON_BOARD_WORDS.pool(aspect.pool) })),
  );
});

it("renders the Deep lock button inline inside Standing and PhoneFoot without portaling duplicates into the page footer", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const standing: SeasonStanding = {
    realm: "Windsharin",
    aspectId: 1,
    aspectRank: 1,
    order: null,
    glory: 0,
    gloryRank: 5,
    shares: false,
    pool: 0,
    share: 0,
    stage: 1,
    triumphs: [],
    altar: null,
  };
  const lockLine = ASPECT_PAGE_WORDS.deepOpensAt("Spire III");
  const host = document.createElement("div");
  const root = createRoot(host);
  const onFix = vi.fn();
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SeasonLeaderboard
            players={5}
            race={[]}
            finishHeight={10_000}
            stages={5}
            result={null}
            rosters={nativeRosters(SMALL)}
            own={ownRow(SMALL)}
            standing={standing}
            names="ready"
            goToDeep={{
              refused: {
                reason: { kind: "failed", line: lockLine },
                fix: { word: "Research", icon: "research", onFix },
              },
            }}
            onClose={() => undefined}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  const buttonsIn = (selector: string) => [...host.querySelectorAll<HTMLButtonElement>(`${selector} button`)];
  expect(host.querySelector("footer.ui-window__foot")).not.toBeNull();
  expect(buttonsIn("footer.ui-window__foot")).toHaveLength(0);
  expect(buttonsIn(".season-standing").filter((button) => button.textContent?.includes(lockLine))).toHaveLength(1);
  expect(
    buttonsIn(".season-board__phone-foot").filter((button) => button.textContent?.includes(lockLine)),
  ).toHaveLength(1);
  expect(
    [...host.querySelectorAll<HTMLButtonElement>("button")].filter((button) => button.textContent?.includes(lockLine)),
  ).toHaveLength(2);
  const standingFix = buttonsIn(".season-standing").find((button) => button.textContent === "Research");
  const phoneFix = buttonsIn(".season-board__phone-foot").find((button) => button.textContent === "Research");
  expect(standingFix).toBeDefined();
  expect(phoneFix).toBeDefined();
  act(() => standingFix!.click());
  expect(onFix).toHaveBeenCalledTimes(1);
  act(() => root.unmount());
});

it("renders each Aspect's Bane bar, active Boon/Bane badges, and Triumph rule tooltips in Option A War Room", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const race: SeasonAspect[] = [
    {
      aspectId: 1,
      rank: 1,
      height: 4_200,
      stage: 3,
      pool: 42_000,
      members: 14,
      own: true,
      altar: { charge: 300, threshold: 1_000 },
      baneState: "known",
      badges: [
        {
          kind: "boon",
          label: TRIUMPH_WORDS.activeChip(ASPECT_PAGE_WORDS.triumph[2], "4h 12m"),
          detail: DAY_BANNER_WORDS.triumphRule[2](200),
          icon: "stamina",
        },
        {
          kind: "bane",
          label: TRIUMPH_WORDS.baneBadge("Blood Moon", "4h 12m"),
          detail: DAY_BANNER_WORDS.beastBane(120),
          icon: "bane-world",
        },
      ],
      triumphs: [
        {
          stage: 1,
          name: ASPECT_PAGE_WORDS.triumph[1],
          height: 2_000,
          rule: DAY_BANNER_WORDS.triumphRule[1](200),
          status: "past",
          day: 1,
        },
        {
          stage: 2,
          name: ASPECT_PAGE_WORDS.triumph[2],
          height: 4_000,
          rule: DAY_BANNER_WORDS.triumphRule[2](200),
          status: "active",
          day: 2,
          timeLeft: "4h 12m",
        },
      ],
    },
  ];
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SeasonLeaderboard
            players={14}
            race={race}
            finishHeight={10_000}
            stages={5}
            result={null}
            rosters={nativeRosters(SMALL)}
            own={ownRow(SMALL)}
            standing={null}
            names="ready"
            onClose={() => undefined}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  expect(host.querySelector("[data-aspect-bane-bar]")?.textContent).toContain(
    SEASON_BOARD_WORDS.altarCharge(300, 1_000),
  );
  expect(host.querySelector('[data-badge-kind="boon"]')?.textContent).toContain(ASPECT_PAGE_WORDS.triumph[2]);
  expect(host.querySelector('[data-badge-kind="bane"]')?.textContent).toContain("Blood Moon");
  expect(host.querySelector('[role="tooltip"]')?.textContent).toContain(DAY_BANNER_WORDS.triumphRule[1](200));
  expect(host.querySelector('[data-aspect-id="1"]')?.getAttribute("data-bane-state")).toBe("known");
  act(() => root.unmount());
});

it("marks an Aspect card with data-bane-state=unknown when its daily bane has not been rolled yet", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SeasonLeaderboard
            players={1}
            race={[
              {
                aspectId: 1,
                rank: 1,
                height: 0,
                stage: 1,
                pool: 0,
                members: 1,
                own: true,
                baneState: "unknown",
                badges: [],
                triumphs: [],
              },
            ]}
            finishHeight={10_000}
            stages={5}
            result={null}
            rosters={nativeRosters(SMALL)}
            own={ownRow(SMALL)}
            standing={null}
            names="ready"
            onClose={() => undefined}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  expect(host.querySelector('[data-aspect-id="1"]')?.getAttribute("data-bane-state")).toBe("unknown");
  expect(host.querySelector('[data-aspect-id="1"] [data-state="unknown"][aria-busy="true"]')).not.toBeNull();
  expect(host.querySelector('[data-badge-kind="bane"]')).toBeNull();
  act(() => root.unmount());
});
