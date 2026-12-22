import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes, createECDH, createHash } from "node:crypto";
import { PUBLIC_L2_RPC_URL } from "../../packages/chain/src/endpoints";
import { accountIdentity, newKey, type Keys } from "./chain";
import { apnsKeyOf, pagesSites, root, signInClientsOf, type Inputs, type PagesSite, type Target } from "./settings";
import { evmRpcUrlOf } from "./evm-rpc";
import type { PrivateStore } from "./private-store";
import { command } from "./process";
import { PublicError } from "./errors";
import {
  appleSecretFor,
  appleSignInKeyOf,
  needsNewAppleSecret,
  signAppleSecret,
  type SignedAppleSecret,
} from "./apple-sign-in";
import type { AdminAccess } from "./admin-access";
import { CHAT_OBJECT_CLASSES } from "../../apps/realms/server/chat/chat-objects";

export const workers = [
  { id: "guardian", directory: "apps/guardian", config: "wrangler.jsonc", name: "realms-guardian" },
  { id: "identity", directory: "apps/realms", config: "wrangler.jsonc", name: "realms-identity" },
  { id: "relay", directory: "apps/value-relay", config: "wrangler.jsonc", name: "realms-value-relay" },
  { id: "monitor", directory: "apps/value-relay", config: "monitor.wrangler.jsonc", name: "realms-value-monitor" },
  { id: "launch", directory: "apps/launch-service", config: "wrangler.jsonc", name: "realms-launch" },
  { id: "status", directory: "apps/status-monitor", config: "wrangler.jsonc", name: "realms-status-monitor" },
  { id: "admin", directory: "apps/admin", config: "wrangler.jsonc", name: "realms-admin" },
] as const;
interface WranglerEnvironment {
  name: string;
  r2_buckets?: { binding: string; bucket_name: string }[];
}
const usesEnvironmentBlock = (worker: Worker, target: Target) => worker.id !== "status" || target.statusEnvironment;
const wranglerEnvironment = (worker: Worker, target: Target): WranglerEnvironment => {
  const config = Bun.JSONC.parse(
    readFileSync(resolve(root, worker.directory, worker.config), "utf8"),
  ) as WranglerEnvironment & {
    env?: Record<string, WranglerEnvironment>;
  };
  const environment = usesEnvironmentBlock(worker, target) ? config.env?.[target.worker] : config;
  if (!environment) throw new Error(`${worker.directory}/${worker.config} has no ${target.worker} environment`);
  return environment;
};
export const workerById = (id: Worker["id"]) => workers.find((worker) => worker.id === id)!;
export const workerName = (worker: Worker, target: Target) => wranglerEnvironment(worker, target).name;
const bucketOf = (id: Worker["id"], binding: string, target: Target) => {
  const bucket = wranglerEnvironment(workerById(id), target).r2_buckets?.find((entry) => entry.binding === binding);
  if (!bucket) throw new Error(`The ${id} Worker binds no ${binding} bucket in ${target.worker}`);
  return bucket.bucket_name;
};
export const bucketsOf = (target: Target) => [
  bucketOf("status", "STATUS_BUCKET", target),
  bucketOf("identity", "SHARE_CARDS", target),
];
/** The Workers whose D1 database the deploy creates and migrates, each bound as `DB`. */
export const databaseWorkers = ["identity", "launch", "admin"] as const;
const databaseName = (worker: (typeof databaseWorkers)[number], target: Target) =>
  `${workers.find((entry) => entry.id === worker)!.name}-${target.worker}`;
export type Worker = (typeof workers)[number];
export interface Secrets {
  operator: string;
  auth: string;
  vapidPublic: string;
  vapidPrivate: string;
  guardian?: string;
  deviceGuardian?: string;
  walletReplacement?: string;
  apple?: SignedAppleSecret;
  layerswap?: Partial<Record<keyof typeof LAYERSWAP_RECORDS, string>>;
}

