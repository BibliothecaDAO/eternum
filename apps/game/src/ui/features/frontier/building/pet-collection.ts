import {
  entityHomeNamespace,
  mapDay,
  readExpeditionRules,
  readRealmBoard,
  veilBossOfDay,
  VEIL_BOSS_KINDS,
  wasFreed,
  type ExpeditionRules,
} from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { PET_KINDS, petHaunts, VEIL_BOSSES } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

const say = words.clearing;
type Realm = NativeRows["Structure"];

export function collectionCount(freed: bigint) {
  return say.count(PET_KINDS.filter((_, index) => wasFreed(freed, index + 1)).length, PET_KINDS.length);
}

export const readCollectionCount = (store: NativeFactStore, { game_id, entity_id }: Realm) =>
  collectionCount(store.get("PetsFreed", { game_id, entity_id })?.kinds ?? 0n);

export function collectionPets(store: NativeFactStore, realm: Realm) {
  const keys = { game_id: realm.game_id, entity_id: realm.entity_id };
  const freed = store.get("PetsFreed", keys)?.kinds ?? 0n;
  const { pets } = readRealmBoard(store, realm);
  const rules = store.require("PetRules", { game_id: realm.game_id });
  return PET_KINDS.map((beast, index) => {
    const kind = index + 1;
    const pet = pets.find((p) => p.kind === kind);
    const strength = rules.kind_strengths_bps[index];
    if (strength === undefined) throw new Error(`Missing strength for pet ${kind}`);
    return {
      kind,
      id: pet?.id ?? 0n,
      looks: pet?.looks ?? 0n,
      freed: wasFreed(freed, kind),
      strength,
      model: beast.model,
      name: beast.name,
      family: "family" in beast ? say.family(beast.family) : beast.name,
    };
  });
}

export type CollectionPet = ReturnType<typeof collectionPets>[number];

export function petHint(store: NativeFactStore, realm: Realm, pet: CollectionPet, now: number) {
  if (pet.freed) return say.freed;
  return petHaunts(pet.kind, (ring) => store.require("RingRules", { game_id: realm.game_id, layer: 0, ring }).discovery)
    .map((h) => {
      if (h.layer !== 1) return say.rings(h.layer === 2, h.rings);
      const calendar = readExpeditionRules(store, realm.game_id);
      if (!calendar) throw new Error("Missing calendar for the Veil");
      const day = nextVeilDay(calendar, entityHomeNamespace(realm.entity_id), pet.model, now);
      return day === undefined ? say.ended : say.next(pet.name, day);
    })
    .join(" / ");
}

function nextVeilDay(calendar: ExpeditionRules, region: number, model: CollectionPet["model"], now: number) {
  if (now >= calendar.endAt) return;
  const last = mapDay(calendar, calendar.endAt - 1)!.index;
  const first = mapDay(calendar, Math.max(calendar.startMainAt, now))!.index;
  for (let day = first; day <= last && day < first + VEIL_BOSS_KINDS.length; day++)
    if (VEIL_BOSSES[veilBossOfDay(calendar.seed, region, day)].model === model) return day + 1;
}
