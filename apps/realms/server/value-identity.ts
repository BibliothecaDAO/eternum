import { listedAccountChain } from "./account-chain";
import { directoryShard } from "./directory";
import { recordPayDecision, matchesPayDecision } from "./pay-decisions";
import { createIdentityAuth } from "./auth";
import { WorkerEntrypoint } from "cloudflare:workers";
import { normalizeStarknetAddress, type LedgerPayDecision } from "@realms-world/identity";
import { playerAccountOn } from "@realms-world/identity/account";
import { decodeIdentityEnv, type IdentityEnv } from "./env";
import { encodeChainName, environmentL2 } from "@realms-world/chain";
import { identityL2Configuration } from "./l2";
import { heldRealms, holdsRealm } from "./realm-holdings";
import { realmsIdsOfAccounts } from "./realms-accounts";
import { linkedWalletsOfAccounts, readLinkedWallet } from "./linked-wallet";

/** Only a service binding exposes these reads; they have no public HTTP route. */
export class ValueIdentity extends WorkerEntrypoint<IdentityEnv> {
  shard() {
    return directoryShard(this.env.DB);
  }
  l2ChainId() {
    return encodeChainName(identityL2Configuration(this.env).chainId);
  }
  override fetch() {
    return new Response(null, { status: 404 });
  }
  /** The relay posted results: the ratings changed, so the rating reader drops what it kept. */
  ratingsChanged() {
    return this.env.RATING_READER.get(
      this.env.RATING_READER.idFromName(environmentL2(this.env.ENVIRONMENT).chain),
    ).ratingsChanged();
  }
  holdsRealm(wallet: string, realmId: number) {
    return holdsRealm(decodeIdentityEnv(this.env as unknown as Record<string, unknown>), wallet, realmId);
  }
  /** The Realms `wallet` holds, each with the Realm index's map of it. */
  heldRealmsWithMaps(wallet: string) {
    return heldRealms(decodeIdentityEnv(this.env as unknown as Record<string, unknown>), wallet);
  }
  async recordPayDecisions(decisions: LedgerPayDecision[]) {
    for (const decision of decisions) await recordPayDecision(this.env.DB, decision);
  }
  matchesPayDecision(decision: LedgerPayDecision) {
    return matchesPayDecision(this.env.DB, decision);
  }

  async linkedWallet(realmsId: string) {
    return (await readLinkedWallet(this.env.DB, realmsId))?.address ?? null;
  }
  payoutWallets(accounts: string[]) {
    return linkedWalletsOfAccounts(this.env.DB, accounts);
  }
  async realmsIdForAccount(account: string): Promise<string | null> {
    return (await realmsIdsOfAccounts(this.env.DB, [account])).get(normalizeStarknetAddress(account)) ?? null;
  }
  async accountForRealmsId(realmsId: string): Promise<string | null> {
    const user = await this.env.DB.prepare('SELECT "realmsId" FROM "user" WHERE "realmsId" = ? AND "emailVerified" = 1')
      .bind(realmsId)
      .first<{ realmsId: string }>();
    const chain = user && (await listedAccountChain(this.env));
    return chain ? playerAccountOn(chain, user.realmsId) : null;
  }
  async authenticate(cookie: string): Promise<{ realmsId: string } | null> {
    const session = await createIdentityAuth(this.env).api.getSession({ headers: new Headers({ cookie }) });
    if (!session || session.user.emailVerified !== true || !session.user.realmsId) return null;
    return { realmsId: session.user.realmsId };
  }
}
