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
import { ASPECT_PAGE_WORDS, SEASON_BOARD_WORDS } from "@/ui/design-system/kit/words";
import type { RaceMemberRow } from "@bibliothecadao/eternum/game-client";
import { aspectName, formatShort, type AspectId, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { SeasonLeaderboard, type SeasonAspect, type SeasonLeaderboardProps } from "./season-leaderboard";

vi.mock("@/hooks/use-player-profile", () => ({
  usePlayerName: (account: string | bigint | null | undefined) =>
    account == null ? null : { state: "named" as const, claimed: true, text: `Lord ${String(account)}` },
  usePlayerProfile: () => ({ name: null, portrait: null, known: true }),
}));
const layout = vi.hoisted(() => ({ value: "phone" as "phone" | "desktop" }));
vi.mock("@/hooks/helpers/use-compact-hud", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHudLayout: () => layout.value,
}));

const ASPECTS = [1, 2, 3, 4] as const;
const OWN = 7n;

const member = (home: number, glory: number): RaceMemberRow => ({
  home: BigInt(home),
  glory: BigInt(glory) * RESOURCE_PRECISION_BIGINT,
  contribution: BigInt(glory) * RESOURCE_PRECISION_BIGINT,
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
  return { aspect, member, place: placesOf(native).get(OWN)! };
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
  const game = boardRows(nativeRosters(SMALL), ownRow(SMALL));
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
    ownRow(native),
  );
  expect(rows.map(({ key }) => key)).toEqual([...crowd.slice(0, 10).map(({ home }) => String(home)), "7"]);
  expect(rows.at(-1)).toMatchObject({ rank: 14, own: true, aspect: 1 });
});

it("keeps every drawn row's native place while a rival's name is still unknown", () => {
  const rivalsUnnamed = (home: bigint) => (home === 11n || home === 13n ? null : identityOf(home));
  const rows = boardRows(nativeRosters(SMALL, rivalsUnnamed), ownRow(SMALL));
  expect(rows.map(({ key, rank, own }) => [key, rank, own])).toEqual([
    ["9", 1, false],
    ["7", 4, true],
    ["12", 5, false],
  ]);
});

it("ranks the player's drawn row at the same global place as their own place when another Aspect's rivals are past its top ten", () => {
  const crowd = Array.from({ length: 12 }, (_, index) => member(200 + index, 5000 - index * 100));
  const native: Record<AspectId, RaceMemberRow[]> = { 1: [member(7, 40)], 2: crowd, 3: [], 4: [] };
  const own = ownRow(native);
  const drawn = boardRows(nativeRosters(native), own).find((row) => row.own);
  expect(own.place).toBe(13);
  expect(drawn?.rank).toBe(own.place);
});

const FINISH = 10_000;
const RACE: SeasonAspect[] = [
  { aspectId: 2, rank: 1, height: 6_400, pool: 64_000, own: false, altar: { charge: 0, threshold: 1_000 } },
  { aspectId: 1, rank: 2, height: 5_200, pool: 52_000, own: true, altar: { charge: 300, threshold: 1_000 } },
  { aspectId: 3, rank: 3, height: 2_800, pool: 28_000, own: false, altar: { charge: 0, threshold: 1_000 } },
  { aspectId: 4, rank: 4, height: 900, pool: 9_000, own: false, altar: null },
];
const ESTIMATES = new Map([
  ["9", 39_000],
  ["7", 13_000],
  ["11", 30_000],
  ["13", 28_000],
]);

const renderBoard = (over: Partial<SeasonLeaderboardProps> = {}, on: "phone" | "desktop" = "phone") => {
  layout.value = on;
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SeasonLeaderboard
            race={RACE}
            finishHeight={FINISH}
            stages={5}
            result={null}
            rosters={nativeRosters(SMALL)}
            own={ownRow(SMALL)}
            estimates={ESTIMATES}
            names="ready"
            onVisit={() => undefined}
            onClose={() => undefined}
            {...over}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  return { host, unmount: () => act(() => root.unmount()) };
};

const risen = (height: number) => `${Math.round((height / FINISH) * 100)}%`;

const tableRows = (host: HTMLElement) =>
  [...host.querySelectorAll<HTMLElement>("[data-glory]")].map((cell) => cell.parentElement!);

it("draws one table row for each board row, the player's own lit, a Seal holder's name marked, and each row's Glory and estimated LORDS", () => {
  const { host, unmount } = renderBoard();
  const drawn = tableRows(host);
  const rows = boardRows(nativeRosters(SMALL), ownRow(SMALL));
  expect(drawn).toHaveLength(rows.length);
  expect(drawn.map((row) => row.hasAttribute("data-own"))).toEqual(rows.map((row) => row.own));
  expect(drawn.map((row) => row.querySelector("[data-aspect]")?.getAttribute("data-aspect"))).toEqual(
    rows.map((row) => String(row.aspect)),
  );
  expect(drawn.map((row) => row.querySelector("[data-seal-holder]") !== null)).toEqual(
    rows.map((row) => row.key === String(SEAL_HOLDER)),
  );
  expect(drawn.map((row) => row.querySelector("[data-glory]")?.textContent)).toEqual(rows.map((row) => row.glory));
  expect(drawn.map((row) => row.querySelector("[data-lords]")?.textContent)).toEqual(
    rows.map((row) => formatShort(ESTIMATES.get(row.key) ?? 0)),
  );
  unmount();
});

