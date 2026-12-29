import { ActionRefusedError, BuildingType } from "@bibliothecadao/types";
import { afterEach, expect, it, vi } from "vitest";
import { type Angler, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { realmBoard } from "@/ui/features/frontier/build/build-fixture";
import { FishingLine } from "./fishing-line";

const key = (down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code: "Space" }));
const tap = () => {
  key(true);
  key(false);
};
let leave: () => void;
afterEach(() => {
  leave();
  vi.restoreAllMocks();
  setBlockTimestampSource(null);
});

function jetty(waiting = false, species = 1) {
  const { store, realm } = realmBoard();
  let time = 0;
  setBlockTimestampSource(() => 100 + Math.floor(time / 1000));
  vi.spyOn(performance, "now").mockImplementation(() => time);
  vi.spyOn(Math, "random").mockReturnValue(0);
  const orders = {
    catch_fish: vi.fn(async () =>
      store.applyFacts([
        {
          model: "FishLine",
          key: "0x99",
          value: {
            game_id: 1,
            entity_id: "7",
            caught_at: String(100 + Math.floor(time / 1000)),
            fish: species,
            kinds: 1 << (species - 1),
            waiting,
          },
        },
      ] as never),
    ),
    keep_fish: vi.fn(async () => {}),
  };
  const angler = { store, realm, orders, signer: {} } as unknown as Angler;
  const line = new FishingLine(angler, { col: 11, row: 10, category: BuildingType.Pond }, vi.fn(), vi.fn());
  leave = line.mount();
  const after = (ms: number) => line.step((time += ms)).phase;
  return { after, line, orders };
}

it("retracts a short cast on an early tap and lets an unhooked fish escape", () => {
  const { after, orders } = jetty();
  tap();
  expect(after(100)).toEqual({ kind: "waiting", reach: 0 });
  tap();
  expect(after(0).kind).toBe("missed");
  expect(after(700).kind).toBe("ready");
  key(true);
  expect(after(1400)).toEqual({ kind: "aiming", reach: 1 });
  key(false);
  expect(after(2000)).toEqual({ kind: "nibble", reach: 1 });
  expect(after(900).kind).toBe("bite");
  expect(after(950).kind).toBe("missed");
  expect(orders.catch_fish).not.toHaveBeenCalled();
});

it("keeps a small fish without another press and stretches the next wait to the realm clock", async () => {
  const { after, line, orders } = jetty();
  tap();
  after(2000);
  after(900);
  tap();
  await vi.waitFor(() => expect(line.phase.kind).toBe("landed"));
  expect(line.fresh).toBe(true);
  expect(after(1500).kind).toBe("kept");
  expect(after(700).kind).toBe("ready");
  tap();
  expect(after(11000).kind).toBe("nibble");
  expect(after(900).kind).toBe("bite");
  expect(orders.catch_fish).toHaveBeenCalledTimes(1);
  expect(orders.keep_fish).not.toHaveBeenCalled();
});

it("draws two tugs and at a full Pond sends only the chosen swap", async () => {
  const { after, line, orders } = jetty(true, 7);
  tap();
  after(2000);
  after(900);
  tap();
  await vi.waitFor(() => expect(line.phase.kind).toBe("tug"));
  for (let i = 0; i < 2; i++) {
    expect(after(0)).toMatchObject({ kind: "tug", ring: "red" });
    key(false);
    expect(after(1400)).toMatchObject({ kind: "tug", ring: "green" });
    key(true);
    after(400);
    key(false);
    expect(after(1200)).toMatchObject({ kind: "tug", ring: "green" });
    key(true);
    after(1600);
  }
  expect(after(5000).kind).toBe("landed");
  expect(orders.keep_fish).not.toHaveBeenCalled();
  await line.swap({ col: 12, row: 10 }, 2);
  expect(orders.keep_fish).toHaveBeenCalledWith(expect.objectContaining({ pond: { col: 12, row: 10 }, room: 2 }));
  expect(after(0).kind).toBe("kept");
});

it("lets a full Pond release the fish without a swap", async () => {
  const { after, line, orders } = jetty(true);
  tap();
  after(2000);
  after(900);
  tap();
  await vi.waitFor(() => expect(line.phase.kind).toBe("landed"));
  line.finish(false);
  expect(after(0).kind).toBe("released");
  expect(after(700).kind).toBe("ready");
  expect(orders.keep_fish).not.toHaveBeenCalled();
});

it("keeps a touch on the line from clicking a catch choice when the finger lifts", () => {
  jetty();
  const touch = () => new Event("touchstart", { bubbles: true, cancelable: true });
  expect(window.dispatchEvent(touch())).toBe(false);
  const button = document.createElement("button");
  document.body.append(button);
  try {
    expect(button.dispatchEvent(touch())).toBe(true);
  } finally {
    button.remove();
  }
});

it("leaves a drag inside the book to the kit without casting or interrupting a wait", () => {
  const { line } = jetty();
  const book = document.createElement("section");
  book.dataset.jettyList = "";
  const entry = book.appendChild(document.createElement("span"));
  document.body.append(book);
  const drag = vi.fn();
  entry.addEventListener("pointerdown", drag);
  const start = () => entry.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  try {
    start();
    expect(line.phase.kind).toBe("ready");
    tap();
    start();
    expect(line.phase.kind).toBe("waiting");
    expect(drag).toHaveBeenCalledTimes(2);
  } finally {
    book.remove();
  }
});

it("keeps a refused cast as news and clears it on the next attempt", async () => {
  const { after, line, orders } = jetty();
  const reason = "Pond closed";
  orders.catch_fish.mockRejectedValueOnce(new ActionRefusedError(reason));
  tap();
  after(2000);
  after(900);
  tap();
  await vi.waitFor(() => expect(line.failure).toEqual({ refused: true, reason }));
  expect(line.phase.kind).toBe("ready");
  tap();
  expect(line.failure).toBeUndefined();
  expect(line.phase.kind).toBe("waiting");
});

it("leaves Space on a focused kit button to the button", () => {
  const { line } = jetty();
  const button = document.body.appendChild(document.createElement("button"));
  try {
    button.focus();
    expect(button.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", bubbles: true, cancelable: true }))).toBe(
      true,
    );
    expect(line.phase.kind).toBe("ready");
  } finally {
    button.remove();
  }
});