const LAYERSWAP_RECORDS = {
  LAYERSWAP_API_KEY: "layerswap-api-key",
  LAYERSWAP_WEBHOOK_SECRET: "layerswap-webhook-secret",
} as const;
export const WALLET_REPLACEMENT_KEY = "WALLET_GUARDIAN_REPLACEMENT_PRIVATE_KEY";
const KEPT_ONCE_INSTALLED = new Set(["GUARDIAN_PRIVATE_KEY", WALLET_REPLACEMENT_KEY]);
const GUARDIAN_KEYS = {
  GUARDIAN_PRIVATE_KEY: "guardian",
  DEVICE_GUARDIAN_PRIVATE_KEY: "deviceGuardian",
  [WALLET_REPLACEMENT_KEY]: "walletReplacement",
} as const satisfies Record<string, keyof Secrets>;
const ALWAYS_ON_GUARDIAN = ["GUARDIAN_PRIVATE_KEY", "DEVICE_GUARDIAN_PRIVATE_KEY"];
const savedGuardianKeys = (secrets: Secrets | undefined): Record<string, string> =>
  Object.fromEntries(
    Object.entries(GUARDIAN_KEYS).flatMap(([name, field]) => {
      const key = secrets?.[field];
      return key ? [[name, key]] : [];
    }),
  );
export function generateSecrets(guardianExists: boolean): Secrets {
  const vapid = createECDH("prime256v1");
  vapid.generateKeys();
  return {
    operator: randomBytes(32).toString("hex"),
    auth: randomBytes(32).toString("hex"),
    vapidPublic: vapid.getPublicKey().toString("base64url"),
    vapidPrivate: vapid.getPrivateKey().toString("base64url"),
    ...(guardianExists ? {} : { guardian: newKey(), deviceGuardian: newKey() }),
  };
}
/** The admin page's settings from Access, as its Worker reads them; refused until setup has made Access. */
function adminSecrets(secrets: Secrets, access: AdminAccess | undefined): Record<string, string> {
  if (!access?.audience) throw new PublicError("Admin access is not set up yet; run setup with --apply");
  return {
    OPERATOR_TOKEN: secrets.operator,
    ACCESS_TEAM_DOMAIN: access.teamDomain,
    ACCESS_AUD: access.audience,
    ...(access.writers.length ? { ADMIN_WRITERS: access.writers.join(",") } : {}),
  };
}
export function workerSecrets(
  worker: Worker,
  inputs: Inputs,
  secrets: Secrets,
  keys: Keys,
  access: AdminAccess | undefined,
): Record<string, string> {
  switch (worker.id) {
    case "guardian":
      return savedGuardianKeys(secrets);
    case "identity":
      return {
        L2_RPC_URL: inputs.rpc,
        RESEND_API_KEY: inputs.resend,
        BETTER_AUTH_SECRET: secrets.auth,
        OPERATOR_TOKEN: secrets.operator,
        WEB_PUSH_VAPID_PUBLIC_KEY: secrets.vapidPublic,
        WEB_PUSH_VAPID_PRIVATE_KEY: secrets.vapidPrivate,
        ...identityInputSecrets(inputs, secrets),
        ...shopReceiverSecrets(keys),
      };
    case "launch":
      return { LAUNCH_DEPLOYER_PRIVATE_KEY: keys.launcher, OPERATOR_TOKEN: secrets.operator };
    case "relay":
      return {
        L2_RPC_URL: inputs.rpc,
        OPERATOR_TOKEN: secrets.operator,
        SHARD_LEDGER_OPERATOR_PRIVATE_KEY: keys.shardRelay,
        LEDGER_OPERATOR_PRIVATE_KEY: keys.relay,
        LEDGER_OPERATOR_ADDRESS: accountIdentity(keys.relay).address,
        COSIGNER_URL: inputs.cosignerUrl,
        COSIGNER_TOKEN: inputs.cosignerToken,
      };
    case "monitor":
      return {
        L2_RPC_URL: inputs.rpc,
        OPERATOR_TOKEN: secrets.operator,
        PAUSER_PRIVATE_KEY: keys.monitor,
        PAUSER_ACCOUNT_ADDRESS: accountIdentity(keys.monitor).address,
      };
    case "status":
      // Alerts go out through the identity Worker's Resend account, to the address setup recorded.
      return {
        L2_RPC_URL: PUBLIC_L2_RPC_URL,
        RESEND_API_KEY: inputs.resend,
        ...(inputs.alertEmail ? { ALERT_EMAIL: inputs.alertEmail } : {}),
      };
    case "admin":
      return adminSecrets(secrets, access);
  }
}
export const shopReceiverSecrets = (keys: Keys): Record<string, string> =>
  keys.shopReceiver ? { SHOP_RECEIVER_KEY: keys.shopReceiver } : {};

