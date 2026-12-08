import { EternumProvider, TransactionNotSentError } from "@bibliothecadao/provider";
import { ResourcesIds, resourceName, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { act, type ReactNode, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Simulate } from "react-dom/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The window as a player uses it, down to the provider's own `send_resources_multiple`: only the shard's answers are
 * stood in for. Each test says which destinations the game applies, refuses, or never answers for.
 */
const world = vi.hoisted(() => ({
  surface: null as ReactNode,
  /** Destination → how the shard answers its shipment. */
  answers: new Map<bigint, "applied" | "rejected" | "not-sent" | "unknown">(),
  /** Every shipment the game applied, in order: destination and its resources. */
  applied: [] as Array<{ to: bigint; resources: Array<{ resource_type: number; amount: bigint }> }>,
  scheduled: vi.fn(),
  notices: { success: vi.fn(), warning: vi.fn(), failed: vi.fn() },
  sides: { wheat: 100, donkeys: 10, knights: 0, essenceUnweighed: 0, to: "realm", listeners: new Set<() => void>() },
  /** While set, the game's answers wait for it: a shipment the player can act around before its outcome. */
  hold: null as Promise<void> | null,
  /** Chain time the window reads. */
  now: 0,
}));

const A = 22;
const B = 33;
const NAMES = new Map([
  [A, "Alpha"],
  [B, "Beta"],
]);

/** The shard: a submission per command, answered as the test set it up. */
const shard = {
  submitCommand: async (_signer: unknown, command: { value: { to_entity_id: bigint; resources: unknown } }) => {
    const to = BigInt(command.value.to_entity_id);
    const answer = world.answers.get(to) ?? "applied";
    if (answer === "not-sent") throw new TransactionNotSentError(`0x${to}`);
    if (answer === "applied") world.applied.push({ to, resources: command.value.resources as never });
    return { transaction_hash: `0x${to.toString(16)}` };
  },
};

vi.mock("@/hooks/context/game-context", () => ({
  useGame: () => ({
    setup: {
      systemCalls: {
        send_resources_multiple: (props: never) => EternumProvider.prototype.send_resources_multiple.call(shard, props),
      },
    },
    account: { account: { address: "0x1" } },
  }),
}));
vi.mock("@/sync/active-game-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/sync/active-game-client")>()),
  requireActiveGameClient: () => ({
    waitForAction: async (hash: string) => {
      if (world.hold) await world.hold;
      const answer = world.answers.get(BigInt(hash)) ?? "applied";
      if (answer === "unknown") throw new Error("No answer from the shard yet; the action may still apply.");
      return { hash, block: 1, status: answer === "rejected" ? "REJECTED" : "SUCCEEDED", revertReason: "No room" };
    },
  }),
}));
vi.mock("@/hooks/store/use-ui-store", () => ({
  useUIStore: Object.assign(
    (select: (state: object) => unknown) => select({ arrivedArrivalsNumber: 0, pendingArrivalsNumber: 0 }),
    { getState: () => ({ setLeftNavigationView: () => {} }) },
  ),
}));
vi.mock("@/hooks/store/use-popover-store", () => ({
  usePopoverStore: Object.assign((select: (state: object) => unknown) => select({ closeSurface: () => {} }), {
    getState: () => ({ openSurface: (surface: { content: ReactNode }) => (world.surface = surface.content) }),
  }),
}));
vi.mock("@/hooks/store/use-transfer-automation-store", () => ({
  useTransferAutomationStore: (select: (state: object) => unknown) => select({ add: world.scheduled }),
}));
vi.mock("@/ui/design-system/molecules/popover", () => ({
  SurfaceFrame: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/ui/design-system/molecules/resource-icon", () => ({ ResourceIcon: () => null }));
vi.mock("@/config/game-modes/use-game-mode-config", () => ({
  useGameModeConfig: () => ({
    ui: { showAutomation: true },
  }),
}));
/** The window's other views, each its tab's panel. */
vi.mock("./resource-arrivals", () => ({ AllResourceArrivals: () => <p>Arrivals list</p> }));
vi.mock("@/ui/features/economy/transfers/transfer-automation-modal", () => ({
  TransferAutomationAdvancedModal: () => <p>Automation list</p>,
}));
vi.mock("./balances-view", () => ({ BalancesView: () => <p>Balances table</p> }));
vi.mock("@/ui/features/event-feed/notify", () => ({ toast: world.notices }));
/** The game's own landing rule (deliveryLandsAt) on a 3-minute delivery tick; the holdings' roads come from `sides`. */
vi.mock("@bibliothecadao/eternum", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@bibliothecadao/eternum")>();
  vi.spyOn(actual.configManager, "getTick").mockReturnValue(180);
  return {
    ...actual,
    // 45 s with goods; donkeys with troops aboard take three times as long, as the game's speed config has it.
    shipmentTravelSeconds: (_from: number, _to: number, _store: unknown, troops: boolean) => (troops ? 135 : 45),
    ResourceManager: class {
      balanceWithProduction() {
        return { balance: 0 };
      }
    },
  };
});
/** Chain time: 100 s into the 01:36-01:39 delivery tick (2026-10-17 01:37:40 UTC). */
const NOW = 1_792_201_060;
vi.mock("@/hooks/helpers/use-block-timestamp", () => ({
  useCurrentDefaultTick: () => 0,
  useNowSeconds: () => world.now,
}));
/** Each end as a row of buttons, as the real picker offers them (never the other end), each with its note. */
vi.mock("./holding-picker", () => ({
  HoldingPicker: ({
    title,
    otherEnd,
    onPick,
    note,
  }: {
    title: string;
    otherEnd: number[];
    onPick: (id: number) => void;
    note: (id: number) => ReactNode;
  }) => (
    <section aria-label={title}>
      {[A, B]
        .filter((id) => !otherEnd.includes(id))
        .map((id) => (
          <button key={id} type="button" data-pick={`${title}:${id}`} onClick={() => onPick(id)}>
            {title === "Send to" ? note(id) : null}
          </button>
        ))}
    </section>
  ),
}));
/** The source holds wheat (1 kg a unit) and donkeys that carry 50 kg each; the test can change what it holds. */
vi.mock("./use-transfer-sides", () => ({
  useTransferSides: (_source: number, destinationIds: number[]) => {
    const held = useSyncExternalStore(
      (listener) => {
        world.sides.listeners.add(listener);
        return () => world.sides.listeners.delete(listener);
      },
      () => `${world.sides.wheat}:${world.sides.donkeys}`,
    );
    const [wheat, donkeys] = held.split(":").map(Number);
    return {
      sourceName: "Home",
      destinationNames: destinationIds.map((id) => NAMES.get(id) ?? String(id)),
      sourceRole: "realm",
      destinationRoles: destinationIds.map(() => world.sides.to),
      goods: [
        { resource: ResourcesIds.Wheat, have: wheat, weightKg: 1 },
        { resource: ResourcesIds.Donkey, have: donkeys, weightKg: 0 },
        ...(world.sides.knights > 0 ? [{ resource: ResourcesIds.Knight, have: world.sides.knights, weightKg: 0 }] : []),
      ],
      unweighed:
        world.sides.essenceUnweighed > 0
          ? [{ resource: ResourcesIds.Essence, have: world.sides.essenceUnweighed }]
          : [],
      donkeysHave: donkeys,
      donkeyCapacityKg: 50,
    };
  },
}));

import { openTransfer } from "./transfer-window";
import {
  TRANSFER,
  TRANSFER_REFUSED,
  TRANSFER_ROW_WORDS,
  TRANSFER_WINDOW_WORDS,
  WEIGHT_UNKNOWN,
} from "@/ui/design-system/kit/words";

const DONKEYS = resourceName(ResourcesIds.Donkey, false);

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  world.answers.clear();
  world.applied.length = 0;
  world.scheduled.mockClear();
  Object.values(world.notices).forEach((notice) => notice.mockClear());
  world.sides.wheat = 100;
  world.sides.donkeys = 10;
  world.sides.knights = 0;
  world.sides.essenceUnweighed = 0;
  world.sides.to = "realm";
  world.hold = null;
  world.now = NOW;
  host = document.createElement("div");
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
});

