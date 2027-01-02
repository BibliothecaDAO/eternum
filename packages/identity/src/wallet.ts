import { p256 } from "@noble/curves/nist";
import { sha256 } from "@noble/hashes/sha2";
import { ChainId, LORDS } from "@realms-world/chain";
import { keccak, poseidonHash, poseidonHashMany } from "@scure/starknet";
import { counterfactualAddress } from "./account";

/**
 * A Realms default wallet: a Ready (Argent) 0.5.0 account owned by the player's passkey, with the Realms guardian as
 * its guardian. Everything here follows argent-contracts-starknet v0.5.0: the signer and signature layouts in
 * `src/signer/signer_signature.cairo` and `src/signer/webauthn.cairo`, the constructor `(owner: Signer, guardian:
 * Option<Signer>)` and the owner-then-guardian signature in `src/multiowner_account/argent_account.cairo`. The identity
 * Worker, the guardian and the game share it, so the address the Worker records is the one the passkey signs for.
 */

/** Ready Account 0.5.0 (argent-contracts-starknet `deployments/account.txt`): the class every default wallet runs. */
export const READY_ACCOUNT_CLASS_HASH = "0x73414441639dcd11d1846f287650a00c60c416b9d3ba45d31c651672125b2c2";

/**
 * The token a default wallet pays its own network fee in: Starknet's LORDS, through AVNU's gasless mode. Dev's ledger
 * token is a test LORDS, which no paymaster takes, so a dev wallet pays its fee in real LORDS too.
 */
export const WALLET_GAS_TOKEN = LORDS[ChainId.SN_MAIN]!.address;

/** A passkey as the account stores it: the page origin and relying party it was made on, and its P-256 key's x. */
export interface PasskeyOwner {
  origin: string;
  rpId: string;
  publicKeyX: string;
}

/** What deploys a default wallet at its address: the paymaster's deployment data, in its own field names. */
interface WalletDeploymentData {
  address: string;
  class_hash: string;
  salt: string;
  calldata: string[];
  version: 1;
}

/** The guardian's Stark signature over the same hash the passkey signed. */
interface GuardianSignature {
  publicKey: string;
  r: string;
  s: string;
}

/** A WebAuthn assertion as the browser returns it (navigator.credentials.get): the three byte strings the key signed. */
interface PasskeyAssertion {
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  /** The DER-encoded P-256 signature. */
  signature: Uint8Array;
}

/** A passkey answer the account would refuse, named so the caller can say why. */
export class PasskeyAssertionError extends Error {}

/** The short string 'Webauthn Signer' (`signer_signature.cairo`), the first felt of a passkey signer's GUID. */
const WEBAUTHN_SIGNER_TYPE = BigInt(`0x${[..."Webauthn Signer"].map((c) => c.charCodeAt(0).toString(16)).join("")}`);
const STARKNET_SIGNER_TYPE = BigInt(`0x${[..."Starknet Signer"].map((c) => c.charCodeAt(0).toString(16)).join("")}`);
const ETHEREUM_SIGNER_TYPE = BigInt(`0x${[..."Eip191 Signer"].map((c) => c.charCodeAt(0).toString(16)).join("")}`);
const SIGNER_STARKNET = 0n;
const SIGNER_ETHEREUM = 3n;
const SIGNER_WEBAUTHN = 4n;
const OPTION_SOME = 0n;
const OPTION_NONE = 1n;
const ACCOUNT_SIGNATURES = 2n;
const USER_PRESENT_AND_VERIFIED = 0b101;
/** rpIdHash, flags and the sign count: the account rebuilds exactly these 37 bytes, so no extension data may follow. */
const AUTHENTICATOR_DATA_LENGTH = 37;
/** The DER header of a P-256 public key (id-ecPublicKey, prime256v1, an uncompressed point). */
const P256_SPKI_HEADER = "3059301306072a8648ce3d020106082a8648ce3d030107034200";

const toHex = (value: bigint): string => `0x${value.toString(16)}`;
const bytesToBigInt = (bytes: Uint8Array): bigint =>
  bytes.length === 0 ? 0n : BigInt(`0x${[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`);