export const identityInputSecrets = (inputs: Inputs, secrets: Secrets): Record<string, string> => ({
  EVM_RPC_URL: evmRpcUrlOf(inputs),
  ...signInClientSecrets(inputs, secrets),
  ...apnsSecrets(inputs),
  ...(inputs.avnuPaymasterApiKey ? { AVNU_PAYMASTER_API_KEY: inputs.avnuPaymasterApiKey } : {}),
  ...(inputs.alertEmail ? { ALERT_EMAIL: inputs.alertEmail } : {}),
  ...secrets.layerswap,
});

const signInClientSecrets = (inputs: Inputs, secrets: Secrets): Record<string, string> => ({
  ...Object.fromEntries(
    signInClientsOf(inputs).flatMap(({ provider, clientId, clientSecret }) => [
      [`${provider.toUpperCase()}_CLIENT_ID`, clientId],
      [`${provider.toUpperCase()}_CLIENT_SECRET`, clientSecret],
    ]),
  ),
  ...appleClientSecrets(inputs, secrets),
});

const appleClientSecrets = (inputs: Inputs, secrets: Secrets): Record<string, string> => {
  const key = appleSignInKeyOf(inputs);
  if (!key) return {};
  const signed = appleSecretFor(key, secrets.apple, nowSeconds());
  if (!signed) throw new PublicError("Apple's sign-in token is not signed for these inputs; run setup with --apply");
  return { APPLE_CLIENT_ID: key.clientId, APPLE_CLIENT_SECRET: signed.secret };
};

const nowSeconds = () => Math.floor(Date.now() / 1000);

export function currentSecrets(store: PrivateStore, inputs: Inputs): Secrets | undefined {
  const secrets = renewedSecrets(store, inputs);
  return secrets && { ...secrets, layerswap: layerswapSecretsOf(store) };
}

const layerswapSecretsOf = (store: PrivateStore): Secrets["layerswap"] =>
  Object.fromEntries(
    Object.entries(LAYERSWAP_RECORDS).flatMap(([name, record]) => {
      const value = store.readText(record)?.trim();
      return value ? [[name, value]] : [];
    }),
  );

