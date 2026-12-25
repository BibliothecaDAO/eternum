# Shard runtime

A shard hosts games on an unmodified Madara node, Herald and one public stamping RPC. The box builds this checkout and
writes `compose.yml`, `images.env` (local init, Herald and metrics image IDs) and `release.json` (commit and contract
facts). There is no downloaded package or release tag. The upstream node remains pinned by digest in Compose.

## Initialize a fresh shard

Use reviewed environment inputs with `deploy/athanor/scripts/operator-command.py deploy ENVIRONMENT DIRECTORY`. It never
reuses another shard's chain state. Ops provisions `/opt/athanor/operator-token` as an owner-only regular `0600` file.
The wrapper reads it in memory; Compose binds it read-only into initialization. Its value never appears in arguments,
rendered environments or Docker container configuration. There is no alternate credential path.

Required package inputs:

```sh
SHARD_NAME=unique-shard-name
CHAIN_ID=UNIQUE_ASCII_CHAIN_ID
GUARDIAN_URL=https://identity.example.org/api/guardian
PUBLIC_RPC_URL=https://rpc.example.org/rpc/v0_10_2
PUBLIC_HERALD_URL=https://herald.example.org
PLAYER_CAPACITY=2000
L2_GAS_BOUND=0x47868c00
LAUNCHER_PUBLIC_KEY=0x... # the launch service's key; Games' owner joins its account at the first start
RELAY_PUBLIC_KEY=0x...    # the relay's, joined the same way
HOST_UID=1000
HOST_GID=1000
```

Use image digests from the same release. The pinned node image and chain template come with the package. The host must
have enough memory for node, Herald, database, metrics and the stamping runtime. The node runs alone in its own systemd
slice (`node-<shard>.slice`), so the metrics collector can read its memory, and is capped at 48 GB with no swap: at the
cap it is killed and starts again by itself, before it can take the memory of everything else on the box. That is safe
only because it writes to disk every 1,000 blocks, so a start has little to read back; never cap a node that runs
without `--flush-every-n-blocks=1000`. The other services run unconfined. The RPC is one process that stamps each play
inline with the native prover.

Deployment runs `docker compose run --rm --no-deps prepare` before creating the stack, so the RPC file bind exists and
Docker cannot replace a missing key with a directory. Manual starts must use that order too.

Preparation generates a host signing key and a separate VRF key on the shard. Both remain in private `data/` files;
`vrf-key.json` is mode `0600`, owned by HOST_UID/HOST_GID. Its public point and the fixed play gas bound are recorded in
`native-world.json` and passed to Games' constructor. Restart verifies the file against that point and refuses an
identity or bound change.

A leaked key is replaced on the running chain, on the box, with
`python3 deploy/athanor/scripts/operator-command.py replace-key ENVIRONMENT guardian|randomness LEAKED_PUBLIC_KEY`.
Without the leaked key the command only reports the public key Games names. For `randomness` the shard makes the new key
itself; a play stamped with the old one is refused and sent again. For `guardian`, first run `pnpm run device-guardian`
([the setup guide](../first/README.md)): Games then names the key the identity service publishes. Then remove the
devices it never approved with `unapproved-devices.ts --revoke`. The same command finishes a run that stopped halfway.

Preparation records immutable identity before network work. An initialized shard is never removed or reinitialized; a
class or identity difference refuses the update by name. The deployer refuses a run directory that records another chain
than the configured one. An unfinished initialization is removed only when the run directory is the environment's own
directory and its deposits are retired; an unreadable local identity refuses cleanup. Matching initialized state
continues through the existing initialization and role verification. The initializer runs as HOST_UID, and private
credentials remain owner-only with mode `0600`.

## Endpoints and readiness

