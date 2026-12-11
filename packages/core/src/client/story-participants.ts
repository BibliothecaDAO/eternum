/**
 * Who and what a story is about: the players (hex addresses) and the entities (decimal ids) it names, read from an
 * event model's value as Herald stores it. Herald indexes history by these, and the client matches its live stream the
 * same way, so a read filtered by a player or an entity keeps the same stories from either source.
 */
export const STORY_PARTICIPANT_MEMBERS = {
  owners: {
    value: ["owner", "player", "target_owner"],
    sides: ["attacker", "defender"],
    payload: ["owner", "winner", "previous_owner", "new_owner", "from_entity_owner_address", "to_entity_owner_address"],
  },
  entities: {
    value: ["entity_id", "explorer_id", "structure_id", "attacker_id", "defender_id"],
    payload: ["explorer_id", "structure_id", "from_entity_id", "to_entity_id", "bank_id", "mine_id"],
    armies: ["source", "target"],
  },
} as const;

export function storyParticipants(value: Record<string, unknown>): { owners: string[]; entities: string[] } {
  const payload = asRecord(Object.values(asRecord(value.story))[0]);
  const { owners, entities } = STORY_PARTICIPANT_MEMBERS;
  const scalars = (values: unknown[], hex: boolean) => [
    ...new Set(
      values
        .filter((value) => value !== undefined && value !== null)
        .map((value) => BigInt(String(value)))
        .filter((value) => value !== 0n)
        .map((value) => (hex ? `0x${value.toString(16)}` : value.toString())),
    ),
  ];
  return {
    owners: scalars(
      [
        ...owners.value.map((member) => value[member]),
        ...owners.sides.map((side) => asRecord(value[side]).player),
        ...owners.payload.map((member) => payload[member]),
      ],
      true,
    ),
    entities: scalars(
      [
        ...entities.value.map((member) => value[member]),
        ...entities.payload.map((member) => payload[member]),
        ...entities.armies.map((member) => armyEntity(payload[member])),
      ],
      false,
    ),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function armyEntity(value: unknown): unknown {
  const army = asRecord(value);
  return army.Explorer ?? asRecord(army.Guard).structure_id;
}