function renewedSecrets(store: PrivateStore, inputs: Inputs): Secrets | undefined {
  const secrets = store.read<Secrets>("secrets.json");
  const key = appleSignInKeyOf(inputs);
  if (!secrets || !key || !needsNewAppleSecret(key, secrets.apple, nowSeconds())) return secrets;
  const renewed = { ...secrets, apple: signAppleSecret(key, nowSeconds()) };
  if (store.writable) store.write("secrets.json", renewed);
  return renewed;
}
/** The identity Worker's APNs key, which pushes to the iOS app, when inputs.json holds one (apps/realms server/env.ts). */
const apnsSecrets = (inputs: Inputs): Record<string, string> => {
  const key = apnsKeyOf(inputs);
  return key ? { APNS_TEAM_ID: key.teamId, APNS_KEY_ID: key.keyId, APNS_PRIVATE_KEY: key.privateKey } : {};
};
function cloudflareFamily(path: string) {
  if (/^\/accounts\/[^/]+\/workers\/scripts(?:\/|$)/.test(path)) return "Workers scripts";
  if (/^\/accounts\/[^/]+\/workers\/durable_objects(?:\/|$)/.test(path)) return "Durable Objects";
  if (/^\/accounts\/[^/]+\/d1(?:\/|$)/.test(path)) return "D1";
  if (/^\/accounts\/[^/]+\/r2(?:\/|$)/.test(path)) return "R2 buckets";
  if (/^\/accounts\/[^/]+\/pages(?:\/|$)/.test(path)) return "Pages";
  if (/^\/accounts\/[^/]+\/access(?:\/|$)/.test(path)) return "Access";
  if (/^\/zones\/[^/]+\/dns_records(?:[/?]|$)/.test(path)) return "DNS";
  if (/^\/zones\/[^/]+\/rulesets\/(?:phases\/http_response_compression\/|[^/?]+\/rules)/.test(path))
    return "Response Compression";
  if (/^\/zones\/[^/]+\/rulesets(?:[/?]|$)/.test(path)) return "Cache Rules";
  if (/^\/zones(?:[/?]|$)/.test(path)) return "zone";
  return "accounts";
}
/** Where a listed page sits in its list: by page number, by total, or by a cursor to the next page. */
interface ListPage {
  page?: number;
  total_pages?: number;
  total_count?: number;
  cursor?: string;
}
// Cloudflare's Pages lists refuse a page size over 10 (400, 8000024); one size every list accepts.
const PER_PAGE = 10;
const PAGE_LIMIT = 1000;
const withQuery = (path: string, query: Record<string, string | number>) =>
  `${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}`;
/** Whether a listed page leaves more of its list to read, given how many items have been read so far. */
const listContinues = (info: ListPage | undefined, read: number) =>
  Boolean(info?.cursor) ||
  (info?.page !== undefined && info.total_pages !== undefined && info.page < info.total_pages) ||
  (info?.total_count !== undefined && read < info.total_count);
const itemsOf = (result: unknown) =>
  Array.isArray(result)
    ? result.length
    : Array.isArray((result as { buckets?: unknown[] } | undefined)?.buckets)
      ? (result as { buckets: unknown[] }).buckets.length
      : 0;
async function cloudflareEnvelope<T>(response: Response, path: string): Promise<{ result: T; info?: ListPage }> {
  const body = (await response.json().catch(() => undefined)) as
    | { success?: boolean; result?: T; result_info?: ListPage; errors?: { code?: unknown }[] }
    | undefined;
  if (!response.ok || body?.success !== true) {
    const codes = Array.isArray(body?.errors)
      ? body.errors
          .map((error) => error?.code)
          .filter((code) => typeof code === "number" && Number.isSafeInteger(code) && code >= 0)
      : [];
    throw new PublicError(
      `Cloudflare refused ${cloudflareFamily(path)}: ${response.status}${codes.length ? ` (${codes.join(", ")})` : ""}. Check that the token has this permission and that the product is enabled on the account.`,
      response.status,
      codes.join(",") || "cloudflare_refused",
    );
  }
  return { result: body.result as T, info: body.result_info };
}
async function cloudflareResult<T>(response: Response, path: string): Promise<T> {
  return (await cloudflareEnvelope<T>(response, path)).result;
}
const COMPRESSION_PHASE = "http_response_compression";
type CompressionRule = {
  id?: string;
  description: string;
  expression: string;
  action: string;
  action_parameters?: unknown;
  enabled?: boolean;
};
export const modelCompressionRule = (target: Target): CompressionRule => ({
  description: "Realms client models, brotli or gzip",
  expression: `(http.host eq "${new URL(target.origin).hostname}" and starts_with(http.request.uri.path, "/models/"))`,
  action: "compress_response",
  action_parameters: { algorithms: [{ name: "brotli" }, { name: "gzip" }] },
  enabled: true,
});
const sameRule = (rule: CompressionRule, desired: CompressionRule) =>
  rule.expression === desired.expression &&
  rule.action === desired.action &&
  JSON.stringify(rule.action_parameters) === JSON.stringify(desired.action_parameters) &&
  rule.enabled !== false;