const u256 = (value: bigint): bigint[] => [value & ((1n << 128n) - 1n), value >> 128n];
const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
/** A Cairo `Span<u8>`: its length, then one felt per byte. */
const byteSpan = (bytes: Uint8Array): bigint[] => [BigInt(bytes.length), ...[...bytes].map(BigInt)];

/** `WebauthnSigner { origin, rp_id_hash, pubkey }`, serialized. */
const webauthnSignerFelts = (owner: PasskeyOwner): bigint[] => [
  ...byteSpan(utf8(owner.origin)),
  ...u256(bytesToBigInt(sha256(utf8(owner.rpId)))),
  ...u256(BigInt(owner.publicKeyX)),
];

/**
 * The account's constructor calldata: `Signer::Webauthn(passkey)`, then `Option::Some(Signer::Starknet(guardian))`.
 */
export const defaultWalletCalldata = (owner: PasskeyOwner, guardianPublicKey: string): string[] => [
  ...passkeySigner(owner),
  ...[OPTION_SOME, SIGNER_STARKNET, BigInt(guardianPublicKey)].map(toHex),
];

/** `Signer::Webauthn(passkey)`, serialized: the constructor's owner, and the new owner a recovery names. */
export const passkeySigner = (owner: PasskeyOwner): string[] =>
  [SIGNER_WEBAUTHN, ...webauthnSignerFelts(owner)].map(toHex);

/**
 * The wallet's own entrypoints the Realms guardian takes part in, the owner escape that recovers a lost passkey: its
 * start and its finish, which the guardian signs alone, and its cancel, which the owner signs with the guardian. Every
 * other call to the wallet itself the guardian refuses.
 */
export const WALLET_RECOVERY = {
  start: "trigger_escape_owner",
  finish: "escape_owner",
  cancel: "cancel_escape",
} as const;

export const starknetSignerGuid = (publicKey: string): string =>
  toHex(poseidonHash(STARKNET_SIGNER_TYPE, BigInt(publicKey)));

export const coSignerReplacement = (wallet: string, from: string, to: string): AskedCall => ({
  contractAddress: wallet,
  entrypoint: "change_guardians",
  calldata: ["0x1", starknetSignerGuid(from), "0x1", toHex(SIGNER_STARKNET), toHex(BigInt(to))],
});

const ethereumSignerGuid = (address: string): string => toHex(poseidonHash(ETHEREUM_SIGNER_TYPE, BigInt(address)));

const changeOwners = (wallet: string, calldata: readonly bigint[]): AskedCall => ({
  contractAddress: wallet,
  entrypoint: "change_owners",
  calldata: calldata.map(toHex),
});

export const backupAddCall = (wallet: string, backup: string): AskedCall =>
  changeOwners(wallet, [0n, 1n, SIGNER_ETHEREUM, BigInt(backup), OPTION_NONE]);

export const backupRemoveCall = (wallet: string, backup: string): AskedCall =>
  changeOwners(wallet, [1n, BigInt(ethereumSignerGuid(backup)), 0n, OPTION_NONE]);

const OWNER_INFO_FELTS = 3;

export const backupOf = (ownersInfo: readonly string[]): string | null => {
  const [count, ...felts] = ownersInfo.map(BigInt);
  if (count === undefined || felts.length !== Number(count) * OWNER_INFO_FELTS) throw new Error("unknown_owners_info");
  const at = felts.findIndex((felt, index) => index % OWNER_INFO_FELTS === 0 && felt === SIGNER_ETHEREUM);
  return at === -1 ? null : `0x${felts[at + 2]!.toString(16).padStart(40, "0")}`;
};

/**
 * The account's deployment, salted with the Realms id so one account's wallet is never another's even if a key
 * repeats; its address is known before anything is deployed.
 */
export const defaultWalletDeployment = (
  owner: PasskeyOwner,
  guardianPublicKey: string,
  realmsId: string,
): WalletDeploymentData => {
  const calldata = defaultWalletCalldata(owner, guardianPublicKey);
  return {
    address: counterfactualAddress(realmsId, READY_ACCOUNT_CLASS_HASH, calldata),
    class_hash: READY_ACCOUNT_CLASS_HASH,
    salt: toHex(BigInt(realmsId)),
    calldata,
    version: 1,
  };
};

