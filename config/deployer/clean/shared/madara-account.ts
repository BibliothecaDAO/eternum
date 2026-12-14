import {
  Account,
  legacyDeployer,
  type AccountInvocations,
  type AccountInvocationsFactoryDetails,
  type EstimateFeeBulk,
  type Invocations,
  type ResourceBoundsBN,
  type RpcProvider,
  type UniversalDetails,
} from "starknet";

const GAS_KINDS = ["l1_gas", "l1_data_gas", "l2_gas"] as const;

class ZeroPriceAccount extends Account {
  override async estimateFeeBulk(invocations: Invocations, details?: UniversalDetails): Promise<EstimateFeeBulk> {
    const estimates = await super.estimateFeeBulk(invocations, details);
    return estimates.map((estimate) => ({ ...estimate, resourceBounds: withZeroPrices(estimate.resourceBounds) }));
  }

  override accountInvocationsFactory(
    invocations: never,
    details: AccountInvocationsFactoryDetails,
  ): Promise<AccountInvocations & never> {
    refuseGasPrice(details.resourceBounds);
    return super.accountInvocationsFactory(invocations, details) as Promise<never>;
  }
}

function withZeroPrices(bounds: ResourceBoundsBN): ResourceBoundsBN {
  const [l1_gas, l1_data_gas, l2_gas] = GAS_KINDS.map((kind) => ({ ...bounds[kind], max_price_per_unit: 0n }));
  return { l1_gas: l1_gas!, l1_data_gas: l1_data_gas!, l2_gas: l2_gas! };
}

function refuseGasPrice(bounds: ResourceBoundsBN | undefined) {
  if (bounds && GAS_KINDS.some((kind) => BigInt(bounds[kind].max_price_per_unit) !== 0n))
    throw new Error("Every gas price on the game chain is zero");
}

export function createMadaraAccount(provider: RpcProvider, address: string, signer: string): Account {
  // The lab genesis contains the original UDC, not Starknet.js's newer default.
  return new ZeroPriceAccount({ provider, address, signer, deployer: legacyDeployer });
}
