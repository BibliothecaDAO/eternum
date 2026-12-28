import type { CatchFishProps, HexPosition, SystemCalls } from "@bibliothecadao/types";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore } from "../client/native-fact-store";
import { type CaughtFish, pondWithRoom, readPlaceRules, readRealmBoard, unpackFish } from "./realm-places";

type Realm = Pick<NativeRows["Structure"], "game_id" | "entity_id" | "base">;

export interface Angler {
  store: NativeFactStore;
  orders: { [Order in "catch_fish" | "keep_fish"]: (...order: Parameters<SystemCalls[Order]>) => Promise<unknown> };
  signer: CatchFishProps["signer"];
  realm: Realm;
}

const lineOf = ({ store, realm }: Pick<Angler, "store" | "realm">) =>
  store.get("FishLine", { game_id: realm.game_id, entity_id: realm.entity_id });

export const waitingCatch = (angler: Pick<Angler, "store" | "realm">): CaughtFish | undefined => {
  const line = lineOf(angler);
  return line?.waiting ? unpackFish(line.fish) : undefined;
};

export const caughtSpecies = (angler: Pick<Angler, "store" | "realm">): number => lineOf(angler)?.kinds ?? 0;

export const secondsBeforeBite = (angler: Pick<Angler, "store" | "realm">, chainNow: number): number => {
  const line = lineOf(angler);
  if (!line) return 0;
  const { wait_seconds } = angler.store.require("FishRules", { game_id: angler.realm.game_id });
  return Math.max(0, Number(line.caught_at) + wait_seconds - chainNow);
};

export const catchFish = async (angler: Angler, pond: HexPosition): Promise<CaughtFish> => {
  const { store, realm, signer, orders } = angler;
  const { col, row } = pondWithRoom(readPlaceRules(store, realm.game_id), readRealmBoard(store, realm), pond) ?? pond;
  const landed = nextCatch(angler);
  try {
    await orders.catch_fish({ signer, entity_id: realm.entity_id, pond: { col, row } });
    return unpackFish((await landed.line).fish);
  } finally {
    landed.stop();
  }
};

export const keepFish = async (
  { orders, signer, realm }: Angler,
  { col, row }: HexPosition,
  room: number,
): Promise<void> => {
  await orders.keep_fish({ signer, entity_id: realm.entity_id, pond: { col, row }, room });
};

const nextCatch = (angler: Angler): { line: Promise<NativeRows["FishLine"]>; stop: () => void } => {
  const before = lineOf(angler)?.caught_at;
  let stop = () => {};
  const line = new Promise<NativeRows["FishLine"]>((resolve) => {
    stop = angler.store.subscribe(() => {
      const now = lineOf(angler);
      if (now && now.caught_at !== before) resolve(now);
    });
  });
  return { line, stop };
};
