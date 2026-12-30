// @vitest-environment jsdom
import { outputResearchOf, readPlaceRules, readRealmBoard } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import {
  BuildingType,
  formatCharge,
  FISH,
  PET_KINDS,
  FRONTIER_BUILDING_TYPES,
  rankName,
  RealmLevels,
  sharedWords,
  TroopType,
} from "@bibliothecadao/types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import { troopTraits } from "../deploy/troop-figures";
import { EARLY_REALM, MID_REALM, PRESET_TROOP_FIGURES } from "../research/progression-fixture";
import { readResearchTree, type RealmResearchFacts } from "../research/research-tree";
import { BuildingCardView } from "./building-card";
import type { CardMakes } from "./building-screen";
import { buttonSeen, DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
import { words } from "@/ui/design-system/kit/words";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { useEventFeedStore } from "@/ui/features/event-feed/event-feed-store";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { GameProvider } from "@/hooks/context/game-context";
import { disposeGameSyncSession, installActiveGameClient } from "@/sync/active-game-client";
import type { GameClient } from "@bibliothecadao/eternum";
import { realmBoard } from "../build/build-fixture";
import { formatBps } from "../build/place-gain";
import { useFishing } from "./use-fishing";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  disposeGameSyncSession();
  useAccountStore.setState({ account: null });
  useChainTimeStore.setState({ nowMs: null });
});

const Card = (view: Parameters<typeof BuildingCardView>[0]) => (
  <>
    <DrawnSheet />
    <BuildingCardView {...view} />
  </>
);

const nodeOf = (realm: RealmResearchFacts, row: number) => readResearchTree(realm).find((node) => node.row === row)!;
const outputPercent = (realm: RealmResearchFacts, tier: number) => `${100 + (tier * realm.board.outputStepBps) / 100}%`;

const draw = (
  row: number,
  {
    realm = MID_REALM,
    makes,
    standing = 4,
    viewer = false,
  }: { realm?: RealmResearchFacts; makes?: CardMakes; standing?: number; viewer?: boolean } = {},
) => {
  const onResearch = vi.fn();
  const onFix = vi.fn();
  const onAsk = vi.fn();
  act(() =>
    root.render(
      <Card
        name="Farm"
        icon="farm"
        standing={standing}
        makes={makes}
        node={nodeOf(realm, row)}
        orders={
          viewer
            ? undefined
            : {
                sending: false,
                fix: () => ({ icon: "realm", word: "Upgrade the Castle", onFix }),
                onResearch,
                removal: {
                  asking: false,
                  busy: false,
                  refund: { back: 150, storageFull: false },
                  ask: onAsk,
                  keep: vi.fn(),
                  remove: vi.fn(),
                },
              }
        }
        onClose={() => undefined}
      />,
    ),
  );
  return { onResearch, onFix, onAsk };
};
const card = () => host.querySelector("[data-building-card]")!;
const rows = () =>
  [...card().querySelectorAll("[data-compare-row]")].map((row) => [
    row.querySelector("[data-compare-word]")!.textContent,
    row.querySelector("[data-line]")?.textContent,
    ...[...row.querySelectorAll("[data-compare-figure]")].map((figure) => figure.textContent),
  ]);
