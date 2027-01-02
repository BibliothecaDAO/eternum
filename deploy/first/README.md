# Setup, deploy, season and teardown

From the repository root, on the owner's machine:

```sh
pnpm run setup dev "$HOME/.realms-dev"
# After reviewing the dry run:
pnpm run setup dev "$HOME/.realms-dev" --apply
```

Use `production` and a different private directory for production. **Without `--apply`, the command only reads.** It
creates no directory, key, contract, secret, release, calendar or transaction. It reports missing prerequisites rather
than guessing their values. A fresh dry run cannot inspect Alchemy or Cloudflare until their credentials have been
entered: it lists those steps as waiting and goes on. Later dry runs use the saved credentials and inspect remote
results. A step whose read fails stops the command, with or without `--apply`: it says why, and is never taken for one
whose result is missing. Mainnet is read one request at a time, and a read refused with 429 is tried four times.

The first apply asks for the Cloudflare token, one Alchemy mainnet URL, one Alchemy Ethereum URL, the Resend key, the
Discord application's client ID and secret (every environment offers Discord sign-in), and two UTC dates: Frontier start
and end. Dates use `YYYY-MM-DDTHH:MM:SSZ`; none has a default. The Frontier start must be on its army tick, with a
positive duration. Invalid dates are rejected without changing it. Both dates are shown before transactions. Production
additionally asks for its **public** treasury address, never its key: the treasury is fixed in the ledger's constructor.
The deployer is the ledger's admin on dev and production, and setup refuses a saved `admin`.

Setup does not ask for AVNU's paymaster key. To let the identity Worker sponsor default wallets' recovery steps, add it
to the environment's `inputs.json` as `avnuPaymasterApiKey`, then run setup's apply
(`pnpm run setup <environment> <private directory> --apply`) or a Cloudflare publish: either installs it as the identity
Worker's `AVNU_PAYMASTER_API_KEY`. Without the key, wallets still send and receive, and recovery is refused.

Every wallet coin pays through Layerswap, except LORDS on Ethereum, which pays straight to the treasury. When the
environment's address book (`contracts/common/addresses/<book>`) configures `evm` (production does, dev does not),
`deploy:cloudflare` verifies `/api/shop/payment-methods` advertises the rail after deploy.

The Alchemy Ethereum URL (`evmRpcUrl` in `inputs.json`) is the identity Worker's `EVM_RPC_URL`, installed by setup's
apply and by a Cloudflare publish, which refuses to start without it. Its key reads every EVM network the shop offers
(Ethereum, Base, Arbitrum, Optimism, Polygon, BNB Chain) and checks partners' smart wallets on Base:
`apps/realms/server/evm-nodes.ts` maps each network to its Alchemy host. Enable all of them on the key's Alchemy app; a
network left off answers 403, and its balances cannot be read.

