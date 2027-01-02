# ATHANOR

A shard hosts games on one sequencer, one installation of the native game contracts and one Herald. Madara is the
sequencer and the public RPC stamps signed player invokes; Herald serves the shard manifest, game directory, snapshots
and ordered diffs. Game contracts live in `contracts/l3/world-native`, and clients consume Herald through the shared
native fact store.

ATHANOR contains the isolated box deployment. `scripts/deploy.py` initializes a fresh shard from pinned images, an
explicit chain identity and the published guardian identity, then starts its compose project. See "Runtime and
deployment" below for the inputs. Clients are static builds on Cloudflare Pages; identity, the shard directory, launches
and the other central services are the environment's Workers. The [shard runtime](../shard/README.md) runs with Docker
alone.

## Runtime and deployment

The shard package in [deploy/shard](../shard/README.md) owns Madara, PostgreSQL, Herald, one stamping RPC and metrics.
The init image carries the compiled contracts and native verifier; the Herald image also carries the stamping bundle and
native prover. The RPC stamps each play inline. The box builds init, Herald and metrics images from its checkout. There
is no gateway image or service.

For first deployment and updates use `python3 deploy/athanor/scripts/operator-command.py deploy ENVIRONMENT DIRECTORY`.
`deploy/release/ENVIRONMENT.json` is the reviewed input source. The deployer builds its images under the shared Cairo
lock, with compilation pinned to cores 8–11. How the shard directory lists a chain, and what deployment and teardown
refuse because of it, is in [deploy/first](../first/README.md#teardown).

The dev node belongs to the operator running its trials. The deploy, teardown, season and backup commands take
`/opt/athanor/isolated-stack.lock` themselves; do not hold it around them. No command should target the production chain
or reuse the state or chain ID of another shard. Backups stay private; one leaves the box only encrypted
([deploy/shard](../shard/README.md#operations-back-up-and-restore)).

## Native deployment

The shard package initializes host signing keys and a separate VRF key, then deploys Games with immutable VRF public
point and play gas bound. Use the package deployment flow in [deploy/shard](../shard/README.md); it initializes the
shard, then compares initialized facts and confirms service roles. There is no sequencing account, per-game order, epoch
service or second submission endpoint. Private credentials stay in `data/` with mode `0600`; the public manifest
contains only their public identity.

## Herald and client

Create a separate PostgreSQL database and configure `NODE_RPC_URL`, `HERALD_PUBLIC_RPC_URL`, `DATABASE_URL` and
`NATIVE_WORLD_MANIFEST`. Start Herald as [its README](../../apps/frontier-projection/README.md) shows, or build the
shard package's Herald image, the one Herald build:
`git archive HEAD | docker build --target herald -f deploy/shard/Dockerfile -`. Export the committed revision for every
local image build so private runtime files anywhere in the checkout stay out of the context. The candidate service must
use that same manifest and chain.

Wait for `/health` and the confirmed snapshot before connecting the client. Run `pnpm --dir apps/game dev`; the app
reads our official directory (`/api/directory`, proxied to staging in development) and lists its active shards. Use the
client HTTPS configuration when signing through a browser wallet. Current facts come through Herald, never a second
direct state fetch.

The shard manifest is served at `/manifest` and the directory at `/games`. Compatible class upgrades do not require a
Herald restart. Incompatible schemas are explicit ingestion faults and require a planned release. Historical replay must
use the matching codec.

## Season rewards runbook

Season 1 rewards leave through the RaceRewards class alone. Each minute the relay settles a game that has ended, then
posts a finished race's total and pays its homes. These are two of its shard jobs, listed in `deploy/first/ON-CALL.md`
under relay: they run one after the other, and a job that fails does not stop the next. `GET /api/value/health` lists
every failure under `shard.job_failures` with its job, game, code and cause.

## Independent payout co-signer

Frontier custody requires the relay's operator transaction plus a Stark-curve signature from a separate box process.
Install `deploy/athanor/cosigner/payout-cosigner.service` for a dedicated `payout-cosigner` Unix user, with this
reviewed checkout at `/opt/eternum`. Install dependencies with `pnpm install --frozen-lockfile` and build the workspace
exports with `pnpm run build:packages` before starting the unit. This process has no Cloudflare deployment credentials
and submits no L2 transactions. Keep its private key outside every Worker secret store and deployment export.

`deploy/athanor/cosigner/install.sh` does these steps on the box and is safe to rerun: `prepare REVISION` (piped over
SSH before the checkout exists) makes the user, puts Bun at `/usr/local/bin`, checks out and builds `/opt/eternum` at
that commit and initializes the key, printing only the public key; `start` takes `config.json` on standard input,
installs it mode 0600 with the unit, starts it and prints `/health`. `chain NAME` points an installed co-signer at the
chain its box runs, when that is NAME, and restarts it.

Before ledger setup, run `bun deploy/athanor/cosigner/main.ts init-key /etc/payout-cosigner/key` as that user. It prints
only the public key. Put that public key in setup's `cosignerPublicKey`; setup also requires `cosignerUrl` (HTTPS) and
`cosignerToken` (request bearer token). Only the URL/token go to the relay Worker. The ledger constructor takes the
public key. A fresh ledger and matching relay/identity builds are required.

Create `/etc/payout-cosigner/config.json`, owned by `payout-cosigner`, mode `0600`, containing:

- `l2RpcUrl`, `l2ChainId`, `ledgerAddress`: `PUBLIC_L2_RPC_URL` of `packages/chain/src/endpoints.ts`, chain ID and fresh
  ledger.
- `identityUrl`, `identityToken`: identity's HTTPS origin and existing operator read token. The service queries
  `/api/operator/payout-identity?account=...` directly for the receipt account's current verified wallet.
- `requestToken`: the same request token supplied as setup's `cosignerToken`.
- `port`: the assigned loopback port; expose only `/sign` and `/health` through the host's HTTPS proxy.
- `shards`: copy only `chainId`, `gamesAddress` and `firstRelease` from the reviewed box manifests. Set `rpcUrl` to
  `http://127.0.0.1:8080` and `heraldUrl` to `http://127.0.0.1:8081` (the stack's local published ports). Do not copy
  the public tunnel hostnames. Startup requires HTTP on numeric loopback, including IPv6 `::1`, for both sources. For
  another local stack, use its explicitly assigned loopback ports. Requests cannot alter these sources. Keep retiring
  shards listed until their claims are settled.

Both the key and configuration files must have mode `0600`. The service binds only `127.0.0.1`; startup refuses invalid
configuration. Install/start the unit after funding bindings and identity routing are available. `/health` identifies
the process and public key, plus `pendingWalletChanges` (`count` and `oldestSince`, a Unix timestamp or null). It is not
proof that a particular claim can be verified. Read it directly on the box to inspect holds independently of Cloudflare;
the journal remains the source of account/identity-change details. On production, `payout-alerts.timer` (installed by
setup step 13, `deploy/first/README.md`) runs `cosigner/alerts.ts check` every minute as the co-signer's user and posts
to the owner's Discord channel, off Cloudflare: each held wallet change (the Realms ID, its accounts, the candidate
wallet and when the hold ends), its acceptance or cancellation, a paused and an unpaused ledger, and a co-signer silent
for three minutes and back (a source is back only once it has answered without a miss for as long as its silence took to
post), and two hourly backups in a row that did not succeed, on a box that has the backup's timer. It reads the wallet
database read-only and keeps `alerts.json` in the state directory. Delivery is at least once: each change enters that
file's outbox before it is sent, in as many messages as Discord's limit needs, and leaves it only when Discord accepts
its message. No alert is dropped, even through a Discord outage; a crash or a lost answer can repeat one. What each
message means: [ON-CALL.md](../first/ON-CALL.md#payout-alerts--the-owners-discord-channel). Rehearse `/sign` through an
actual withdrawal, then check the L2 wallet and `get_payment`; also rehearse deadline treasury returns and signer
outage/recovery. The service signs synchronously on request, with no timer or cron queue; network-dependent subsecond
latency must be checked in the deployment rehearsal.

The systemd unit owns `/var/lib/payout-cosigner` (mode `0700`); its `wallets.sqlite` database is mode `0600`. Preserve
this database across updates, restarts and key rotations, and back it up with the box state. Deleting it or restoring an
older copy loses recipient history. After verifying a payment, the service pins the receipt account's Realms ID and that
ID's wallet independently of Cloudflare. A different wallet is logged and refused for 24 hours from its first
observation. Another observed candidate restarts the hold; observing the known wallet cancels it. A changed Realms ID
for a known gameplay account is refused, so identity cannot bypass the hold by changing the cache key. Investigate
`cosigner_wallet_change_waiting` and `cosigner_account_identity_changed` journal entries; do not delete the database to
clear them. It also refuses any wallet, an account's first one too, until 24 hours after the player linked it, as
identity reports. An unchanged wallet linked longer ago has no added delay. Rehearse a relink and restart before player
funding.

This is a hold based on observations during signing requests, not a player-signed wallet binding: first-seen account/ID
bindings still trust identity, and an attacker controlling identity for 24 hours can satisfy a held wallet change.
Changes between observations are not independently witnessed. Player-signed bindings are still needed to close those
gaps. The box process must read the game node and Herald directly on loopback; Cloudflare cannot choose those facts.

For rotation, pause the ledger, generate a new box key, have the ledger admin call `set_cosigner(public_key)`, update
the box key and restart the unit, then rehearse before unpausing. Every rotation increments the ledger epoch,
invalidating old signatures even if a public key is reused. Keep the key file out of logs and public artifacts. A signer
outage queues payments and settlement; the operator cannot bypass it. The independent monitor retains its pause policy
and needs STRK for pause transactions; the co-signer needs none.

## Load test

`pnpm load` plays a Frontier game with many players at once and reports how the shard holds. The players use the game's
own client and act only on what a player sees. They measure load, never balance or win rates. The command opens the dev
chain name alone and refuses production.

It also refuses a season open to players: it plays only a game created in dev mode, such as the x12 one. Its players
fight each other and monsters alone. They never go down to a level where someone else has an army or guards a site, and
never act within two tiles of an army, a Realm or a site that someone else owns or guards.

Set `OPERATOR_TOKEN` to the dev identity service's operator token, then run one scenario:

- `pnpm load play --game ID --online 20 --minutes 60 --runs 1` keeps players at ordinary play.
- `pnpm load join --game ID --accounts 1200 --online 300` shares the accounts between the runs. Each run joins its share
  over `--minutes` and gives every new account a Realm.
- `pnpm load fights --game ID` moves armies beside their targets, then everyone attacks for a minute.
- `pnpm load deep --game ID` keeps everyone quiet, then has them all act. It shows how far behind the Deep was and when
  it caught up. The Deep has something to pay only once players hold sites there.
- `pnpm load day-end --game ID` plays across the end of a game day.

A scenario and its later runs end early, for every player, once more than 2 of a thread's last 20 plays fail. A refusal
while the Deep catches up is no failure, nor is a look skipped because an owner on the player's map is not known: the
report counts those beside the plays. A `SIGTERM` ends it the same way: the plays under way finish and the report is
kept.

`--runs`, `--minutes` and `--workers` set the repeats, their length and the driver's threads. Runs are written to
`output/load`, beside the seed of the players' keys: keep that file. The accounts are always the same, named `load-1`
and up: without the seed the next run adds one more device to each, and an account holds 8.

A report gives the middle, slowest twentieth and worst of each figure, with its spread over the runs, then what broke
first. For the box's CPU and memory, copy `container-metrics.jsonl` from the metrics volume and run
`pnpm load report FILE --box container-metrics.jsonl`. The dev box also builds the lanes' jobs, so agree the hour first:
a build during a run is in its figures.

## Uptime qualification

Every load qualification includes an idle leg after gameplay: observe the same chain for at least nine hours, long
enough to cover the measured tombstone accumulation cycle. Record total block-close p95 every thirty minutes and repeat
a modest gameplay check at the end. Require idle block-close p95 below 6 ms and no close stall longer than the
configured block time. A short burst cannot establish long-running node health.

The existing metrics collector observes total block close, not a separate commit stage. It emits `node_close_slow` after
three fresh OTLP exports above 6 ms and `node_close_recovered` on recovery. Thirty seconds without a fresh block-close
metric emits `node_close_metric_missing`; fresh data emits `node_close_metric_restored`. Malformed records emit
`node_metric_record_invalid` and are skipped. Read these events in the metrics container log. This is a local alarm, not
a notification delivery service; it uses `close_block_total_last_seconds` from the pinned node. One outlier does not
trigger it. The collector follows the rotating export and never counts the same sample twice.

Preserve the baseline image and chain data until final acceptance and the approved cutover.