const fieldsRow = (realm: RealmResearchFacts) => {
  const { name, gives, figure } = nodeOf(realm, research.FIELDS_RESEARCH);
  return { name, line: gives.line, ...figure };
};
it("says what all the Farms make as one number, with no formula for it", () => {
  draw(research.FIELDS_RESEARCH, { makes: { icon: "wheat", rate: "+25/min" } });
  expect(card().textContent).toContain("+25/min");
  // How many stand, counted as buildings (owner, 27 October: "6 buildings instead of 6 standing").
  expect(card().textContent).toContain("4 buildings");
  expect(card().textContent).not.toContain("standing");
  // Never a formula on the card (owner, 26 October: "its a game not a math demo").
  expect(card().textContent).not.toMatch(/×|\(\d|\d \+ \d/);
});

it("reads the Farm's output now against the next level, and researches it", () => {
  const { onResearch } = draw(research.FIELDS_RESEARCH);
  expect(rows()).toEqual([
    [fieldsRow(MID_REALM).name, fieldsRow(MID_REALM).line, outputPercent(MID_REALM, 1), outputPercent(MID_REALM, 2)],
  ]);
  act(() => buttonSeen(host, words.researchTree.upgrade)!.click());
  expect(onResearch).toHaveBeenCalledWith();
  expect(card().querySelector("[data-compare-head]")).toBeNull();
});

it("says why the castle has not opened the row, with the one way on in the verb's place", () => {
  const { onFix } = draw(research.CONSCRIPTION_RESEARCH, { realm: EARLY_REALM });
  expect([...host.querySelectorAll("button")].map(seenText)).not.toContain(words.researchTree.upgrade);
  expect(card().textContent).toContain(words.researchTree.needsLevel(rankName(RealmLevels.City)));
  act(() => buttonSeen(host, words.researchTree.levelUpCastle)!.click());
  expect(onFix).toHaveBeenCalled();
});

it("shows the short price next to the disabled upgrade and keeps deletion available", () => {
  const realm = { ...MID_REALM, essence: 0 };
  const { onResearch } = draw(research.FIELDS_RESEARCH, { realm });
  const price = nodeOf(realm, research.FIELDS_RESEARCH).essence!;
  const label = [formatCharge(price), words.essence, words.researchTree.states.short].join(" ");
  expect(card().querySelector(`[role="img"][aria-label="${label}"]`)).not.toBeNull();
  const upgrade = buttonSeen(host, words.researchTree.upgrade)!;
  expect(upgrade.disabled).toBe(true);
  act(() => upgrade.click());
  expect(onResearch).not.toHaveBeenCalled();
  expect(buttonSeen(host, words.buildingPanel.delete)!.disabled).toBe(false);
  expect(card().textContent).not.toContain(words.noProduction);
});

it.each([
  { taken: 1, waiting: 0 },
  { taken: 4, waiting: 3 },
])(
  "keeps the collection available with $taken housed and $waiting waiting when none can move",
  ({ taken, waiting }) => {
    const open = vi.fn();
    const meadow = vi.fn();
    const fill = { of: "pets" as const, taken, rooms: 4 };
    const count = words.clearing.count(1, PET_KINDS.length);
    act(() =>
      root.render(
        <Card
          name={sharedWords.buildingNames[BuildingType.Pasture]}
          icon="pasture"
          standing={1}
          makes={undefined}
          node={undefined}
          place={{ strengthBps: 1000, fill, waiting, tastes: { likes: [], dislikes: [] } }}
          orders={{
            sending: false,
            fix: () => undefined,
            onResearch: vi.fn(),
            pasture: { clearing: { count, open }, meadow },
            removal: { asking: false, busy: false, refund: undefined, ask: vi.fn(), keep: vi.fn(), remove: vi.fn() },
          }}
          onClose={vi.fn()}
        />,
      ),
    );
    expect(card().textContent).toContain(words.places.pets(fill));
    expect(card().textContent).toContain(words.clearing.waiting(waiting));
    const collection = buttonSeen(host, words.clearing.name)!;
    expect(collection.textContent).toContain(count);
    const view = buttonSeen(host, words.clearing.meadow)!;
    expect(view.style.top).toBe(collection.style.top);
    expect(parseFloat(view.style.left)).toBeGreaterThan(
      parseFloat(collection.style.left) + parseFloat(collection.style.width),
    );
    act(() => view.click());
    expect(meadow).toHaveBeenCalledOnce();
    expect([...card().querySelectorAll("button")].map(seenText)).not.toContain(words.places.fill(0));
    act(() => collection.click());
    expect(open).toHaveBeenCalledOnce();
  },
);

it("asks before it deletes, keeps the building on Cancel, and deletes on Delete", () => {
  const remove = vi.fn();
  const keep = vi.fn();
  const { onAsk } = draw(research.FIELDS_RESEARCH);
  act(() => buttonSeen(host, words.buildingPanel.delete)!.click());
  expect(onAsk).toHaveBeenCalledOnce();
  act(() =>
    root.render(
      <Card
        name="Farm"
        icon="farm"
        standing={4}
        makes={undefined}
        node={undefined}
        orders={{
          sending: false,
          fix: () => undefined,
          onResearch: vi.fn(),
          removal: {
            asking: true,
            busy: false,
            refund: { back: 1_500, storageFull: false },
            ask: vi.fn(),
            keep,
            remove,
          },
        }}
        onClose={() => undefined}
      />,
    ),
  );
  expect(seenText(host.querySelector("[data-removal-refund]")!)).toBe(words.buildingPanel.refund("1,500"));
  act(() => buttonSeen(host, words.cancel)!.click());
  expect([keep.mock.calls.length, remove.mock.calls.length]).toEqual([1, 0]);
  act(() =>
    host.querySelector<HTMLButtonElement>(`button[aria-label="${words.buildingPanel.confirmDelete}"]`)!.click(),
  );
  expect(remove).toHaveBeenCalledOnce();
});

it("reads a viewer's building as it stands: what it makes and its level, with nothing to pay or order", () => {
  draw(research.FIELDS_RESEARCH, { viewer: true, makes: { icon: "wheat", rate: "+25/min" } });
  expect(card().textContent).toContain("+25/min");
  expect(card().textContent).toContain("4 buildings");
  expect(rows()).toEqual([[fieldsRow(MID_REALM).name, fieldsRow(MID_REALM).line, outputPercent(MID_REALM, 1)]]);
  // The sheet's close is its one control.
  expect([...host.querySelectorAll("button")].map((each) => each.getAttribute("aria-label"))).toEqual(["Close"]);
  expect(card().textContent).not.toMatch(/Essence|labor|Needs/);
});

it("says under every research figure, on every building's card, what the figure does", () => {
  const rowsRaised = new Set(FRONTIER_BUILDING_TYPES.map(outputResearchOf).filter((row) => row !== undefined));
  expect([...rowsRaised].sort((a, b) => a - b)).toEqual([
    research.FIELDS_RESEARCH,
    research.TOOLS_RESEARCH,
    research.CONSCRIPTION_RESEARCH,
  ]);
  for (const row of rowsRaised) {
    const node = nodeOf(MID_REALM, row);
    draw(row);
    expect(rows().map(([word, line]) => [word, line])).toEqual([[node.name, node.gives.line]]);
  }
});

it("renders clean plain troop traits on troop building cards with zero dot-minus separators or em-dashes", () => {
  for (const category of [TroopType.Knight, TroopType.Archer, TroopType.Paladin]) {
    act(() =>
      root.render(
        <Card
          name="Barracks"
          icon="barracks"
          standing={1}
          makes={{ icon: troopTypeMeaning(category), rate: "+10/min" }}
          troop={{ category, figures: PRESET_TROOP_FIGURES }}
          node={undefined}
          orders={undefined}
          onClose={() => undefined}
        />,
      ),
    );
    const traitCard = card().querySelector(`[data-troop-trait-card="${category}"]`)!;
    const traits = troopTraits(category);
    expect(traitCard.textContent).toContain(words.combatMark[traits.mark]);
    for (const line of words.troopTrait.lines(traits, PRESET_TROOP_FIGURES)) {
      expect(traitCard.textContent).toContain(line);
    }
    expect(traitCard.textContent).not.toContain(words.unitDetails.strikeRule.blade);
    expect(traitCard.textContent).not.toMatch(/full damage|hits together/i);
    expect(traitCard.textContent).not.toContain("· -");
    expect(traitCard.textContent).not.toContain("—");
  }
});

const POND = { col: 11, row: 10, category: BuildingType.Pond };
const CAST_AT = 1_000;
const WAIT_SECONDS = 15;
const ROOMS = [0, 1, 2, 3];
const packedFish = (species: number, size: number) => species + size * 16;

const fishFromThePond = (held: readonly number[], joined?: readonly number[]) => {
  const { store, realm } = realmBoard(1);
  const pondFish = (fish: readonly number[]) => ({
    model: "PondFish",
    key: "0xb2",
    value: {
      game_id: 1,
      structure_id: "7",
      inner_col: POND.col,
      inner_row: POND.row,
      fish: String(fish.reduce((sum, each, room) => sum + (BigInt(each) << BigInt(room * 16)), 0n)),
    },
  });
  const line = (fish: number, waiting: boolean) => ({
    model: "FishLine",
    key: "0xb3",
    value: { game_id: 1, entity_id: "7", caught_at: String(CAST_AT), fish, waiting, kinds: 1 },
  });
  const apply = (...facts: object[]) => act(() => store.applyFacts(facts as never));
  const pondBuilding = {
    game_id: 1,
    structure_id: "7",
    inner_col: POND.col,
    inner_row: POND.row,
    category: POND.category,
    paused: false,
    labor_paid: "0",
  };
  apply({ model: "Building", key: "0xb1", value: pondBuilding }, pondFish(held));
  if (joined) {
    const neighbour = pondFish(joined);
    apply(
      { model: "Building", key: "0xb4", value: { ...pondBuilding, inner_col: 12 } },
      { ...neighbour, key: "0xb5", value: { ...neighbour.value, inner_col: 12 } },
    );
  }
  useChainTimeStore.getState().anchor({ timestamp: CAST_AT * 1_000 });
  useAccountStore.setState({ account: { address: "0x111" } as never });
  const catch_fish = vi.fn(async (_order: unknown) => ({ transaction_hash: "0x1" }));
  const keep_fish = vi.fn(async (_order: unknown) => ({ transaction_hash: "0x2" }));
  const setup = { store, systemCalls: { catch_fish, keep_fish } };
  const applied = vi.fn(async (_hash: string): Promise<object> => ({ status: "SUCCEEDED" }));
  installActiveGameClient({
    connect() {},
    disconnect() {},
    dispose() {},
    setup,
    waitForAction: applied,
  } as unknown as GameClient);
  const Pond = () => {
    useNativeRevision(["PondFish", "FishLine"]);
    const places = { rules: readPlaceRules(store, 1), board: readRealmBoard(store, realm) };
    const removal = { asking: false, busy: false, refund: undefined, ask: vi.fn(), keep: vi.fn(), remove: vi.fn() };
    const fishing = useFishing(store, realm, POND, places);
    return (
      <Card
        name="Pond"
        icon="farm"
        standing={1}
        makes={undefined}
        node={undefined}
        orders={{
          sending: false,
          fix: () => undefined,
          onResearch: vi.fn(),
          fishing,
          removal,
        }}
        onClose={() => undefined}
      />
    );
  };
  act(() =>
    root.render(
      <GameProvider value={{ store } as never} account={{ address: "0x111" } as never}>
        <Pond />
      </GameProvider>,
    ),
  );
  const press = async (word: string) => act(async () => buttonSeen(host, word)!.click());
  return {
    catch_fish,
    keep_fish,
    applied,
    apply,
    pondFish,
    line,
    press,
    strengths: readPlaceRules(store, 1).fishStrengths,
  };
};
const catchSeen = () => host.querySelector("[data-catch]")?.textContent ?? "";

it("fishes with one press, shows the fish that came with its share, and counts down to the next cast", async () => {
  const { catch_fish, apply, pondFish, line, press, strengths } = fishFromThePond([]);
  await press(words.fishing.fish);
  expect(buttonSeen(host, words.fishing.busy)!.disabled).toBe(true);
  await press(words.fishing.busy);
  expect(catch_fish).toHaveBeenCalledTimes(1);
  expect(catch_fish).toHaveBeenCalledWith(expect.objectContaining({ entity_id: 7n, pond: { col: 11, row: 10 } }));
  apply(pondFish([packedFish(6, 40)]), line(packedFish(6, 40), false));
  await vi.waitFor(() =>
    expect(catchSeen()).toBe(words.fishing.caught(FISH[5]!.name, formatBps(strengths[1]!)) + words.fishing.size(40)),
  );
  expect(buttonSeen(host, words.fishing.fishIn(WAIT_SECONDS))!.disabled).toBe(true);
  act(() => useChainTimeStore.getState().anchor({ timestamp: (CAST_AT + WAIT_SECONDS) * 1_000 }));
  expect(buttonSeen(host, words.fishing.fish)!.disabled).toBe(false);
});

it("asks which fish a new one replaces when the Pond is full, and keeps it in the room pressed", async () => {
  const held = ROOMS.map((room) => packedFish(room + 1, room) | (room === 2 ? 1 << 10 : 0));
  const { keep_fish, apply, pondFish, line, press, strengths } = fishFromThePond(held);
  apply(line(packedFish(9, 63), true));
  expect(catchSeen()).toContain(words.fishing.caught(FISH[8]!.name, formatBps(strengths[2]!)));
  expect(catchSeen()).toContain(words.fishing.replace);
  expect(catchSeen()).toContain("Size 1");
  expect(catchSeen()).not.toContain("Size 0");
  const shimmering =
    words.fishing.caught(FISH[2]!.name, formatBps(strengths[0]!)) +
    words.fishing.size(2) +
    " · " +
    words.fishing.shimmer;
  expect(catchSeen()).toContain(shimmering);
  await press(shimmering);
  expect(keep_fish).toHaveBeenCalledWith(expect.objectContaining({ pond: { col: 11, row: 10 }, room: 2 }));
  apply(pondFish(held.map((fish, room) => (room === 2 ? packedFish(9, 63) : fish))), line(packedFish(9, 63), false));
  expect(catchSeen()).not.toContain(words.fishing.replace);
});

it("offers every fish in the lake and replaces the chosen neighbour’s fish in its own room", async () => {
  const { keep_fish, apply, line, press, strengths } = fishFromThePond(
    ROOMS.map((room) => packedFish(room + 5, room)),
    ROOMS.map((room) => packedFish(room + 1, room + 10)),
  );
  apply(line(packedFish(9, 63), true));
  const choices = [...host.querySelectorAll("[data-catch] button")].map(seenText);
  const bonus = (tier: number) => formatBps(Math.floor(strengths[tier]! / 2));
  expect(choices).toEqual([
    ...ROOMS.map((room) => words.fishing.caught(FISH[room]!.name, bonus(0)) + words.fishing.size(room + 10)),
    ...ROOMS.map((room) => words.fishing.caught(FISH[room + 4]!.name, bonus(1)) + words.fishing.size(room)),
  ]);
  await press(words.fishing.caught(FISH[2]!.name, bonus(0)));
  expect(keep_fish).toHaveBeenCalledWith(expect.objectContaining({ pond: { col: 12, row: 10 }, room: 2 }));
});

it("offers a Pond with room to the fish that waits, without calling it full", async () => {
  const { keep_fish, apply, line, press } = fishFromThePond([packedFish(1, 3)]);
  apply(line(packedFish(9, 63), true));
  expect(catchSeen()).toContain(words.fishing.room);
  expect(catchSeen()).not.toContain(words.fishing.replace);
  await press(words.fishing.empty);
  expect(keep_fish).toHaveBeenCalledWith(expect.objectContaining({ room: 1 }));
});

it("tells why the game refused a cast, and offers the Pond again", async () => {
  useEventFeedStore.setState({ notices: [] });
  const { applied, catch_fish, press } = fishFromThePond([]);
  applied.mockResolvedValueOnce({ status: "REVERTED", revertReason: "the water is still settling" });
  await press(words.fishing.fish);
  await vi.waitFor(() => expect(buttonSeen(host, words.fishing.fish)!.disabled).toBe(false));
  expect(catch_fish).toHaveBeenCalledTimes(1);
  expect(useEventFeedStore.getState().notices.map(({ title }) => title)).toEqual([sharedWords.revert.waterSettling]);
  expect(catchSeen()).toBe("");
});
