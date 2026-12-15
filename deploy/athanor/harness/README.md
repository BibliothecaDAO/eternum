# Player-signed bot runs

The supported launch formats are Blitz (preset 2) and Frontier. The long-format Eternum presets 3 and 103 and their
faith, market, trade and raid commands are retired from this release. `lab:harness` plays Frontier and
`lab:harness:blitz` plays Blitz. Each game is encoded with its own release schema.

## Bots in a Blitz match

Opponents for a person to play against, from the start of one match to its end: a bot for every realm of the preset's
map but one. Nothing they do is a figure about the game's balance.

1. `pnpm lab:harness:blitz --accounts` makes or finds the bots' accounts and prints each bot's name beside its game
   account address. Put those addresses and the person's in the match's `blitz.players` list in `games.json` before the
   match is opened: the seat list is recorded when it opens and never changes.
2. `pnpm lab:harness:blitz --game-id <id>` plays that match. It waits for the start, plays to the end, writes its report
   and exits.

Both need `HERALD_URL` (the shard's Herald), `IDENTITY_URL` (the environment's identity API, ending in `/api`) and
`OPERATOR_TOKEN` (`operator` in `secrets.json` of the environment's private directory). The bots' keys are derived from
that token, so nothing is stored and the same token always finds the same accounts; a rotated token needs new bot names
in `blitz-bots.ts`. The client shows a bot by its default player name; the printed list says which is which.

`blitz-bots.ts` holds the bots: name, favourite troop and boldness, the share of an army one will spend to win a fight.
`blitz-orders.ts` holds the rules they play by, first that applies, read only from the facts the client shows a player.
A bot raises the mine and the army building of its own troop in pairs once the castle opens both, keeping as many of
each a level below, and orders higher troops with half of what it holds once every army place of its realm is filled. It
fields no second army of Scouts unless Scouts are its own troop, so its other places go to the troop it fights with.
From the Kingdom on, a bot's strongest army stays home and grows until it can win a hyperstructure alone. At most two
bots march on the same player at once. A bot acts once every few seconds and no two start an order together. A refused
order rests for a minute; an error ends that bot's turn alone.

`pnpm lab:harness` uses each bot's approved device to sign one v3 `Games.play` invoke at its RPC nonce. The manifest
supplies the immutable gas bound. The public proxy adds the randomness proof. There is one action in flight per account
until the receipt and that bot's Herald transaction barrier both finish. Library rejection inside a successful invoke is
reported with the game's reason. A lost submission response is observed by its precomputed hash; the harness never
advances that account to another nonce while its outcome is unknown.

Account creation retains the identity service's bot-device approval route. Bots join through `HARNESS_ADMIN_RPC_URL`;
player traffic uses `--rpc-url` and the matching Herald manifest. Administration belongs on the private node, while
gameplay goes through the public proxy. The harness creates no game; it plays the directory's Frontier game.
`NATIVE_WORLD_MANIFEST` must include `shard.chainId`, `shard.vrfPublicKey` and `shard.l2GasBound`.

`pnpm lab:harness:test` resolves workspace sources through this directory's tsconfig, so tests and workers use the
checkout's command bindings rather than another checkout's built packages. Run commands under
`flock /tmp/eternum-client.lock` on a shared development machine.

## Ops timing commands

`pnpm lab:harness:burst --out <public-result.json> --receipt-checkpoint <checkpoint.json>` releases 2,000 ordinary
signed invokes with the spike's warmed worker barrier. The built-in `wave-fixture.ts` plays the directory's Frontier
game with approved accounts, each player's Herald client, generated command and domain assertions. `heraldConfirmations`
comes from `connectHarnessGameClient`. No spike contracts, probe counters, simulations or synthetic forwarded IPs are
used. Setup requires the normal harness identity environment. `--fixture <module.ts>` supplies another typed
`WaveFixturePort` for a different registered preset or action route.

## 96 bots

`pnpm lab:harness:96:frontier` plays all 96 bots in one Frontier season with six workers. Each prepared account is
checked once, assigned to its own worker group and reads its own Herald store. Duplicate accounts, duplicate bot IDs,
missing participants and mismatched game assignments fail before workers start. Prepared credential files remain
private; public result files contain neither device keys nor signed bodies.