export class Platform {
  constructor(
    readonly target: Target,
    readonly inputs: Inputs,
    readonly store: PrivateStore,
    readonly apply: boolean,
  ) {}
  private account?: string;
  private async request<T>(path: string, method: string, body?: unknown) {
    if (!this.apply && method !== "GET") throw new PublicError("Dry run cannot write Cloudflare");
    const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
      method,
      redirect: "error",
      headers: { Authorization: `Bearer ${this.inputs.cloudflareToken}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return cloudflareEnvelope<T>(response, path);
  }
  /**
   * One Cloudflare result. A list answered only in part is refused: deciding that something is absent from one page
   * of a list would create it twice, so every list is read with `cfList`.
   */
  async cf<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const { result, info } = await this.request<T>(path, method, body);
    if (method === "GET" && listContinues(info, itemsOf(result)))
      throw new PublicError(`Cloudflare listed only part of ${cloudflareFamily(path)}; read it whole`);
    return result;
  }
  /** A whole Cloudflare list, read page by page, by page number or by cursor, until the list says it is done. */
  async cfList<T>(path: string, items: (result: unknown) => T[] = (result) => result as T[]): Promise<T[]> {
    const all: T[] = [];
    let page = 1;
    let cursor: string | undefined;
    for (let read = 0; read < PAGE_LIMIT; read++) {
      const query: Record<string, string | number> = cursor
        ? { per_page: PER_PAGE, cursor }
        : { page, per_page: PER_PAGE };
      const { result, info } = await this.request<unknown>(withQuery(path, query), "GET");
      const batch = items(result);
      all.push(...batch);
      if (!listContinues(info, all.length) || batch.length === 0) return all;
      cursor = info?.cursor || undefined;
      page += 1;
    }
    throw new PublicError(`Cloudflare listed more than ${PAGE_LIMIT} pages of ${cloudflareFamily(path)}`);
  }
  async accountId() {
    if (this.account) return this.account;
    const accounts = await this.cfList<{ id: string }>("/accounts");
    if (accounts.length !== 1) throw new PublicError("Scope the Cloudflare token to exactly one account");
    return (this.account = accounts[0]!.id);
  }
  async deployedVersion(worker: Worker) {
    const name = workerName(worker, this.target);
    if (!(await this.scripts()).some((script) => script.id === name)) return undefined;
    // Cloudflare lists a script's deployments newest first, ten a page; the first is the one serving.
    const deployments = await this.cfList<{ versions: { version_id: string; percentage: number }[] }>(
      `/accounts/${await this.accountId()}/workers/scripts/${name}/deployments`,
      (result) => (result as { deployments: { versions: { version_id: string; percentage: number }[] }[] }).deployments,
    );
    const versions = deployments[0]?.versions;
    if (versions?.length !== 1 || versions[0]?.percentage !== 100) return undefined;
    const version = await this.cf<{ annotations?: Record<string, string> }>(
      `/accounts/${await this.accountId()}/workers/scripts/${name}/versions/${versions[0].version_id}`,
    );
    return { id: versions[0].version_id, revision: version.annotations?.["workers/tag"] };
  }
  async deployedRevision(worker: Worker) {
    return (await this.deployedVersion(worker))?.revision;
  }
  async cloudflareEnvironment() {
    return {
      CLOUDFLARE_API_TOKEN: this.inputs.cloudflareToken,
      CLOUDFLARE_ACCOUNT_ID: await this.accountId(),
      WRANGLER_LOG_PATH: "/dev/null",
      XDG_CONFIG_HOME: this.store.directory,
    };
  }
  /** R2 lists its buckets inside the result, and pages them by cursor. */
  private buckets(account: string) {
    return this.cfList<{ name: string }>(`/accounts/${account}/r2/buckets`, (result) => {
      const buckets = (result as { buckets?: { name: string }[] } | undefined)?.buckets;
      if (!Array.isArray(buckets)) throw new PublicError("Cloudflare answered R2 buckets without a bucket list");
      return buckets;
    });
  }
  /**
   * Every chat object the identity Worker holds that has stored data, by class. Both namespaces exist once the Worker
   * is deployed, so a missing one is refused rather than read as no chat.
   */
  async chatObjects() {
    const account = await this.accountId();
    const script = workerName(workerById("identity"), this.target);
    const namespaces = await this.cfList<{ id: string; script: string; class: string }>(
      `/accounts/${account}/workers/durable_objects/namespaces`,
    );
    return Promise.all(
      CHAT_OBJECT_CLASSES.map(async (className) => {
        const namespace = namespaces.find((entry) => entry.script === script && entry.class === className);
        if (!namespace)
          throw new PublicError(`${script} has no ${className} namespace; deploy the identity Worker first`);
        const objects = await this.cfList<{ id: string; hasStoredData: boolean }>(
          `/accounts/${account}/workers/durable_objects/namespaces/${namespace.id}/objects`,
        );
        return { className, ids: objects.filter((object) => object.hasStoredData).map((object) => object.id) };
      }),
    );
  }
  async scripts() {
    return this.cf<{ id: string }[]>(`/accounts/${await this.accountId()}/workers/scripts`);
  }
  async secretNames(worker: Worker) {
    const name = workerName(worker, this.target);
    if (!(await this.scripts()).some((script) => script.id === name)) return [];
    const secrets = await this.cf<{ name: string }[]>(
      `/accounts/${await this.accountId()}/workers/scripts/${name}/secrets`,
    );
    return secrets.map((secret) => secret.name);
  }
  async guardianKeysPresent() {
    const names = await this.secretNames(workers.find((worker) => worker.id === "guardian")!);
    const saved = Object.keys(savedGuardianKeys(this.store.read<Secrets>("secrets.json")));
    return [...ALWAYS_ON_GUARDIAN, ...saved].every((key) => names.includes(key));
  }
  async wrangler(worker: Worker, args: string[], input?: string) {
    if (!this.apply) throw new PublicError("Dry run cannot invoke wrangler");
    return command({
      argv: [
        "pnpm",
        "exec",
        "wrangler",
        ...args,
        "--config",
        worker.config,
        ...(usesEnvironmentBlock(worker, this.target) ? ["--env", this.target.worker] : []),
      ],
      cwd: resolve(root, worker.directory),
      input,
      env: {
        ...(await this.cloudflareEnvironment()),
      },
    });
  }
  async bootstrapWorkers() {
    if (!this.apply) throw new PublicError("Dry run cannot create Workers");
    const existing = new Set((await this.scripts()).map((script) => script.id));
    // Empty entrypoints break the first-install binding cycle. No routes or secrets are attached here.
    const module = `import { WorkerEntrypoint } from 'cloudflare:workers';
export default {fetch(){return new Response('Deployment pending',{status:503})}};
export class ValueIdentity extends WorkerEntrypoint {}
export class ChatModeration extends WorkerEntrypoint {}
export class ValueLaunch extends WorkerEntrypoint {}
export class ValueOperator extends WorkerEntrypoint {}
export class RosterMonitor extends WorkerEntrypoint {}
export class RelayDiagnostics extends WorkerEntrypoint {}`;
    for (const worker of workers) {
      const name = workerName(worker, this.target);
      if (existing.has(name)) continue;
      const data = new FormData();
      data.append("metadata", JSON.stringify({ main_module: "bootstrap.js", compatibility_date: "2026-09-15" }));
      data.append("bootstrap.js", new Blob([module], { type: "application/javascript+module" }), "bootstrap.js");
      const path = `/accounts/${await this.accountId()}/workers/scripts/${name}`;
      const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
        method: "PUT",
        redirect: "error",
        headers: { Authorization: `Bearer ${this.inputs.cloudflareToken}` },
        body: data,
      });
      await cloudflareResult(response, path);
    }
  }
  private fingerprints(values: Record<string, string>) {
    return Object.fromEntries(
      Object.entries(values).map(([name, value]) => [name, createHash("sha256").update(value).digest("hex")]),
    );
  }
  async secretsPresent(worker: Worker, desired: Record<string, string>) {
    const existing = new Set(await this.secretNames(worker));
    const sent = this.store.read<Record<string, string>>(`uploaded-${worker.id}.json`) ?? {};
    return Object.entries(this.fingerprints(desired)).every(
      ([name, digest]) => existing.has(name) && (KEPT_ONCE_INSTALLED.has(name) || sent[name] === digest),
    );
  }
  async installSecrets(worker: Worker, desired: Record<string, string>) {
    if (!this.apply) throw new PublicError("Dry run cannot write Worker secrets");
    const existing = new Set(await this.secretNames(worker));
    const sent = this.store.read<Record<string, string>>(`uploaded-${worker.id}.json`) ?? {};
    const fingerprints = this.fingerprints(desired);
    const missing = Object.fromEntries(
      Object.entries(desired).filter(([name]) => {
        if (KEPT_ONCE_INSTALLED.has(name) && existing.has(name)) return false;
        return !existing.has(name) || sent[name] !== fingerprints[name];
      }),
    );
    if (Object.keys(missing).length) {
      await this.wrangler(worker, ["secret", "bulk"], JSON.stringify(missing));
      this.store.write(`uploaded-${worker.id}.json`, { ...sent, ...this.fingerprints(missing) });
    }
  }
  private async readResources() {
    const id = await this.accountId();
    const [databases, pages, buckets, zones] = await Promise.all([
      this.cfList<{ name: string }>(`/accounts/${id}/d1/database`),
      this.cfList<{ name: string }>(`/accounts/${id}/pages/projects`),
      this.buckets(id),
      this.cfList<{ id: string }>(`/zones?name=${this.target.zone}`),
      this.scripts(),
    ]);
    return { id, databases, pages, buckets, zones };
  }
  async checkAccess() {
    const { zones } = await this.readResources();
    if (zones.length !== 1)
      throw new PublicError("Cloudflare zone unavailable; check Zone read permission for the environment’s zone.");
    await this.cfList(`/zones/${zones[0]!.id}/rulesets`);
  }
  async resourcesPresent() {
    const { id, databases, pages, buckets, zones } = await this.readResources();
    const baseReady =
      databaseWorkers.every((worker) => databases.some((db) => db.name === databaseName(worker, this.target))) &&
      pagesSites(this.target).every((site) => pages.some((page) => page.name === site.pages)) &&
      bucketsOf(this.target).every((name) => buckets.some((bucket) => bucket.name === name));
    if (!baseReady) return false;
    if (zones.length !== 1) throw new PublicError("Cloudflare zone unavailable");
    for (const site of pagesSites(this.target)) if (!(await this.sitePresent(id, zones[0]!.id, site))) return false;
    return (await this.compressionState(zones[0]!.id)).current;
  }
  async prepareResources() {
    if (!this.apply) throw new PublicError("Dry run cannot create deployment resources");
    const id = await this.accountId();
    const databases = await this.cfList<{ name: string }>(`/accounts/${id}/d1/database`);
    for (const worker of databaseWorkers)
      if (!databases.some((db) => db.name === databaseName(worker, this.target)))
        await this.cf(`/accounts/${id}/d1/database`, "POST", { name: databaseName(worker, this.target) });
    const buckets = await this.buckets(id);
    for (const name of bucketsOf(this.target))
      if (!buckets.some((bucket) => bucket.name === name))
        await this.cf(`/accounts/${id}/r2/buckets`, "POST", { name });
    const zones = await this.cfList<{ id: string }>(`/zones?name=${this.target.zone}`);
    if (zones.length !== 1) throw new PublicError("Cloudflare zone is not available to this token");
    for (const site of pagesSites(this.target)) await this.prepareSite(id, zones[0]!.id, site);
    await this.prepareModelCompression(zones[0]!.id);
  }
  private async compressionState(zone: string) {
    const desired = modelCompressionRule(this.target);
    const rulesets = await this.cfList<{ id: string; kind: string; phase: string }>(`/zones/${zone}/rulesets`);
    const ruleset = rulesets.find((entry) => entry.kind === "zone" && entry.phase === COMPRESSION_PHASE);
    const rules = ruleset
      ? ((
          await this.cf<{ rules?: CompressionRule[] }>(`/zones/${zone}/rulesets/phases/${COMPRESSION_PHASE}/entrypoint`)
        ).rules ?? [])
      : [];
    const existing = rules.find((rule) => rule.description === desired.description);
    return { desired, ruleset, existing, current: existing !== undefined && sameRule(existing, desired) };
  }
  private async prepareModelCompression(zone: string) {
    const { desired, ruleset, existing, current } = await this.compressionState(zone);
    if (current) return;
    if (!ruleset)
      await this.cf(`/zones/${zone}/rulesets/phases/${COMPRESSION_PHASE}/entrypoint`, "PUT", { rules: [desired] });
    else if (existing?.id)
      await this.cf(`/zones/${zone}/rulesets/${ruleset.id}/rules/${existing.id}`, "PATCH", desired);
    else await this.cf(`/zones/${zone}/rulesets/${ruleset.id}/rules`, "POST", desired);
  }
  /** A site is served once its project carries its hostname and the zone points that hostname at the project. */
  private async sitePresent(account: string, zone: string, site: PagesSite) {
    const hostname = new URL(site.origin).hostname;
    const domains = await this.cfList<{ name: string }>(`/accounts/${account}/pages/projects/${site.pages}/domains`);
    if (!domains.some((domain) => domain.name === hostname)) return false;
    const records = await this.cfList<{ type: string; content: string }>(`/zones/${zone}/dns_records?name=${hostname}`);
    const target = await this.pagesSubdomain(account, site);
    return records.some((record) => record.type === "CNAME" && record.content === target);
  }
  /** Create what a site lacks: its project, its hostname on the project, and the zone's record for that hostname. */
  private async prepareSite(account: string, zone: string, site: PagesSite) {
    const projects = await this.cfList<{ name: string }>(`/accounts/${account}/pages/projects`);
    if (!projects.some((project) => project.name === site.pages))
      await this.cf(`/accounts/${account}/pages/projects`, "POST", { name: site.pages, production_branch: "main" });
    const hostname = new URL(site.origin).hostname;
    const domains = await this.cfList<{ name: string }>(`/accounts/${account}/pages/projects/${site.pages}/domains`);
    if (!domains.some((domain) => domain.name === hostname))
      await this.cf(`/accounts/${account}/pages/projects/${site.pages}/domains`, "POST", { name: hostname });
    const target = await this.pagesSubdomain(account, site);
    const records = await this.cfList<{ type: string; content: string }>(`/zones/${zone}/dns_records?name=${hostname}`);
    if (!records.length)
      await this.cf(`/zones/${zone}/dns_records`, "POST", {
        type: "CNAME",
        name: hostname,
        content: target,
        proxied: true,
      });
    else if (!records.some((record) => record.type === "CNAME" && record.content === target))
      throw new PublicError(`Existing DNS for ${hostname} differs; it was not overwritten`);
  }
  /** The project's own pages.dev host: Cloudflare adds a suffix to a name another account already holds. */
  private async pagesSubdomain(account: string, site: PagesSite) {
    return (await this.cf<{ subdomain: string }>(`/accounts/${account}/pages/projects/${site.pages}`)).subdomain;
  }
}