/** The x of a passkey's public key, from the SubjectPublicKeyInfo the browser returns at creation; refused unless P-256. */
export const passkeyPublicKeyX = (spki: Uint8Array): string => {
  const header = [...spki.subarray(0, 26)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (spki.length !== 91 || header !== P256_SPKI_HEADER) throw new PasskeyAssertionError("passkey_not_p256");
  return passkeyPointX(spki.subarray(26));
};

export const passkeyPointX = (raw: Uint8Array): string => {
  const point = p256.ProjectivePoint.fromHex(raw);
  point.assertValidity();
  return toHex(point.toAffine().x);
};

/** The WebAuthn challenge for a hash: its 32 big-endian bytes, base64url without padding (`encode_challenge`). */
export const passkeyChallenge = (hash: string): Uint8Array => {
  const value = BigInt(hash);
  return Uint8Array.from({ length: 32 }, (_, index) => Number((value >> BigInt(8 * (31 - index))) & 0xffn));
};

const base64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

/**
 * The owner's `SignerSignature::Webauthn` for `hash`, from the passkey's assertion: checked as the account checks it
 * (relying party, user present and verified, the client data's opening naming this challenge and origin), its `s`
 * made low and its `y_parity` found by recovering the passkey's own key.
 */
export const passkeyOwnerSignature = (owner: PasskeyOwner, hash: string, assertion: PasskeyAssertion): string[] => {
  const { authenticatorData, clientDataJSON } = assertion;
  if (authenticatorData.length !== AUTHENTICATOR_DATA_LENGTH) throw new PasskeyAssertionError("passkey_extension_data");
  if (bytesToBigInt(authenticatorData.subarray(0, 32)) !== bytesToBigInt(sha256(utf8(owner.rpId))))
    throw new PasskeyAssertionError("passkey_wrong_relying_party");
  const flags = authenticatorData[32]!;
  if (!isUserVerified(flags)) throw new PasskeyAssertionError("passkey_unverified_user");
  const signCount = bytesToBigInt(authenticatorData.subarray(33, 37));
  const opening = clientDataOpening(owner, hash);
  const json = new TextDecoder().decode(clientDataJSON);
  const outro = clientDataOutro(json, opening);
  const signed = signedDigest(authenticatorData, clientDataJSON);
  const { r, s, yParity } = lowSWithParity(assertion.signature, signed, BigInt(owner.publicKeyX));
  return [
    SIGNER_WEBAUTHN,
    ...webauthnSignerFelts(owner),
    ...byteSpan(outro),
    BigInt(flags),
    signCount,
    ...u256(r),
    ...u256(s),
    yParity,
  ].map(toHex);
};

const isUserVerified = (flags: number) => (flags & USER_PRESENT_AND_VERIFIED) === USER_PRESENT_AND_VERIFIED;

const clientDataOpening = (owner: PasskeyOwner, hash: string) =>
  `{"type":"webauthn.get","challenge":"${base64Url(passkeyChallenge(hash))}","origin":"${owner.origin}"`;

const signedDigest = (authenticatorData: Uint8Array, clientDataJSON: Uint8Array) =>
  sha256(new Uint8Array([...authenticatorData, ...sha256(clientDataJSON)]));

export const isPasskeyOwnerSignature = (owner: PasskeyOwner, hash: string, signature: readonly string[]): boolean => {
  try {
    return provesOwner(owner, hash, signature.map(BigInt));
  } catch {
    return false;
  }
};

const provesOwner = (owner: PasskeyOwner, hash: string, felts: readonly bigint[]): boolean => {
  const signer = [SIGNER_WEBAUTHN, ...webauthnSignerFelts(owner)];
  if (!signer.every((felt, index) => felts[index] === felt)) return false;
  const outroLength = Number(felts[signer.length]);
  const outroStart = signer.length + 1;
  const outro = bytesOf(felts.slice(outroStart, outroStart + outroLength));
  const rest = felts.slice(outroStart + outroLength);
  if (outro.length !== outroLength || rest.length !== SIGNATURE_TAIL_FELTS) return false;
  const [flags, signCount, rLow, rHigh, sLow, sHigh, yParity] = rest as [
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
  ];
  if (flags > 0xffn || !isUserVerified(Number(flags)) || signCount > 0xffffffffn || yParity > 1n) return false;
  if ([rLow, rHigh, sLow, sHigh].some((half) => half > U128_MAX)) return false;
  if (outroLength > 0 && outro[0] !== COMMA) return false;
  const ecdsa = new p256.Signature(rLow + (rHigh << 128n), sLow + (sHigh << 128n));
  if (ecdsa.hasHighS()) return false;
  const authenticatorData = new Uint8Array([...sha256(utf8(owner.rpId)), Number(flags), ...uint32(signCount)]);
  const clientDataJSON = new Uint8Array([
    ...utf8(clientDataOpening(owner, hash)),
    ...(outroLength > 0 ? outro : utf8("}")),
  ]);
  const recovered = ecdsa
    .addRecoveryBit(Number(yParity))
    .recoverPublicKey(signedDigest(authenticatorData, clientDataJSON));
  return recovered.toAffine().x === BigInt(owner.publicKeyX);
};

const SIGNATURE_TAIL_FELTS = 7;
const U128_MAX = (1n << 128n) - 1n;
const COMMA = 0x2c;

const bytesOf = (felts: readonly bigint[]): Uint8Array => {
  if (felts.some((felt) => felt < 0n || felt > 0xffn)) throw new PasskeyAssertionError("passkey_signature_malformed");
  return Uint8Array.from(felts, Number);
};

const uint32 = (value: bigint): number[] => [24n, 16n, 8n, 0n].map((shift) => Number((value >> shift) & 0xffn));

/** A call as a surface asks it: its target, its entrypoint by name, its calldata as felts. */
export interface AskedCall {
  contractAddress: string;
  entrypoint: string;
  calldata: readonly string[];
}

/** One call of an outside execution as it was built: its target, selector and calldata. */
export interface BuiltCall {
  to: string;
  selector: string;
  calldata: readonly string[];
}

/**
 * The most a send's own network fee may take: `token` paid to `payee` (the execution's caller, the paymaster's
 * forwarder, which refunds what the fee did not use), no more than `max`, the most the player was shown.
 */
export interface FeeLimit {
  token: string;
  payee: string;
  max: bigint;
}

/**
 * The one rule that an outside execution makes exactly the asked calls, in order: same targets, selectors and calldata.
 * With a fee limit, the execution then pays its own fee in one last call and nothing more: a transfer of the limit's
 * token to its payee, within its max. Without one (a sponsored recovery step) there is nothing after the asked calls.
 * The page checks a send against it before the passkey signs; the identity Worker checks a recovery step against it
 * before the guardian signs, so neither signs what a paymaster substituted.
 */
export const callsMatch = (built: readonly BuiltCall[], asked: readonly AskedCall[], fee: FeeLimit | null): boolean => {
  if (fee === null) return sameCalls(built, asked);
  const paid = built.at(-1);
  return (
    built.length === asked.length + 1 &&
    paid !== undefined &&
    sameCalls(built.slice(0, -1), asked) &&
    paysFeeWithin(paid, fee)
  );
};

const sameCalls = (built: readonly BuiltCall[], asked: readonly AskedCall[]) =>
  built.length === asked.length &&
  built.every((call, index) => {
    const wanted = asked[index]!;
    return (
      BigInt(call.to) === BigInt(wanted.contractAddress) &&
      BigInt(call.selector) === keccak(utf8(wanted.entrypoint)) &&
      call.calldata.length === wanted.calldata.length &&
      call.calldata.every((felt, at) => BigInt(felt) === BigInt(wanted.calldata[at]!))
    );
  });

/** `transfer(payee, amount: u256)` on the fee token, the amount within the max. */
const paysFeeWithin = (call: BuiltCall, fee: FeeLimit) => {
  const [payee, low, high] = call.calldata;
  return (
    BigInt(call.to) === BigInt(fee.token) &&
    BigInt(call.selector) === keccak(utf8("transfer")) &&
    call.calldata.length === 3 &&
    BigInt(payee!) === BigInt(fee.payee) &&
    BigInt(low!) + (BigInt(high!) << 128n) <= fee.max
  );
};

/** Where the wallet's owner escape stands (`EscapeStatus`): none, waiting out its 7 days, ready to finish, or expired. */
type EscapeStatus = "none" | "waiting" | "ready" | "expired";
export type EscapeKind = "recovery" | "backup";
export interface WalletEscape {
  status: EscapeStatus;
  kind: EscapeKind | null;
  /** Unix seconds from which it can be finished; null with no escape. */
  readyAt: number | null;
  /** The signer the escape hands the wallet to, as the account stores it (a passkey's GUID); null with none. */
  newOwner: string | null;
}

const ESCAPE_STATUSES: EscapeStatus[] = ["none", "waiting", "ready", "expired"];
const ESCAPE_KINDS: (EscapeKind | null)[] = [null, "backup", "recovery"];

export const NO_ESCAPE: WalletEscape = { status: "none", kind: null, readyAt: null, newOwner: null };

/**
 * `get_escape_and_status()`'s answer as a WalletEscape: Escape { ready_at, escape_type, new_signer:
 * Option<SignerStorageValue { stored_value, signer_type }> }, then EscapeStatus.
 */
export const walletEscapeOf = (result: readonly string[]): WalletEscape => {
  const status = ESCAPE_STATUSES[Number(BigInt(result.at(-1) ?? "-1"))];
  if (!status) throw new Error("unknown_escape_status");
  if (status === "none") return NO_ESCAPE;
  const kind = ESCAPE_KINDS[Number(BigInt(result[1] ?? "-1"))];
  if (!kind) throw new Error("unknown_escape_type");
  const hasNewOwner = kind === "recovery" && BigInt(result[2] ?? "1") === OPTION_SOME && result.length === 6;
  return {
    status,
    kind,
    readyAt: Number(BigInt(result[0]!)),
    newOwner: hasNewOwner ? toHex(BigInt(result[3]!)) : null,
  };
};

export const isEscapeStanding = ({ status }: Pick<WalletEscape, "status">): boolean =>
  status === "waiting" || status === "ready";

export const isRecoveryStanding = (escape: Pick<WalletEscape, "status" | "kind">): boolean =>
  isEscapeStanding(escape) && escape.kind === "recovery";

/** `Signer::Webauthn(passkey).into_guid()`: how the account stores a passkey owner, and names an escape's new owner. */
export const passkeySignerGuid = (owner: PasskeyOwner): string =>
  toHex(poseidonHashMany([WEBAUTHN_SIGNER_TYPE, ...webauthnSignerFelts(owner)]));

/** The guardian's signature alone, as an escape's start and finish take it: its `r` and `s` (`parse_single_guardian_signature`). */
export const guardianAloneSignature = (guardian: Pick<GuardianSignature, "r" | "s">): string[] => [
  guardian.r,
  guardian.s,
];

/** The account's signature: the owner's, then the guardian's `SignerSignature::Starknet`. */
export const defaultWalletSignature = (ownerSignature: string[], guardian: GuardianSignature): string[] =>
  [
    ACCOUNT_SIGNATURES,
    ...ownerSignature.map(BigInt),
    SIGNER_STARKNET,
    BigInt(guardian.publicKey),
    BigInt(guardian.r),
    BigInt(guardian.s),
  ].map(toHex);

/**
 * What follows the origin in the client data, as `encode_client_data_json` takes it: nothing when the object closes
 * there, else the rest, which must start with a comma (`,"crossOrigin":false}`).
 */
const clientDataOutro = (json: string, opening: string): Uint8Array => {
  if (!json.startsWith(opening)) throw new PasskeyAssertionError("passkey_wrong_client_data");
  const rest = json.slice(opening.length);
  if (rest === "}") return new Uint8Array();
  if (!rest.startsWith(",")) throw new PasskeyAssertionError("passkey_wrong_client_data");
  return utf8(rest);
};

/** The account accepts only low `s` (`argent/malleable-signature`); its `y_parity` is the one that recovers our key. */
const lowSWithParity = (der: Uint8Array, digest: Uint8Array, publicKeyX: bigint) => {
  let signature: ReturnType<typeof p256.Signature.fromDER>;
  try {
    signature = p256.Signature.fromDER(der).normalizeS();
  } catch {
    throw new PasskeyAssertionError("passkey_signature_malformed");
  }
  for (const yParity of [0n, 1n]) {
    const recovered = signature.addRecoveryBit(Number(yParity)).recoverPublicKey(digest);
    if (recovered.toAffine().x === publicKeyX) return { r: signature.r, s: signature.s, yParity };
  }
  throw new PasskeyAssertionError("passkey_wrong_key");
};