Official bootstrap requires the Herald HTTPS hostname to be publicly reachable: deployment waits for its `/manifest`,
and the identity Worker reads it again when the shard is listed. Forward HTTPS hostnames to loopback 8080 (RPC) and 8081
(Herald). `RPC_PORT`, `HERALD_PORT` and `BIND_ADDRESS` change bindings. The public RPC admits one signed Games.play
call, the data-listed role-guarded administrative entries and existing Realms account-management calls. Play receives a
VRF proof inside the proxy; proof bodies are never served. Simulations and fee estimates are never stamped. The node's
write RPC is internal, not exposed through another port. The node runs at most 32 execution calls at once (calls, fee
estimates, simulations, traces) and refuses the next at once. The proxy sends it at most 30 and the rest wait in line,
for as long as their caller does; the other two are left to Herald, which reads its rings one at a time, and to init.
The warm-up sends one at a time too. Whatever the node still refuses as busy is sent again: by Herald with its usual
backoff, by the deploy scripts through `nodeProvider`, and by the proxy, so a player waits instead of being refused.

Behind a tunnel, set TRUSTED_PROXY to its actual socket peer. With loopback bindings initialization derives that peer
from the Compose network route; exposed bindings trust no proxy unless explicitly configured.

The directory holds one row. `deploy:cloudflare` replaces it once the box's Herald serves the box's chain and release
([deploy/first](../first/README.md#deploy)), and the operator route `DELETE /api/directory/shard` removes it. What
deployment and teardown refuse because of that row is in [deploy/first](../first/README.md#teardown).

Herald's existing listener first serves the real prepared identity at `/manifest`, with other routes unavailable.
Official deployment waits for that identity after starting Herald, then starts initialization. Init deploys Games, sets
owner/launcher/ledger roles and registers the selected presets. Games is created with the bootstrap owner and the
launcher and relay addresses derived from the guardian identity. The two service Workers join those accounts on their
own alarm or cron. Last, on every start, init has Madara compile each of the world's classes to native code
(`warm-native-classes.ts`): Madara compiles a class only when it first runs it, and runs that first execution on the VM,
2–4× slower. Madara compiles four at once and refuses more, so init asks again each round for every class still missing,
until all are compiled or 15 minutes pass (then the start fails, naming them). Classes already in Madara's cache cost
one directory read. A node image that changes deletes that cache first: a class the older node compiled does not load in
the new one, which would run it on the VM until it compiled it again on first use.

After initialization, deployment compares the deployed classes, schema and selected preset commitments with the build's
facts and confirms the distinct on-chain roles; rerunning repeats these idempotent operations. Deployment creates no
game and proves no gameplay action end to end; the first real game and playtest provide that evidence.

Init also checks that the blocks it made can be proven later (`check-provable-blocks.ts`). A block that cannot is
reported and the services start; the deploy command then fails at `check blocks`. Every later start checks again from
the same block, named in `data/first-unchecked-block`. `data/provable-blocks.log` names each transaction. Proofs can
only start after the last of them; to accept that, delete `data/first-unchecked-block`.

Metrics collect OTLP and sample container CPU from a read-only cgroup mount, without a Docker socket or write access.
The compose services restart on failure. Initializer logs are private and must never be published.

| Path                | Directory listing                        | Operator command                                           |
| ------------------- | ---------------------------------------- | ---------------------------------------------------------- |
| Official deployment | Listed afterwards by `deploy:cloudflare` | `operator-command.py deploy ENVIRONMENT PACKAGE_DIRECTORY` |

Run each command above as `python3 deploy/athanor/scripts/operator-command.py ...`. The wrapper reads the box's
protected token file; ops provisions it.

## Operations: back up and restore

`backup.py capture PROJECT DATA_DIR DEST` takes the isolated-stack lock, backs up PostgreSQL hot, freezes the node for
the instant its files are hard-linked (`frozen_seconds` in `capture.json`) and archives the links while it runs on, then
archives private `data/` and writes checksums and `capture.json`. The backup includes the VRF credential: it leaves the
box only encrypted, through `send`. `backup.py restore-test PROJECT DEST` restores into isolated scratch containers
without a network and checks the chain head and database contents. Its JSON verdict must pass before relying on the
backup. A shard's final copy, the one `teardown production` removes it after, follows `backup.py quiesce PROJECT`: the
proxy refuses every write and keeps serving the relay's reads, so the relay drains through it. Quiesce refuses a proxy
older than that switch: redeploy the shard first. Quiesce is safe to rerun. `backup.py reopen PROJECT` opens the proxy's
writes again, and `backup.py verify PROJECT DEST` accepts only a copy of a chain whose RPC refuses writes now. Stop the
public RPC during a node outage; callers receive the fixed refusal and must observe their original transaction hash
before submitting another action.

A new node image migrates the chain's database on its first start, and the older node cannot open it afterwards. So
before a production deployment replaces the node's image, it runs `backup.py keep PROJECT DATA_DIR DEST` into
`/backup/PROJECT-before-node-CONTAINER`: a capture whose restore test on the older node's image must pass before
anything is stopped. One that fails is captured again, up to three times a run, each a short freeze of the node. Rolling
back is restoring that copy with the checkout that pinned the older node. A dev deployment keeps no copy: it stops the
node and starts the new image on the same volume.

`backup.py send DEST BUCKET_FILE PUBLIC_KEY` puts a backup in a Cloudflare R2 bucket under the name of its directory.
Every file goes in pieces of 1 GiB, each encrypted on the box to the owner's public key; the box never holds the private
half and `send` refuses a key file that does. A piece already there is not sent again. `BUCKET_FILE` is JSON, mode
`0600`: `endpoint` (`https://ACCOUNT_ID.r2.cloudflarestorage.com`), `bucket`, `accessKeyId` and `secretAccessKey`, from
an R2 token with Object Read & Write on that one bucket.

On production, `shard-backup.timer` (`deploy/athanor/host`) runs `backup.py hourly` from the co-signer's checkout,
`/opt/eternum`, at half past every hour: it captures into `/backup/hourly-YYYYMMDDTHH`, tests the restore, captures
again when the node refuses the copy (three captures at most) and sends it. The first copy of a UTC day that passes is
also kept as `/backup/nightly-YYYYMMDD` and sent under that name. The box holds the newest 12 hours and the newest day,
and an older copy goes only after a new one passed. A run that no capture passes sends nothing and fails. The next hour
tries again, and two failures in a row reach the payout alerts' channel
([ON-CALL.md](../first/ON-CALL.md#payout-alerts--the-owners-discord-channel)). A run never overlaps another, is stopped
after 55 minutes, and holds the box lock while it captures and tests: a deployment started then is refused, and is run
again. A run that finds a deployment holding the box fails and leaves it alone.

In the bucket two lifecycle rules delete `hourly-` objects after one day and `nightly-` objects after seven. Set them
before the timer runs, or the hours pile up there:

```bash
pnpm dlx wrangler r2 bucket lifecycle add BUCKET hourly-expire hourly- --expire-days 1 --force
pnpm dlx wrangler r2 bucket lifecycle add BUCKET nightly-expire nightly- --expire-days 7 --force
```

Install the units once `/etc/shard-backup/bucket.json` and `/etc/shard-backup/owner.pub` exist, and again whenever the
checkout moves to a commit that changes them:

```bash
sudo install -m 0644 /opt/eternum/deploy/athanor/host/shard-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable shard-backup.timer && sudo systemctl restart shard-backup.timer
```

To bring a copy back, on a Linux machine with Docker whose GnuPG keyring holds the owner's private key, never on the
box:

```bash
python3 deploy/shard/backup.py fetch NAME BUCKET_FILE DEST
sudo mkdir -p /opt/athanor
sudo python3 deploy/shard/backup.py restore-test realms-production DEST
```

`DEST` then holds the VRF key in the clear: delete it when done. To put the copy back into service, copy `DEST` to the
box as `/opt/athanor/backups/NAME`, owned by root, run `restore-test` there, then
[`pnpm run restore`](../first/README.md#restore), or run it next to the shard with
[`pnpm run final-copy`](../first/README.md#a-final-copy).

A node that no longer starts is repaired before any backup is restored, since a restore loses every block made after the
backup and takes a chain its node refuses for a dead one. With the node stopped, `prove` repairs a copy of the volume
and runs the node on it; `place` puts that copy where the volume's files were and keeps those beside it:

```bash
python3 -m pip install --target LIB rocksdict==0.3.23
sudo python3 deploy/shard/repair_node_copy.py prove PROJECT DATA_DIR LIB
sudo python3 deploy/shard/repair_node_copy.py place PROJECT
```

The first command runs on any machine with the box's Python and pip; copy `LIB` to the box.

Never initialize fresh host keys over an incomplete or restored data directory.

## Contract releases

Games keeps its address for the life of the shard. Only the deploy command changes it: its release step runs the world
deployer for each release the image ships, in order. A restart of the box or of the stack sends nothing to a finished
chain, whatever image it starts. The deployer sends only what the chain lacks: it declares changed classes, upgrades
Games in place when its class changed, approves a new player account class, registers the next releases, and gives the
launcher and the relay their accounts and roles when a role is empty. A release must be on the same schema or one grown
from it. Deploy then restarts Herald from the published manifest, so `/manifest` maps every release. A registration
moves no game: games created afterwards start on the new release, and the launch Worker, which holds the launcher,
applies it to each family's running games during the Cloudflare deploy. The baked release facts include the verifier
class hash. A release that removes or changes what rows hold still requires the repository's release/migration
procedure; do not edit a published release's contents or reuse a chain identity for a fresh world.

## Shipped node settings

Blocks close every second on dev and production: `block_time: "1s"` in `deploy/release/dev.json` and
`deploy/release/production.json`. The shared initializer renders `BLOCK_TIME` into the chain configuration; an input
without the key gets 2 seconds. Init renders the chain configuration again from the template on every start, so a
template change reaches running chains, but a chain keeps the block time it was initialized with. This is an environment
value, not a gameplay mode. Only the deployer account may declare a class: init writes it as the configuration's
`declare_allowlist`, and the node refuses a declare from any other sender, on the public RPC and the private one alike.

Block capacity limits stay unchanged: they bound work per block, not a duration or a throughput target. There is no
pending-update interval in the shipped configuration; pre-confirmation keeps the pinned node’s default. Measure its
cadence during qualification rather than inferring it from block time.

Block caps are 10,000 transactions, 1,000,000 state-diff entries, 1,000,000 events and 10^13 for each of Sierra, proving
and receipt L2 gas. A block also closes before it outputs more than 49,000 SNOS cells (`max_snos_full_output_cells`, the
node's default, written out so no measurement rests on a silent one); the largest dev block held 1,688. Merkle and
executor settings use the pinned node’s defaults.

The database keeps no snapshots (`--db-max-kept-snapshots=0`) and is written to disk every 1,000 blocks
(`--flush-every-n-blocks=1000`), about every 17 minutes. Without that, the deletes of the pre-confirmed table stay in
memory and in the logs for days, and a node that starts again needs more memory than the box has to read them back.

The node keeps its own response-size default. The response size of a full 2,000-action block remains unmeasured; ops
must measure it before adding an override. Compose supplies no execution-batch override.

1-second blocks carried the 2,000-player founding bursts of 15–16 October (67 and 133 actions per second offered, every
action included). No sustained load of several minutes has been qualified. Any change to these inputs repeats the uptime
qualification in [deploy/athanor](../athanor/README.md#uptime-qualification) on a fresh dev chain and records run count,
p50/p95/max total-close time, node RSS, Herald lag and CPU, actual block lifetime and addInvoke latency, comparing
like-for-like idle and burst loads. The reference is idle total-close p95 2–3 ms and RSS 3.9 GiB at 120 minutes. The
close alarm is 6 ms (twice the reference p95 upper bound), sustained across three fresh exports. Record stalls and
missing measurements explicitly; block lifetime must come from observed close timestamps if the pinned node does not
export it.