const open = async (destinationIds = [A, B]) => {
  openTransfer({ sourceId: 11, destinationIds });
  await act(async () => root.render(world.surface));
};
const field = (label: string) => host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
const type = async (label: string, value: string) => {
  const input = field(label)!;
  await act(async () => {
    input.value = value;
    Simulate.change(input);
  });
};
const sendButton = () =>
  [...host.querySelectorAll("button")].find((button) => /^(Send|Choose|Needs)/.test(button.textContent!))!;
const send = async () => act(async () => sendButton().click());
/** Anything the window says in the sheet's bad tone: a refusal notice, a red word. */
const redText = () =>
  [...host.querySelectorAll('[data-tone="bad"], [class*="text-hud-bad"]')].map((element) => element.textContent);
const toggle = async (id: number) =>
  act(async () => host.querySelector<HTMLButtonElement>(`[data-pick="Send to:${id}"]`)!.click());
const setHeld = async (wheat: number) =>
  act(async () => {
    world.sides.wheat = wheat;
    world.sides.listeners.forEach((listener) => listener());
  });
/** The wheat each applied shipment carried, in whole units. */
const wheatSent = () =>
  world.applied.map(({ to, resources }) => [
    Number(to),
    Number(resources.find((line) => line.resource_type === ResourcesIds.Wheat)!.amount / RESOURCE_PRECISION_BIGINT),
  ]);

