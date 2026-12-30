import type { ID, ResourcesIds } from "@bibliothecadao/types";

import { type ActionClient, requireSigner } from "./signer";

export interface OrderTroopsInput {
  structureId: ID;
  troop: ResourcesIds;
  batches: number;
}

export type OrderTroopsResult = Awaited<
  ReturnType<ActionClient["setup"]["systemCalls"]["burn_resource_for_resource_production"]>
>;

export const orderTroops = async (
  client: ActionClient,
  { structureId, troop, batches }: OrderTroopsInput,
): Promise<OrderTroopsResult> =>
  client.setup.systemCalls.burn_resource_for_resource_production({
    signer: requireSigner(client),
    from_entity_id: structureId,
    produced_resource_types: [troop],
    production_cycles: [batches],
  });
