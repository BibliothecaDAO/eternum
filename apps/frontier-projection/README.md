# Herald

One Herald serves every game on a shard. The pinned Athanor crate owns the listener, Madara subscriptions, decoding,
confirmed rows, reversible overlay, replay and writer handover. This binary projects Frontier history in the same SQL
transaction and publishes its player views after commit. Its scope and directory indexes reference the engine's rows.
Players receive scoped snapshots, ordered diffs, transaction outcomes and heads over one WebSocket. The relay and
co-signer read confirmed rows through HTTP.

The native release manifest identifies domain addresses and codecs. Generated schema artifacts describe keys, member
ownership and recursive Cairo types. An address remains authoritative through a compatible class upgrade; unknown event
shapes are explicit ingestion faults.

## Run

```sh
NODE_RPC_URL=http://127.0.0.1:5050/rpc/v0_10_2 \
HERALD_PUBLIC_RPC_URL=https://rpc.example/rpc/v0_10_2 \
ATHANOR_RELEASE_FILE=/absolute/path/to/athanor-release.json \
NATIVE_WORLD_MANIFEST=/absolute/path/to/native-manifest.json \
DATABASE_URL=postgres://realms:realms@127.0.0.1:5432/realms \
PORT=3003 \
HANDOVER_DIRECTORY=/tmp \
cargo run --release --locked --manifest-path apps/frontier-projection/Cargo.toml
```

Use one database per shard. The release file lists deployed games including `frontier` and their world addresses. The
RPC URL determines the upstream WebSocket URL. The native manifest carries the shard record the deployer writes (chain
id, account class, identity contracts); Herald refuses to start when its node reports another chain id. The public URLs
are what browsers reach, served in `/manifest`. Each confirmed batch commits the changed rows, cursor, events and
Frontier history. Back up the entire database. The shard initializer publishes the release file beside the native
manifest and preserves other deployed games. Use a fresh database for the first deployment on a reset shard. For
recorded fixtures, pipe the decompressed version 2 checkpoint into `herald import <height>`. The read-only
`herald export` command prints the chain and height on one line and the Frontier checkpoint on the next. It supplies the
release progress comparison.

`HANDOVER_DIRECTORY` is an existing directory every Herald of one world shares. One started while another serves takes
its place without a gap: it catches up and builds the same streams beside it, receives their numbering at one block,
opens the same port and only then does the one before close. A client reconnects with its `epoch` and `seq` and is sent
the diffs it missed, not a new snapshot. If the new one stops at any step, the one before serves on. Both use the same
tables meanwhile, so a change to them may only add: `src/layout.rs` holds every one, and removes only when a Herald
starts with no other serving.

## Client endpoints

Set the optional `CORE_HOST` in the Compose environment and preserve the Host header at ingress to serve Core routes
without the `/v1` prefix on that hostname. While deployment is pending that host returns 503, including for `/manifest`.
Other hosts keep Frontier routes. Run `bash apps/frontier-projection/check/run.sh answers` with the pinned recording to
verify both current and gzip v2 checkpoint upgrades against the manifest's retained schemas.

The same listener serves `/v1/manifest`, `/v1/games/{slug}/snapshot` and `/v1/stream`. For example, subscribe to
`/v1/stream?slug=zkube&model=PlayerProfile&gameId=0` for zKube profiles. Run
`bun apps/frontier-projection/check/readers.ts` after the release build to exercise both games from one receipt.

A shard is addressed by its Herald's URL; Herald serves one chain, so routes carry no chain segment.

- `GET /manifest`: chain id, release schemas, one public stamping RPC URL, account/guardian pins, play gas bound and
  contracts
- `GET /health`
- `GET /games`
- `GET /games/<game_id>/snapshot?models=SliceRules,Structure` (without `actor`: models named, 100,000 rows at most,
  `SNAPSHOT_ROW_LIMIT` in `packages/core/src/sync/herald-http-limits.ts`)
- `GET /games/<game_id>/snapshot?actor=<account>`
- `GET /games/<game_id>/leaderboard`
- `GET /games/<game_id>/history?model=StoryEvent&limit=50&before=<next_cursor>`: newest first, one index range per page;
  each page names the `next_cursor` of the next older one (null on the oldest). No offset, no total