describe("the transfer window's amounts", () => {
  it("shows a good with no weight rule as held but not sendable, with no control that could plan it", async () => {
    world.sides.essenceUnweighed = 300;
    await open();
    const row = [...host.querySelectorAll(".ui-transfer__row")].find((element) =>
      element.textContent?.includes("Essence"),
    )!;
    expect(row.textContent).toContain("300 held");
    expect(row.textContent).toContain(WEIGHT_UNKNOWN);
    expect(row.getAttribute("aria-disabled")).toBe("true");
    expect(row.querySelector("input, button")).toBeNull();
    // The goods that do have a weight still plan and send as before.
    expect(field(TRANSFER_ROW_WORDS.total("Wheat"))).not.toBeNull();
  });

  it("never sends more than the total shown: lowering it below a hand-set share splits it evenly again", async () => {
    await open();
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "100");
    await type("Wheat to Alpha", "80");
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "10");
    expect(field(TRANSFER_ROW_WORDS.total("Wheat"))!.value).toBe("10");
    await send();
    expect(wheatSent()).toEqual([
      [A, 5],
      [B, 5],
    ]);
  });

  it("sends a hand-set fraction as whole units instead of failing", async () => {
    await open();
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "10");
    await type("Wheat to Alpha", "1.5");
    await send();
    expect(world.notices.failed).not.toHaveBeenCalled();
    // A landed send is told once, by its own row in Events (then its story), never also by a notice.
    expect(world.notices.success).not.toHaveBeenCalled();
    expect(wheatSent()).toEqual([
      [A, 1],
      [B, 9],
    ]);
  });

  it("drops a hand-set share when its destination's partner goes, and restores it when it returns", async () => {
    await open();
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "100");
    await type("Wheat to Alpha", "80");
    await toggle(B);
    expect(field("Wheat to Alpha")).toBeNull();
    expect(field(TRANSFER_ROW_WORDS.total("Wheat"))!.value).toBe("100");
    await toggle(B);
    expect(field("Wheat to Alpha")!.value).toBe("80");
    expect(field("Wheat to Beta")!.value).toBe("20");
  });

  it("shows and sends no more than the source holds when its balance falls", async () => {
    await open();
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "100");
    await type("Wheat to Alpha", "80");
    await setHeld(50);
    expect(field(TRANSFER_ROW_WORDS.total("Wheat"))!.value).toBe("50");
    await send();
    expect(wheatSent()).toEqual([
      [A, 25],
      [B, 25],
    ]);
  });

  it("keeps Send closed when the donkeys sent and those that carry pass the donkeys held", async () => {
    await open([A]);
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "100");
    await type(`${DONKEYS}: total to send`, "8");
    // 100 kg needs 2 carriers beside the 8 sent: 10 of 10.
    expect(sendButton().disabled).toBe(false);
    await type(`${DONKEYS}: total to send`, "9");
    expect(sendButton().disabled).toBe(true);
    expect(sendButton().textContent).toBe(TRANSFER_WINDOW_WORDS.needsDonkeys("11", "10"));
    expect(redText()).toEqual([]);
  });

  it("opens without an error: the closed Send says what to choose", async () => {
    await open([]);
    expect(redText()).toEqual([]);
    expect(sendButton().textContent).toBe(TRANSFER_WINDOW_WORDS.chooseWhere);
    await toggle(A);
    expect(sendButton().textContent).toBe(TRANSFER_WINDOW_WORDS.chooseWhat);
    expect(sendButton().disabled).toBe(true);
  });
});