it("visits a rival's realm from their row, as the Feed opens a player's place, and leaves the player's own row no visit", () => {
  const onVisit = vi.fn();
  const { host, unmount } = renderBoard({ onVisit });
  const rows = boardRows(nativeRosters(SMALL), ownRow(SMALL));
  const drawn = tableRows(host);
  expect(drawn.map((row) => row.tagName === "BUTTON")).toEqual(rows.map((row) => !row.own));
  const rival = rows.findIndex((row) => !row.own);
  act(() => drawn[rival]!.click());
  expect(onVisit).toHaveBeenCalledTimes(1);
  expect(onVisit).toHaveBeenCalledWith(rows[rival]);
  unmount();
});

it("offers a retry when the names cannot be read", () => {
  const retry = vi.fn();
  const { host, unmount } = renderBoard({
    rosters: nativeRosters(SMALL, (home) => (home === 11n || home === 12n ? null : identityOf(home))),
    names: { retry },
  });
  act(() => host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());
  expect(retry).toHaveBeenCalledTimes(1);
  unmount();
});

it("draws the race on a phone as four towers lit to their height, each with its place, LORDS and Deep Altar charge, in the panel's one scroll", () => {
  const { host, unmount } = renderBoard();
  const board = host.querySelector('[data-season-board="towers"]')!;
  const towers = [...board.querySelectorAll<HTMLElement>("[data-aspect-id]")];
  expect(towers.map((tower) => Number(tower.dataset.aspectId))).toEqual(RACE.map((aspect) => aspect.aspectId));
  expect(towers.map((tower) => tower.hasAttribute("data-own"))).toEqual(RACE.map((aspect) => aspect.own));
  towers.forEach((tower, index) => {
    const aspect = RACE[index]!;
    const rise = tower.querySelector<HTMLElement>(`[aria-label="${ASPECT_PAGE_WORDS.height(aspect.height, FINISH)}"]`)!;
    expect(rise.style.getPropertyValue("--rise")).toBe(risen(aspect.height));
    expect(rise.textContent).toContain(formatShort(aspect.height));
    expect(tower.querySelector('[aria-label="' + SEASON_BOARD_WORDS.pool(aspect.pool) + '"]')).not.toBeNull();
  });
  const altars = [...board.querySelectorAll<HTMLElement>("[data-altar-charge]")];
  expect(altars.map((altar) => altar.textContent)).toEqual(
    RACE.flatMap(({ altar }) => (altar ? [`${formatShort(altar.charge)}/${formatShort(altar.threshold)}`] : [])),
  );
  const body = board.parentElement!;
  expect(body.parentElement!.hasAttribute("data-kit-frame")).toBe(true);
  expect(body.contains(board.querySelector(`[aria-label="${ASPECT_PAGE_WORDS.race}"]`))).toBe(true);
  expect(body.contains(board.querySelector('[role="table"]'))).toBe(true);
  expect(host.querySelector("[data-page-fills]")).not.toBeNull();
  unmount();
});

it("draws the race on a desktop as four lanes, each Aspect's altar charge on its own lane beside its height bar", () => {
  const { host, unmount } = renderBoard({}, "desktop");
  const lanes = [...host.querySelectorAll<HTMLElement>('[data-season-board="lanes"] [data-aspect-id]')];
  expect(lanes.map((lane) => Number(lane.dataset.aspectId))).toEqual(RACE.map((aspect) => aspect.aspectId));
  lanes.forEach((lane, index) => {
    const aspect = RACE[index]!;
    const bar = lane.querySelector<HTMLElement>(`[aria-label="${ASPECT_PAGE_WORDS.height(aspect.height, FINISH)}"]`)!;
    expect(bar.style.getPropertyValue("--rise")).toBe(risen(aspect.height));
    const altar = lane.querySelector(":scope > [data-altar-charge]");
    expect(altar?.textContent ?? null).toBe(
      aspect.altar ? `${formatShort(aspect.altar.charge)}/${formatShort(aspect.altar.threshold)}` : null,
    );
  });
  expect(host.querySelectorAll("[data-altar-charge]")).toHaveLength(
    lanes.filter((lane) => lane.querySelector(":scope > [data-altar-charge]")).length,
  );
  unmount();
});

it("pins Go to Deep in the panel's foot, once, and a locked Deep's reason and fix there too", () => {
  const go = vi.fn();
  const open = renderBoard({ goToDeep: { go } });
  const footButtons = () => [...open.host.querySelectorAll<HTMLButtonElement>("footer button")];
  expect(footButtons().map((button) => button.textContent)).toEqual([ASPECT_PAGE_WORDS.goToDeep]);
  act(() => footButtons()[0]!.click());
  expect(go).toHaveBeenCalledTimes(1);
  open.unmount();

  const onFix = vi.fn();
  const lockLine = ASPECT_PAGE_WORDS.deepOpensAt("Spire III");
  const locked = renderBoard({
    goToDeep: {
      refused: { reason: { kind: "failed", line: lockLine }, fix: { word: "Research", icon: "research", onFix } },
    },
  });
  const inFoot = [...locked.host.querySelectorAll<HTMLButtonElement>("footer button")];
  const everywhere = [...locked.host.querySelectorAll<HTMLButtonElement>("button")];
  expect(everywhere.filter((button) => button.textContent?.includes(lockLine))).toHaveLength(1);
  expect(inFoot.some((button) => button.textContent?.includes(lockLine))).toBe(true);
  act(() => inFoot.find((button) => button.textContent === "Research")!.click());
  expect(onFix).toHaveBeenCalledTimes(1);
  locked.unmount();
});

it("says which Aspect won once the race has ended", () => {
  const { host, unmount } = renderBoard({ result: { winner: aspectName(2) } });
  expect(host.querySelector("[data-race-ended]")?.textContent).toBe(ASPECT_PAGE_WORDS.won(aspectName(2)));
  unmount();
});