- `GET /games/<game_id>/review/snapshot`
- `GET /games/<game_id>/sites/<entity_id>`: one Frontier site's row (kind, place, starting guard) wherever it stands,
  outside any actor's scope; 404 for an entity that is no site. The Feed names a far fight's beast from it
- `GET /games/<game_id>/stats`: a listed game's public figures, cached an hour: its players and settled realms as
  `GET /games` counts them, its confirmed transactions that left a timed story or battle (counted once each), by UTC
  day, and its tiles explored and battles
- `WS /games/<game_id>?actor=<gameplay_account>`

The server sends `hello`. The client answers `resume{epoch,seq}` with its last applied boundary; an empty epoch requests
a snapshot. A retained boundary replays later messages, and no snapshot is built. An expired or different epoch returns
a model-chunked snapshot followed by live messages after that atomic boundary.

Selecting an actor sends `select_actor{actor}` on the existing socket (`actor: null` returns to spectating). Herald
answers with one atomic `scope` replacement of actor rows, retaining shared game configuration. Transaction outcomes
reach their actor only. Each actor has its own replay sequence.

For games with expedition epochs, the subscription contains the player's realm, current armies and regions occupied by
those armies. With no army, the current surface region is available for muster. A new day removes the previous day's
armies, sites, tiles and rewards, while home production remains. Incoming rift producers belong to the receiving home
until Cairo settles their final output, including after the expedition ends; their old map sites and tiles are excluded.
HTTP snapshots apply the same `actor` scope; one that names no actor holds the models it names in the whole game, every
row but an actor's own, which the server-side readers count from (the payout relay, co-signer and monitor, the day-open
mail), and is refused past `SNAPSHOT_ROW_LIMIT` rows so no read builds the whole game. Scope membership retains keys
only; current facts remain in the confirmed fold and its provisional overlay. Scope is for relevance, not access
control: the actor is not authenticated, and every fact is public on the shard's RPC.

## Fold and recovery

Confirmed receipts are authoritative. Pre-confirmed receipts are provisional and deduplicated by transaction/event
identity. A confirmed head resets the overlay and rebuilds it from the current pre-confirmed block. All domain events in
one transaction are validated together before any of its rows become visible.

Malformed pre-confirmed receipts are rejected atomically and counted without killing the subscription. An incompatible
confirmed receipt halts the authoritative fold explicitly; skipping it would publish incomplete game state. Transaction
messages retain each transaction's outcome, including applied gameplay and recorded rejection.

Current facts live in the fold and the client's native store. Immutable story history may have a SQL read model, but it
is not a fallback source for current rows. A game's review snapshot freezes once after finalization, with its frozen
marker persisted across restarts.

## Checks

`check/run.sh answers` (`build.sh herald-rs`) runs the built binary on a recording of production (kept outside the
repository, pinned by `check/data.sha256`): a restore and 3,000 replayed blocks, live heads, an overlay of real
pre-confirmed receipts, ten handovers under live clients, a finished Frontier game, every release's rules, a cut
database and a block it must refuse. The answers are hashed by route, table and stream into `check/golden.json`; a
change that means to alter an answer, and a new release, whose rules the file does not hold yet, rewrite it with
`build.sh herald-rs-write`, so the review shows which answers moved. Each run leaves the digest and first thousand
characters of every answer in `$FLOW_TMP/herald-rs/answers`: two runs' files name the path and the block that moved.
`check.ts --whole '<group>'` keeps that group's answers whole, to find the row.

`check/run.sh load` (`build.sh herald-rs-load`) judges its speed, memory and processor time under up to 10,000 stream
clients on the same recording, so it runs alone on its machine, once, on the commit meant for a deploy: no landing runs
it. A run that passes leaves a record of its commit's files beside the recording (`check/load-proof.ts`), and a deploy,
dev's or production's, refuses a commit without one, whatever changed.

`check/readers.ts` needs no recording: it runs the value relay's shard jobs, the Deep alerts and the deployer's identity
wait against the binary, checks that the public documentation names every public route Herald serves and no other, and
asks for each of them.