Setup does not ask for the APNs key either. To push alerts to the iOS app, add the App Store team's APNs signing key to
`inputs.json` as `apnsTeamId` (the Apple Team ID), `apnsKeyId` (the key's ID) and `apnsPrivateKey` (the downloaded
`AuthKey_<key id>.p8` file's whole PEM text), then run setup's apply or a Cloudflare publish: either installs them as
the identity Worker's `APNS_TEAM_ID`, `APNS_KEY_ID` and `APNS_PRIVATE_KEY`. One set alone is refused. Without them the
iOS app's devices are refused at registration and browsers still get Web Push.

Setup asks for no other sign-in provider either. Once the owner's OAuth app for Google or X exists, add its pair to
`inputs.json` (`googleClientId` and `googleClientSecret`, `twitterClientId` and `twitterClientSecret`). For Apple add
`appleClientId` (the Services ID), `appleTeamId`, `appleKeyId` and `applePrivateKey` (the Sign in with Apple
`AuthKey_<key id>.p8` file's whole PEM text): Apple takes a token signed with that key, good for at most six months, so
setup and every Cloudflare publish sign one, keep it in `secrets.json`, and sign the next once fewer than 90 days
remain; each publish prints when the current one expires. Setup's apply and each Cloudflare publish install them as the
identity Worker's `<PROVIDER>_CLIENT_ID` and `<PROVIDER>_CLIENT_SECRET`, and the sign-in sheet offers that provider.
Each app's redirect URL is `<origin>/api/auth/callback/<provider>`. A pair half set or blank, a provider name the
identity Worker does not know (X's is `twitter`), and a hand-made `appleClientSecret` are refused.

The first account step prints one deployer address to fund with about **250 STRK**, then stops. Run the same apply
command after funding it. The command deploys that account, transfers 30 STRK to the relay and 1 STRK to the monitor,
and deploys them. The owner funds only the deployer. The keys remain separate: the deployer/admin key stays on the owner
machine; the relay and monitor receive only their own keys. Shard launcher and shard relay keys are separate from these
mainnet keys and need no STRK.

The 250 STRK is a reserve, not a quote: the earlier dev deployment measurement was about 84 STRK, with roughly 171 STRK
of transaction resource bounds; 200 was reserved for deployment and first funding, 30 for the measured relay day, and 1
for the monitor. The remaining 19 covers unmeasured account deployment fees and variation. Transactions use the SDK's
current fee estimation and resource bounds. Production reuses assets and has different costs. No fee measurement has
been made for these new accounts or the revised reward contracts.

## Before running

Install Bun 1.4, Node 22, pnpm 10.25, git, GitHub CLI and SSH. Before setup or season, run
`pnpm install --frozen-lockfile --ignore-scripts`. Deploy and teardown need no local dependencies; Cloudflare deployment
installs its dependencies in its temporary commit export, and reads the box's build record over the same SSH alias as
the box command. Authenticate `gh` with repository and Actions read permissions (plus permission to push the public
address book). The Cloudflare token must be scoped to exactly one account. Required permissions: Account — Workers
Scripts edit, D1 edit, Pages edit, Workers R2 Storage edit, Access: Apps and Policies edit, Access: Organizations,
Identity Providers, and Groups edit; Zone for the environment's zone — Zone read, DNS edit, Workers Routes edit, Cache
Rules edit (shown as 'Cache Settings' in the token screen), Response Compression edit (the client's models are served
compressed by a zone Compression Rule that setup keeps). Turn on Cloudflare Zero Trust once for the account (its free
plan; any team name): the admin page sits behind Access. Enable R2 on the account once. Prerequisites read D1, Pages,
R2, the zone, Workers scripts and the zone’s rulesets list before any STRK is spent; these reads cannot verify write
permissions. Refusals name the resource family, HTTP status and numeric Cloudflare codes, never the response text. The
Resend key needs the environment's verified email sending domain. The Alchemy mainnet URL stays in the Workers that sign
and audit, and in setup: browsers read Starknet through the public endpoint of `packages/chain/src/endpoints.ts`.

Before setup, install the [independent payout co-signer](../athanor/README.md#independent-payout-co-signer) on the box.
Setup asks for `cosignerPublicKey`, `cosignerUrl` and `cosignerToken`. Generate and retain its private key only on that
host; never put it in `inputs.json`, the private deployment export or Worker secrets. The constructor uses the public
key, and only the relay receives the request URL/token.

`environments.json` is the one dev/production table for this command. Dev uses the reviewed `deploy/release/dev.json`,
SSH alias `realms-dev`, and the existing dev tunnel. Production's book, `production.json`, names canonical mainnet LORDS
and requires a reviewed `deploy/release/production.json`, SSH alias `realms-production` and its own working tunnel/host
before first deployment. The command does not format a disk, invent production host credentials or move a live shard
onto an unreviewed endpoint. On a fresh host, run the existing `deploy/athanor/host/bootstrap.sh` through sudo as its
operator after preparing its backup disk and tunnel token; `OPERATOR` defaults to that sudo user. This infrastructure
prerequisite is separate from the five mainnet/shard keys.

The box needs git access to this repository, Docker Buildx and Compose. Image builds install their pinned compiler.
Contract builds run there under `~/cairo-suite/.lock`, cores 8–11. They do not run on the owner's laptop. Setup keeps
mainnet account private keys on the operator's machine. The independent co-signer has its own box-only key and a read
RPC URL in its protected configuration.

Deployment uses the checked-out commit, exporting committed files so unrelated working-tree edits do not enter a build.
Its HEAD is the only deployment revision: dev requires it pushed to any origin branch; production requires it on
`origin/next` with green push validation. On either, `deploy` replaces Herald, so it requires Herald's load test to have
passed on that commit, on this machine (`build.sh herald-rs-load`,
[Herald's checks](../../apps/frontier-projection/README.md#checks)). Workers, shard images and Pages all use that
commit. Push a dev fix and rerun; for production, merge it, wait for validation, check out that commit and rerun. No
tag, release package or private revision edit is needed. The box exports committed files, builds init, Herald and
metrics, and records local image digests and contract facts in `release.json`. Cairo runs under `~/cairo-suite/.lock` on
cores 8–11. Contract source, lockfiles and compiler versions key Docker's Cairo layers; changes to Herald or deployment
scripts reuse them.

## What the command does

1. Save the inputs in the private directory and check the Alchemy chain and the declared account class.
2. Generate and persist three mainnet account keys and two shard keys. Print the single funding address.
3. Deploy missing accounts and transfer only missing initial relay/monitor reserves.
4. Build the ledger and collectible release artifacts on the box. Save the public artifacts privately.
5. Declare missing classes and deploy absent contracts at deterministic salts. Dev creates devLords, devChest and
   devCosmetics. Production requires canonical mainnet LORDS and deploys its own collections, so each environment owns
   its ledger, roles and pause. Every environment's chests award cosmetics from the mystery preset
   (`contracts/l2/ledger/scripts/chest-preset.js`). Publish only public contract addresses to the environment book,
   retaining the Realms collection and unrelated fields.
6. Read roles and metadata events, and prepare only missing setup calls; setup registers no ledger preset. Metadata
   scans begin at each collection’s deployment block, found from historical class reads once per collection per run. One
   scan of a collection serves all its items, during both inspection and apply.
7. Reuse the saved service credentials, or generate them once for a new environment. An existing box token requires the
   original private directory; comparison runs on the box and returns only a match result. If the guardian Worker
   already holds `GUARDIAN_PRIVATE_KEY`, keep it even if this directory has no copy. It stays installed: it is part of
   the address of every default wallet made with it, and a newer co-signer is added beside it
   (`apps/guardian/README.md`). `DEVICE_GUARDIAN_PRIVATE_KEY` approves the devices of game accounts and can be replaced
   on a permanent chain:

   ```sh
   pnpm run device-guardian dev "$HOME/.realms-dev" PUBLIC_KEY_TO_REPLACE --apply
   ```

   It saves a new key in `secrets.json`, keeps the old one beside it, and gives the new one to the guardian Worker.
   Without `--apply` it only reads. A chain that already runs must then name the new key: the command prints the line to
   run on its box. It refuses while the directory lists Season 1's chain, whose player addresses are made from this key.

   A newer wallet co-signer is made once, saved in `secrets.json` and given to the guardian Worker beside the first:

   ```sh
   pnpm run wallet-co-signer dev "$HOME/.realms-dev" --apply
   ```

   Deploy the guardian and identity Workers first, and back up the private directory after.

8. Create missing D1 databases (identity, launch, admin), the status R2 bucket, and two Pages sites, each a project, its
   hostname and a CNAME to the project's own `pages.dev` host: the client (`play.`) and the docs (`docs.`) in the
   environment's zone. Refuse conflicting existing DNS. First-install Worker placeholders have no routes and return 503;
   their named entrypoints break the binding cycle. Existing Workers are preserved until their actual deployment step.
9. Make Cloudflare Access hold the admin page's operators from the private directory's `admin-access.json`, written by
   the owner (mode 0600): `{"operators": ["you@example.com"]}` on dev; production adds `"writers"` (each also an
   operator), who alone may act there. It ensures the one-time PIN login, one allow policy and one application on the
   environment's admin hostname. It reads every Access list to its last page, changes only what differs, and ends the
   Access sessions, on every application of the account, of anyone removed from the operators. The team domain, the
   application's audience and the writers are saved as `admin-access-applied.json`.
10. Deliver each Worker's generated secrets directly to that Worker on standard input; the admin's are its environment's
    operator token, the saved Access settings and, on production, its writers. An existing secret name alone cannot
    prove its value: local upload fingerprints plus remote names determine which uploads need repeating. Guardian is the
    exception: its existing key is always preserved. Nothing is uploaded to GitHub. The deployer and cold keys stay on
    the owner's machine.
11. Install the operator token on the box if absent. Its protected file is checked against the saved environment token.
12. If the address book changed, commit and push **only** that file on the owner's current branch, then stop. Create a
    branch first if the checkout is detached or on `next`. Rerun from the new pushed commit; production requires merging
    it to `next` and successful push validation first. Unrelated staged changes stop publication.
13. Production only: install the payout alerts beside the co-signer (audit N8). Save the owner's private Discord channel
    webhook as `discord-alert-webhook` (one line, mode 0600) in the private directory; it is never printed. The step
    waits until the co-signer runs from a checkout of this commit. It then writes the webhook to the box over standard
    input as `/etc/payout-cosigner/discord-webhook` (mode 0600, the co-signer's user), installs and starts
    `payout-alerts.timer`, and runs its first check at once. That check's first message tells the channel "Payout alerts
    are wired"; the step is done only when the box records that Discord accepted it, so a refused message leaves setup
    pending while the timer keeps trying. A rerun compares the saved webhook on the box without reading it back. Dev
    sends no alerts.

## Deploy

After setup, the box and Cloudflare halves run from the same pushed commit, independently except for a new world release
(`deploy/release/native-release.ts`) or a new shard: then the box half goes first, and the Cloudflare half refuses until
the box's Herald serves its chain and release. The box half only reads the shard directory; the Cloudflare half alone
lists the shard there.

```sh
pnpm run deploy dev
pnpm run deploy:cloudflare dev "$HOME/.realms-dev"
```

`pnpm run games dev "$HOME/.realms-dev"` runs both halves, then opens a Frontier game and names it the Blitz season. It
reads it from `games.json` in the private directory: `frontier` (`startsAt`, `endsAt`, `speed`). It refuses dates the
launch service would refuse before it deploys anything, and names the latest end a Frontier game can have from its
start. On production it refuses until the season has opened in the calendar the site serves. Every step sends only what
is missing, so the same command again is the upgrade. Blitz games open only through matchmaking
(apps/launch-service/README.md).

The box command needs Bun and SSH, with no dependency install or package build. A Git archive carries its source commit
in `deploy/first/commit.txt`. The box command builds images on the target box and initializes the shard. Full output,
including builds and failures, stays in a mode-0600 `deploy-*.log` in the run directory; the command prints its path,
failing stage, HTTP status and fixed service error. Deployment holds the box's stack lock. Games' owner is the box's
plain deployer account. It joins the launcher's and the relay's accounts with the public keys that
`deploy/release/<environment>.json` names, and gives each its role once; a later deployment never takes a role back. Dev
uses `realms-dev` in `/opt/athanor/runs/dev`. One commit ships a release for every family in `NATIVE_RELEASES`, under
consecutive ids. On a running shard, a commit whose releases follow the last one the shard registered continues it, and
a new Games class upgrades Games in place: init registers each in order, and Herald restarts from the published manifest
until its `/manifest` maps every release. The schema stays the same or grows: a commit may only add models, events or
enum variants to a schema a permanent chain runs, which the native check proves against history for every schema the
chain files below list under "Schemas run". Any other release change is refused, and a rerun registers nothing.

A permanent chain (`REALMS`, `REALMS_DEV_2`) keeps its storage for ever, so `contracts/l3/stored-layouts/<chain>.json`
records what its Games and player accounts may hold. Write the file in the commit that changes that storage, and before
the chain's first deploy:

```sh
bun contracts/l3/world-native/scripts/stored-layouts.ts --write REALMS_DEV_2
```

The command refuses code that no longer reads something the file records. The native check refuses to land a commit
whose storage is not exactly what every file records, and the box half refuses to deploy one, before it changes
anything.

What a chain stored for a feature that is gone stays stored: keep its fields, and move the functions that pack and read
them to `contracts/l3/world-native/storage/src/retired.cairo`.

The file also records what the chain registered. Before a deploy, land the record of the last release it leaves the
chain at, which also adds the schema it brings to the chain's "Schemas run":

```sh
bun contracts/l3/world-native/scripts/stored-layouts.ts --registered REALMS_DEV_2 53
```

Both commands rewrite `contracts/l3/world-native/schema/grown-from.json`, the list of those schemas for the readers that
cannot list a folder; never edit it by hand. The box half refuses a deploy whose release number or schema the chain's
file does not record. Before that, its image build refuses a logic class, Games, verifier or player account that differs
from the one this commit pins: the run stops at `build images`, its log names the class, and the shard is left as it
was.

The Cloudflare command belongs to the credential holder. It first reads, over the box's SSH alias, the box's record of
its last build (`release.json` in the run directory): the release facts the init image baked. It takes them as this
commit's releases only when the record holds every release id, schema and logic class this commit pins (`schema.json`
and `release-classes.json` in `contracts/l3/world-native`, which the native check holds to the compiled contracts);
otherwise it asks for the box half at this commit first, naming what differs. A change that moves none of them, such as
one to Herald or its image, may publish Cloudflare first. It also reads the chain the box prepared
(`data/native-world.json`). It then exports HEAD to a temporary directory, installs locked dependencies and builds
workspace packages. It then makes sure the directory lists the box's shard: it reads the box's public Herald `/manifest`
(`public_herald_url` in `deploy/release/ENVIRONMENT.json`) and refuses before sending anything unless it serves the
box's chain and maps these releases to their schema, so a half-deployed box is never listed. It then asks the identity
Worker, as the operator, which shard the directory lists (`GET /api/directory/shard`). When that is the box's chain at
that Herald, nothing changes: a tune or a redeploy of the listed chain publishes identity with the other Workers, after
the release step. Otherwise (a fresh chain, or an identity Worker from before the one-row directory, which answers 404)
it migrates the identity D1, publishes the identity Worker and sends `PUT /api/directory/shard` with that URL, so the
launcher's account can join on a listed chain. The identity Worker checks the manifest and account identity again and
replaces the row; a rerun finds the row listed and sends nothing, and a run stopped earlier leaves the previous row. A
box that has never built lists nothing. It then migrates D1 for and publishes the launch Worker, then builds the client.
It hands those releases and the box's shard to the launch Worker, which reads the shard's manifest from its Herald
itself, refuses a shard whose Herald serves another chain, and advances the running games of each family whose line in
`NATIVE_RELEASES` says `liveGamesFollow` (Frontier) to its release, signed by the launcher. A Blitz match keeps the
release it was created on, and the client published here cannot open it: deploy a new Blitz release between matches;
this step asks the identity Worker for nothing. On the first deploy of the one-row directory, the previous launch
Worker's cron, between the identity Worker's publish and its own, asks for the directory in the form that Worker no
longer serves and fails: one tick, on a chain that has no game yet. The Worker resolves each launch's game by its name
on the chain, whatever the launch's state, so a launch interrupted after creating its game is included. It refuses, by
name and before sending anything, until the shard's registered release has those contents and Herald maps it to that
schema and every earlier release a game moves through to that one or a schema it grew from, and it sends nothing for
games already there. Registering a release in the box half does not change the release new games start on: this step
then opens it, and every release staged before it, for new games (the launcher's `open_release`), so new games start on
it in the same deploy that publishes the client reading its numbers. Only then does it publish the other Workers and the
client: each reads only games that run the balance numbers it carries, so a refused release stops the deploy before any
of them changes, and open clients built for the previous numbers stop and reload onto the new one. A game left on older
numbers (a settled one, or any Blitz match made before) is not readable by them after a tune. Each build reads games
from the family line's `since` in `NATIVE_RELEASES` (`deploy/release/native-release.ts`) to its own release; a commit
that changes a balance number sets it to that commit's release. The box half records each release's balance identity
when it registers it, and refuses a release whose earlier releases from that one on ran other numbers. Between the
Workers and the client it names every chat room and inbox the identity Worker holds to that Worker, which has each
delete its messages past thirty days and set its alarm for the rest, so chat stored before that rule existed keeps the
same thirty days. It then builds the docs (`pnpm run build:docs`, the build validation runs) and publishes them to
`docs.realms.party` (dev: `docs.dev-realms.party`). Each run uploads both sites' builds and checks each at its own
address, byte for byte, before the command ends, so a rerun at the same commit proves what it published. It refuses to
start until setup has created every resource, so a site new to the deployment reaches an existing environment through
`setup --apply`. Neither deploy command has a dry run or performs funding or calendar operations. Production, when
commissioned, builds its images on its own box from the same source commit.

## Tune rehearsal

```sh
pnpm run rehearse:tune <game_id> "$HOME/.realms-dev" [--expect Model,Model.member,...]
```

A balance tune is a plain release: a commit that changes only tunable Cairo numbers and bumps its family's `release` in
`NATIVE_RELEASES`. A number is tunable when its name ends in a unit (`_BPS`, `_PERCENT`, `_STAMINA`, `_PER_TICK`,
`_PER_RANK`, `_LIMIT`, `_CAP`, `_SHARE`, `_BASE`, `_STEPS`; `contracts/l3/world-native/scripts/rule-constants.mjs`).
Tunable numbers ship in `contracts/l3/world-native/schema/balance.gen.ts`, outside the schema identity, so the tune
keeps the schema and the box half registers it on the running chain. Every other constant is an identifier that stored
facts are read with (mode flags, entry rules, kinds, ids); the identity covers it, so changing one is a schema change
the box refuses on a running chain. A tune sets the family line's `since` in `NATIVE_RELEASES` to its release, so the
new client reads only games on its numbers; players' clients reload on their own, since a client refuses a game pinned
past the release it was built for. This command rehearses one on the dev chain with the deploy's own steps: it runs the
box half (`pnpm run deploy dev`), waits for the game's next day start, snapshots the game's facts from Herald's
checkpoint (`deploy/release/game-facts.ts`), runs the Cloudflare half, which advances the running game and opens the
release for new games, then snapshots again once the checkpoint pins the game to the new release. It prints every fact
that changed and exits 1 when a change is outside `GameRelease.release_id` and the `--expect` list; players' own moves
between the two snapshots show up there too. It refuses (exit 2) a game already on the commit's release. A rollback is
the same command on a commit that restores the previous numbers under the next release id.

## Season

```sh
pnpm run season dev "$HOME/.realms-dev"
```

This reads the existing private directory without migration: `inputs.json`, `keys.json` and `secrets.json`. It puts the
saved dates of this commit's season in the calendar. Until the season opens, a rerun with other dates in `inputs.json`
moves it; once it has opened, other dates are refused. It makes no ledger deposit. Clear the retired production ledger
address and deployment block before fresh setup.

## Pre-registration draw

After day 4 of the season, list who earned tickets, check the list by hand, then number the tickets:

```bash
pnpm preregistration list --env production --private "$HOME/.realms"
pnpm preregistration tickets --env production --private "$HOME/.realms"
```

A ticket needs a pick made before the season opens and 3 of the first 4 daily quests. A friend counts when they joined
by the link from the day the season's dates were put in the calendar, and earned their own ticket. Do not set them
before pre-registration opens: that day is the first one that counts. Moving the dates keeps it. The calendar numbers a
season by its start, from `FRONTIER_SEASONS` in `config/source/frontier/season.ts`.

`list` only reads: the calendar, the identity database and Herald. It writes `preregistration-list.csv` in the private
directory, with the accounts that share a mailbox, browser or device grouped first and the oldest of each group kept.
Change `Keep` to yes or no and save it as CSV, then run `chmod 600` on it. `tickets` reads that file alone, counts every
ticket again without the removed accounts and writes `preregistration-tickets.csv`, one numbered line for each ticket.
Neither file holds an email address. `list` never replaces a list that is there.

## Alerts

Production's setup asks for an alert email (`alertEmail` in `inputs.json`) and installs it on the status monitor with
the Resend key. Dev has none and sends no alert email: its Resend quota is shared with sign-in codes.

The status monitor probes every minute. It emails only when the client (`play`), sign-in (`accounts`), game launches
(`launch`) or a world (`shard:…`) has been **down**, not slow or behind, for ten minutes in a row; components that cross
that mark in the same minute share one email. Their recovery is one more. At most four emails go out in any 24 hours,
because the same Resend account sends sign-in codes. Each email holds its place until a day after an hour past the last
time it was handed to Resend, which covers a send delayed by a Resend outage, a slow send, or one whose answer was lost;
the fourth says the earliest time email can resume, and the status page shows everything meanwhile
(`apps/status-monitor/src/alerts.ts`). What each alert means and the first commands to run: [ON-CALL.md](./ON-CALL.md).

## Teardown

```sh
pnpm run teardown dev
pnpm run teardown production /opt/athanor/backups/NAME
```

Production always names the backup the box verifies first; dev may name one to rehearse that path. The box stops its
Compose project, removes its volumes and run directory, and preserves deployment logs in `/opt/athanor/logs`. It leaves
Cloudflare, the directory row and the mainnet ledger alone: the next `deploy:cloudflare` replaces the row, and a shard
decommissioned without a redeploy is unlisted with `DELETE /api/directory/shard` as the operator, which a rerun repeats
harmlessly. Teardown output has its own mode-0600 log there. A new chain takes its environment's `chainName` from
`environments.json`; a running one keeps the name in its run directory. Services remember how far they read a chain by
its name, so a named chain is made once and upgraded after that: once the directory lists it, deploy refuses to make it
again and teardown refuses to remove it. Until then both still work, to rehearse. Both only read the directory, and stop
when they cannot. A run directory that holds a chain's restored `data/` is continued, not made: that reads no directory.

A shard removed after a backup is stopped and kept as `SHARD-kept`, on dev as on production. Dev's without one is
deleted, and so is, after its own backup, the shard that stands in a kept one's place.

## Restore

```sh
pnpm run restore dev /opt/athanor/backups/NAME
pnpm run restore production /opt/athanor/backups/NAME
```

Brings the environment's chain back from a backup, on the same box or a new one: it puts the copy in place, then deploys
this commit on it. The commit must know the releases the copy holds. The copy lies on the box, and its `restore-test`
passed there ([deploy/shard](../shard/README.md#operations-back-up-and-restore)). A chain that still makes blocks is
refused and kept, even when only its services are down: deploy again instead. The files a restore replaces stay on the
box as `*.set-aside-*`, until the operator deletes them. A restore stopped halfway is run again; once its node runs,
deploy finishes it.

A chain whose node does not start is [repaired](./ON-CALL.md#a-node-that-does-not-start) first: a restore replaces it.

Blocks made after the copy are lost, and with them what players did in those blocks. The value relay remembers how far
it read: it then stops on `confirmed_head_regressed` or `confirmed_block_changed` and pays nothing until the operator
resets it ([ON-CALL.md](./ON-CALL.md#relay--value-relay)).

## A change of season

```sh
pnpm run season-change production "$HOME/.realms-production"
pnpm run season-change production "$HOME/.realms-production" --step NAME
pnpm run season-change production "$HOME/.realms-production" --step NAME --go APPROVAL
```

Moves an environment from a season's own chain to its permanent one. The first form changes nothing: it reads the box,
the site, the calendar and the carry, and lists every step in order with its state and its way back. The second runs the
next step, and only that one, then checks it. The order lives in `season-change/steps.ts`; a step asked before its turn
is refused, and a step stopped halfway is the next one again until its commands end, whatever already shows.

Step `ready` comes first and names, each with its reason, everything a later step would refuse without; the first form
shows it too, so run that days before. It is asked again before every step until the season's own shard stops. One thing
is asked later, by `co-signer` itself: a changed file in the box's `/opt/eternum`, which it names, since git would
refuse to move that checkout to this commit. Two things take time to prepare, both on the exact commit production
deploys: Herald's load test, passed on the machine that runs the change, and the release record, with N that commit's
last release:

```sh
bun contracts/l3/world-native/scripts/stored-layouts.ts --registered REALMS N
```

On production `ready` also builds Season 1's Glory from the archives as this commit would carry it, and refuses any
total but `CARRIED_GLORY` of `apps/realms/scripts/season-one-carry.ts`: the season's Glory at its real value, without
the one account that has no Realms id. `check`, `send` and `read-back` compare the plan with the same total. A refusal
names what the archive holds, what the plan carries and what was expected.

`ready` also refuses while the commit's node settings differ from `season-change/provable.json`, and that part is asked
again until the end: the chain has to be able to take proofs later, and the node to reopen after a crash. Step `proof`
reads the same values from the running node, then every block: protocol 0.14.2, an empty block 0, and no transaction
that signs a gas price or a tip. One that does can never be proven, nor can any block after it.

Step `os-copy` keeps a copy of the chain's first blocks for the check by the Starknet OS, which runs later and
elsewhere. The node can undo about 10,000 blocks, so the copy has to be taken within 9,000 blocks of block 1, 2 h 30.
After that the step says so, takes none and lets the change go on: later blocks can still be proven, the first ones
never. On production it follows `co-signer`; on dev it follows `opening`, to be run once somebody has played. It holds
the chain's VRF key: delete it after the check. It counts once it passed its restore test; asked again, the step takes
an unfinished copy anew.

Step `blitz` names the game the calendar just opened as Blitz's season, or does nothing when `blitz` is `false`. Its
game id comes from the directory. Swords and shields are sold only in that game, so `season-change.json` has to say
which it is: without `blitz`, step `ready` refuses.

On production, steps `expiry` and `backups` set up the hourly backup once `/opt/eternum` is at this commit: first the
bucket's rule that deletes hourly copies after a day, then the box's service and timer. Step `backups` ends once a first
copy is made, tested and sent; that copy removes the finished season's `nightly-` folders from `/backup`, so the way
back is the final copy. The rule needs wrangler's own login (`wrangler login`), not the private directory's token. Step
`alarm` then installs the payout alarm's service and timer the same way, and is done while the timer runs and its last
good check is under two minutes old.

Step `results` holds back the removal of the running copy until the site players open carries the season's saved board.
It reads the live client's own files; nobody sets it. Steps `site` and `list` publish this commit's client, so a commit
whose client carries the board leaves players without those results only from `unlist` to `site`.

Step `remove` stops the season's own shard and keeps its data on the box under the name `SHARD-kept`: nothing is copied,
so it takes no more space. It waits until the copy beside makes blocks and equals the shard row by row. Its approval
holds for the UTC day it was printed. Until step `chain`, `pnpm run final-copy put-back production` starts it again;
step `remove-copy` deletes the kept data with the running copy.

Six steps need the owner's go: stopping the season's own shard, opening the site on the new chain, Glory and skins,
naming Blitz's season, Fragments, and deleting the running copy with the kept data. Every step with no way back is among
them. The go for the shard, the site and Blitz holds for the UTC day it was printed. Without `--go` such a step does its
dry run and prints the approval to give. A carry's approval names the exact plan that was checked, so a plan made again
after the owner read it is not sent. An account its player deleted since is set apart with its amounts, in the plan's
file ending in `.deleted`, and the rest is sent; any other refusal stops the step and is counted by its reason.

`season-change.json` in the private directory names what the change uses:

```json
{
  "backup": "/opt/athanor/backups/season-1-final",
  "replacedGuardianKey": "0xPUBLIC_KEY",
  "archives": { "seasonOne": "DIRECTORY", "seasonZero": "DIRECTORY", "devconHolders": "FILE" },
  "blitz": true
}
```

`pnpm run device-guardian production PRIVATE_DIRECTORY` prints the public key in use. The new season's dates come from
`inputs.json`. A step that needs the box while a backup holds its lock is refused: ask it again.

## A final copy

```sh
pnpm run final-copy close production
pnpm run final-copy take production /opt/athanor/backups/NAME
pnpm run final-copy start production /opt/athanor/backups/NAME
pnpm run final-copy compare production /opt/athanor/backups/NAME
pnpm run final-copy remove production
pnpm run final-copy put-back production
pnpm run final-copy delete-kept production
```

`close` refuses every write and keeps the reads; `reopen` lifts it. `take` captures the closed shard, proves that the
copy restores and verifies, and on production sends it to the bucket. Only then it keeps the shard's own settings in
`taken-NAME`, beside the run directory, with `taken.json`: without that file the copy is not taken, and `take` goes on
where it stopped. `start` runs that copy from those settings on the same box as a second shard, `PROJECT-beside`, so its
rows can still be read once the environment's own shard is gone, and again after `remove`. It answers on loopback only,
Herald on 18081 and the node's RPC on 18080, and takes no writes. `compare` needs both shards closed and the first still
at the copy's head: it counts every row their databases hold and every row their Heralds serve, names what either lacks,
and names each table Herald refuses to serve whole. Only an equal copy leaves `compared.json` in its run directory.
`remove` deletes the running copy and its volumes, never the backup. `put-back` starts the shard a teardown kept, and is
refused once another chain stands in its place; `delete-kept` deletes it, and only once such a chain runs. Each is safe
to run again.

## Private state and recovery

The private directory must be outside the repository, owned by the running user, mode **0700**, with every file mode
**0600**. Symlinks, repository paths and shared modes are refused. Keep a secure offline backup of this directory. Never
paste its contents into a terminal command, issue, log or chat. Do not run the command under a shell tracer.
`--no-env-file` prevents automatic dotenv loading. Subprocess failures preserve their output in a private log and print
its path; wrangler file logging goes to `/dev/null`, and the Starknet library logger is disabled at startup. Public
dates, addresses, step names and fixed progress messages are the only deployment output. Each inspection is announced,
including dry runs; metadata reads and transaction-confirmation waits announce themselves before waiting. No timer or
spinner runs.

Rerun the same command and directory after interruption. Chain/Cloudflare/GitHub/box reads are the checkpoints;
transaction intents keep their nonce across lost RPC responses, and deterministic salts keep deployment addresses fixed.
Calls are always recomputed. A saved hash is awaited before any resend. If its receipt is still explicitly absent after
30 one-second retries, the command retries with the same nonce; an unrelated read failure stops it. A successful receipt
is never resent. Normal confirmation waits require acceptance on L2 or L1, not pre-confirmation. If recovery finds only
a pre-confirmed receipt after its bounded wait, it stops as pending without resending. A confirmed revert permits a new
nonce. A changed artifact or constructor is refused after an address has been pinned. Do not delete private state to
retry: that would generate different accounts. Restore its backup. The process lock prevents two simultaneous runs from
sharing an account nonce.

If a calendar phase's start has passed but its end is still in the future, rerun with the same dates. For future
seasons, edit the two dates in `inputs.json`, then run season; the calendar replaces its ended phases with the season
this commit's rules play (`FRONTIER_SEASON`, `config/source/frontier/season.ts`). The same edit moves that season while
it has not opened. A running season is never replaced. If a production collection or rating token needs an upgrade, its
cold owner must complete the reviewed upgrade first; this command grants no new upgrade power and never obtains the
upgrade key.

Declarations, contract deployments, transfers and successful setup cannot be undone. Check the public book, roles and
two displayed dates before applying. A wrong published contract or immutable preset causes a refusal; changing private
state does not repair it. D1 migrations and DNS also affect running services: keep the former active shard’s retained
data for recovery.

Dev chest metadata uses the public test CID already committed in
`contracts/l2/collectibles/ext/scripts/deployment/data/example.json`. All five chest bands and the test cosmetics use
that sample; the owner supplies no picture URLs. Production metadata stays with its existing collections. The account
class is the OpenZeppelin v0.17 class documented by
[Starknet.js](https://starknet-js.com/docs/guides/account/create_account/); the command verifies its declaration on
`SN_MAIN` before generating keys or requesting funding.

Tests use deterministic throwaway keys and mocked RPC, subprocess and Cloudflare responses. They send no mainnet
transaction and read no live private key:

```sh
pnpm test:deployment
python3 -m unittest discover -s deploy/athanor/scripts -p 'test_*.py'
```

## Remove unused GitHub secrets

A push to `next` deploys nothing. No workflow publishes images, Workers, the client or the docs. The deployment command
never reads or writes GitHub secrets or environments. GitHub holds source commits and production validation results
only.

The owner can delete these stored deployment secrets from repository and environment settings; none has a workflow
reader: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `L2_RPC_URL`, `BETTER_AUTH_SECRET`, `OPERATOR_TOKEN`,
`RESEND_API_KEY`, `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY`, `DISCORD_CLIENT_ID`,
`DISCORD_CLIENT_SECRET`, `LAUNCH_DEPLOYER_PRIVATE_KEY`. If copied by an earlier deployment, also delete
`LEDGER_OPERATOR_PRIVATE_KEY`, `LEDGER_OPERATOR_ADDRESS`, `SHARD_LEDGER_OPERATOR_PRIVATE_KEY`, `PAUSER_PRIVATE_KEY` and
`PAUSER_ACCOUNT_ADDRESS`. Keep the actual Worker secrets in Cloudflare; this is removal of their unnecessary GitHub
copies. The command does not perform these deletions or call `gh secret`.