describe("the transfer window's send", () => {
  it("sends the refused destination again, and only it", async () => {
    world.answers.set(BigInt(B), "rejected");
    await open();
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "10");
    await send();
    expect(wheatSent()).toEqual([[A, 5]]);
    expect(world.notices.failed).toHaveBeenCalledWith(expect.any(Error), TRANSFER_REFUSED, {
      description: "Nothing reached Beta.",
    });
    // Beta stays chosen alone, with its own 5; Alpha has left the window.
    expect(field("Wheat to Alpha")).toBeNull();
    expect(sendButton().textContent).toMatch(/^Send 1 good · /);
    expect(field(TRANSFER_ROW_WORDS.total("Wheat"))!.value).toBe("5");

    world.answers.set(BigInt(B), "applied");
    await send();
    expect(wheatSent()).toEqual([
      [A, 5],
      [B, 5],
    ]);
  });

  it("prefills the next destination by the owner's rules again once a send has fully landed", async () => {
    // A realm sending to a rift: the rule loads the rift's donkeys.
    world.sides.to = "rift";
    await open([A]);
    const prefilled = field(`${DONKEYS}: total to send`)!.value;
    expect(Number(prefilled)).toBeGreaterThan(0);
    await send();
    expect(world.applied.map(({ to }) => Number(to))).toEqual([A]);
    await toggle(A);
    expect(field(`${DONKEYS}: total to send`)!.value).toBe(prefilled);
  });

  it("treats a send the shard refused as unsent, and sends it again", async () => {
    world.answers.set(BigInt(B), "not-sent");
    await open();
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "10");
    await send();
    world.answers.set(BigInt(B), "applied");
    await send();
    expect(wheatSent()).toEqual([
      [A, 5],
      [B, 5],
    ]);
  });

  it("never sends again by itself a shipment whose outcome is unknown", async () => {
    world.answers.set(BigInt(B), "unknown");
    await open();
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "10");
    await send();
    expect(world.notices.warning).toHaveBeenCalledWith(expect.stringContaining("No answer for Beta"));
    expect(sendButton().textContent).toBe(TRANSFER_WINDOW_WORDS.chooseWhere);
  });

  it("files only the shipments that landed under Automation when Repeat is on", async () => {
    world.answers.set(BigInt(B), "rejected");
    await open();
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "10");
    await act(async () => host.querySelector<HTMLButtonElement>('[role="checkbox"][aria-label="Repeat"]')!.click());
    await send();
    expect(world.scheduled).toHaveBeenCalledTimes(1);
    expect(world.scheduled).toHaveBeenCalledWith(
      expect.objectContaining({
        destinationEntityId: String(A),
        resourceConfigs: [{ resourceId: ResourcesIds.Wheat, amount: 5 }],
      }),
    );
  });
});

describe("a shipment's outcome and the draft shown meanwhile", () => {
  /** Holds every answer until the returned release is called. */
  const holdAnswers = () => {
    let release!: () => void;
    world.hold = new Promise<void>((resolve) => (release = resolve));
    return async () => act(async () => release());
  };
  const pickSource = async (id: number) =>
    act(async () => host.querySelector<HTMLButtonElement>(`[data-pick="Send from:${id}"]`)!.click());

  it("leaves a newly chosen source and its amounts as the player set them", async () => {
    const release = holdAnswers();
    await open([A]);
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "10");
    await send();
    expect(sendButton().disabled).toBe(true);
    await pickSource(B);
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "7");
    await release();
    expect(field(TRANSFER_ROW_WORDS.total("Wheat"))!.value).toBe("7");
    expect(sendButton().textContent).toMatch(/^Send 1 good/);
    expect(host.querySelector('[data-pick="Send to:33"]')).toBeNull();
    expect(wheatSent()).toEqual([[A, 10]]);
  });

  it("leaves amounts and destinations changed while waiting as they are, even when a shipment is refused", async () => {
    world.answers.set(BigInt(B), "rejected");
    const release = holdAnswers();
    await open();
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "10");
    await send();
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "4");
    await toggle(B);
    await release();
    expect(field(TRANSFER_ROW_WORDS.total("Wheat"))!.value).toBe("4");
    expect(field("Wheat to Beta")).toBeNull();
    expect(sendButton().textContent).toMatch(/^Send 1 good · /);
    expect(world.notices.failed).toHaveBeenCalledWith(expect.any(Error), TRANSFER_REFUSED, {
      description: "Nothing reached Beta.",
    });
  });

  it("keeps a late refusal chosen with its goods when the player changed nothing", async () => {
    world.answers.set(BigInt(B), "rejected");
    const release = holdAnswers();
    await open();
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "10");
    await send();
    await release();
    expect(field("Wheat to Alpha")).toBeNull();
    expect(field(TRANSFER_ROW_WORDS.total("Wheat"))!.value).toBe("5");
    world.answers.set(BigInt(B), "applied");
    await send();
    expect(wheatSent()).toEqual([
      [A, 5],
      [B, 5],
    ]);
  });
});

