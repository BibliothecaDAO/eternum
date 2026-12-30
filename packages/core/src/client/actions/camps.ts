import type { ID } from "@bibliothecadao/types";

import { type ActionClient, requireSigner } from "./signer";

export interface SettleCampInput {
  campId: ID;
}

export const countPoints = (client: ActionClient) =>
  client.setup.systemCalls.count_points({ signer: requireSigner(client) });

export const settleCamp = (client: ActionClient, { campId }: SettleCampInput) =>
  client.setup.systemCalls.settle_camp({ signer: requireSigner(client), structure_id: campId });
