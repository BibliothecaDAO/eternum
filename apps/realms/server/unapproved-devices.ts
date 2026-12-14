import { normalizeStarknetAddress as canonicalFelt } from "@realms-world/identity";
import { isPermanentChain } from "@realms-world/identity/account";
import { Effect, Schema } from "effect";

import {
  DeviceCounter,
  DeviceRequestError,
  Felt,
  listedChainOf,
  removeDeviceOnShard,
  signDeviceChange,
  type DeviceChangeDependencies,
} from "./devices";
import { json } from "./http";

const DEVICES_PER_REQUEST = 500;

const Device = Schema.Struct({ account: Felt, deviceKey: Felt });
type Device = typeof Device.Type;

const DeviceList = Schema.Struct({
  chainId: Felt,
  devices: Schema.Array(Device).pipe(Schema.check(Schema.isMaxLength(DEVICES_PER_REQUEST))),
});

const DeviceToRemove = Schema.Struct({ chainId: Felt, account: Felt, deviceKey: Felt, counter: DeviceCounter });

type Dependencies = Omit<DeviceChangeDependencies, "auth" | "allowsChange">;

export const handleUnapprovedDevices = (request: Request, { db, guardian }: Dependencies) =>
  answer(
    Effect.gen(function* () {
      const { chainId, devices } = yield* readBody(request, DeviceList);
      yield* requireListedPermanentChain(db, guardian, chainId);
      return { unapproved: yield* unapprovedAmong(db, devices) };
    }),
  );

export const handleUnapprovedDeviceRemoval = (request: Request, { db, guardian, relay }: Dependencies) =>
  answer(
    Effect.gen(function* () {
      const device = yield* readBody(request, DeviceToRemove);
      yield* requireListedPermanentChain(db, guardian, device.chainId);
      if ((yield* unapprovedAmong(db, [device])).length === 0)
        return yield* new DeviceRequestError({ code: "device_approved", status: 409 });
      const change = { ...device, action: "REVOKE" as const };
      yield* removeDeviceOnShard(relay, change, yield* signDeviceChange(db, guardian, change));
      return { removed: device.deviceKey };
    }),
  );

const answer = <Body>(operation: Effect.Effect<Body, DeviceRequestError>): Promise<Response> =>
  Effect.runPromise(
    operation.pipe(
      Effect.map((body) => json(body)),
      Effect.catchTag("DeviceRequestError", (error) => Effect.succeed(json({ error: error.code }, error.status))),
    ),
  );

const readBody = <Body>(request: Request, body: Schema.Decoder<Body>) =>
  Effect.tryPromise({ try: () => request.json(), catch: () => undefined }).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(body)),
    Effect.mapError(() => new DeviceRequestError({ code: "invalid_devices", status: 400 })),
  );

const requireListedPermanentChain = (db: Dependencies["db"], guardian: Dependencies["guardian"], chainId: string) =>
  isPermanentChain(chainId)
    ? listedChainOf(db, guardian, chainId)
    : new DeviceRequestError({ code: "approvals_not_recorded_on_this_chain", status: 403 });

const unapprovedAmong = (db: D1Database, devices: readonly Device[]) =>
  Effect.promise(async () => {
    const asked = devices.map(({ account, deviceKey }) => ({
      account: canonicalFelt(account),
      deviceKey: canonicalFelt(deviceKey),
    }));
    const { results } = await db
      .prepare(
        `SELECT value->>'account' AS "account", value->>'deviceKey' AS "deviceKey" FROM json_each(?) AS asked
         WHERE NOT EXISTS (SELECT 1 FROM "approved_devices" AS approved
           WHERE approved."account" = asked.value->>'account' AND approved."deviceKey" = asked.value->>'deviceKey')`,
      )
      .bind(JSON.stringify(asked))
      .all<Device>();
    return results;
  });