describe("when the window says goods land", () => {
  const KNIGHTS = resourceName(ResourcesIds.Knight, false);
  /** What a Send to row says beside its holding. */
  const note = (id: number) => host.querySelector(`[data-pick="Send to:${id}"]`)!.textContent;

  it("promises the end of the delivery tick the road ends in, not the road's 45 s", async () => {
    // 45 s from 01:37:40 ends at 01:38:25, in the 01:36-01:39 tick: the goods land at 01:39, in 80 s.
    expect(NOW % 180).toBe(100);
    await open([A]);
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "1");
    expect(sendButton().textContent).toBe(
      TRANSFER_WINDOW_WORDS.send("1 good", "", TRANSFER_WINDOW_WORDS.landsIn(2), ""),
    );
    expect(note(A)).toBe(TRANSFER_WINDOW_WORDS.landsIn(2));
  });

  it("times a destination with troops aboard by the troops' road, beside it and on Send alike", async () => {
    world.sides.knights = 10;
    await open([A]);
    await type(`${KNIGHTS}: total to send`, "1");
    // 135 s from 01:37:40 ends at 01:39:55, in the 01:39-01:42 tick: they land at 01:42, in 260 s.
    expect(sendButton().textContent).toBe(
      TRANSFER_WINDOW_WORDS.send("1 good", "", TRANSFER_WINDOW_WORDS.landsIn(5), ""),
    );
    expect(note(A)).toBe(TRANSFER_WINDOW_WORDS.landsIn(5));
    // A holding not chosen says when goods sent there now would land.
    expect(note(B)).toBe(TRANSFER_WINDOW_WORDS.landsIn(2));
  });

  it("keeps a destination and Send on the same delivery tick when the road ends on a tick's last second", async () => {
    // From 01:38:15, 45 s ends exactly at 01:39:00, which the chain files in the 01:39-01:42 tick: it lands at 01:42.
    world.now = NOW + 35;
    await open([A]);
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "1");
    expect(sendButton().textContent).toBe(
      TRANSFER_WINDOW_WORDS.send("1 good", "", TRANSFER_WINDOW_WORDS.landsIn(4), ""),
    );
    expect(note(A)).toBe(TRANSFER_WINDOW_WORDS.landsIn(4));
  });
});

describe("the swap between the two ends", () => {
  it("stays closed, and says why, until one holding is chosen to send to", async () => {
    const swap = () => host.querySelector<HTMLButtonElement>('button[aria-label="Swap from and to"]')!;
    await open([]);
    expect(swap().disabled).toBe(true);
    expect(swap().title).toBe(TRANSFER_WINDOW_WORDS.swapClosed);
    await toggle(A);
    expect(swap().disabled).toBe(false);
    expect(swap().title).toBe(TRANSFER_WINDOW_WORDS.swap);
  });
});

describe("the window's views", () => {
  it("are tabs, Transfer first and open, each showing its own view, and the draft waits behind the others", async () => {
    await open([A]);
    const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Transfer views"] [role="tab"]')];
    const transferPanel = () => host.querySelector('[data-pick="Send to:22"]')!.closest('[role="tabpanel"]')!;
    expect(tabs().map((tab) => tab.textContent)).toEqual([
      TRANSFER,
      TRANSFER_WINDOW_WORDS.arrivals,
      "Automation",
      TRANSFER_WINDOW_WORDS.balances,
    ]);
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
    await type(TRANSFER_ROW_WORDS.total("Wheat"), "7");

    await act(async () => tabs()[3].click());
    expect(host.textContent).toContain("Balances table");
    expect(transferPanel().hasAttribute("hidden")).toBe(true);
    await act(async () => tabs()[1].click());
    expect(host.textContent).toContain("Arrivals list");

    await act(async () => tabs()[0].click());
    expect(transferPanel().hasAttribute("hidden")).toBe(false);
    expect(field(TRANSFER_ROW_WORDS.total("Wheat"))!.value).toBe("7");
  });
});

describe("the goods' order", () => {
  it("is the holding card's: by tier, transport and food before troops", async () => {
    world.sides.knights = 10;
    await open([A]);
    const goods = [...host.querySelectorAll<HTMLInputElement>('input[aria-label$=": total to send"]')].map((input) =>
      input.getAttribute("aria-label")?.replace(": total to send", ""),
    );
    expect(goods).toEqual([
      resourceName(ResourcesIds.Donkey, false),
      "Wheat",
      resourceName(ResourcesIds.Knight, false),
    ]);
  });
});
