## Environment L2

The environment address book (`contracts/common/addresses/dev.json` or `mainnet.json`) supplies the L2 chain. Wallet
proofs, Realm ownership and chat slot reads go to the marketplace's RPC relay (`MARKETPLACE_API_URL` + `/rpc`, the
provider the marketplace uses) and to `L2_RPC_URL`, which must be the chain's HTTPS Alchemy endpoint, when the relay
does not carry the chain's answer (down, slow, rate limited, or an unsupported method). Rating reads scan events, which
the relay does not serve, so they use `L2_RPC_URL` only. Redirects are refused. The Worker checks the provider's chain
before reading contracts. A missing or invalid setting fails environment initialization, and a proof naming another
chain is refused before signature verification or nonce consumption. Deployed accounts retain contract verification;
offchain verification still requires confirmed absence and allow-listed deployment data.

The Realms collection and rating token come from `contracts/common/addresses/dev.json` or `mainnet.json`, selected by
`ENVIRONMENT`, like the ledger. Both environments run on mainnet. Staging uses `dev.json`: its own ledger, test token,
rating token and collections, and the real Realms collection. Production uses `mainnet.json`. No missing dev address
falls back to production. Realm holdings have one reader, `server/realm-holdings.ts`, reached by the relay through the
private `ValueIdentity.holdsRealm` and `heldRealmsWithMaps` bindings. A holder check, which grants the Realm, is the
chain's live `owner_of` only, so a sale the marketplace index has not seen yet never credits the seller; a check the
chain does not answer is a retry, not a refusal. The wallet's Realm list for the picker comes from the marketplace index
(`MARKETPLACE_API_URL`) and has no chain fallback. Rating readers live in separate Worker deployments; every token
lookup selects the environment book directly.

The client and Workers share the address book through `environmentL2`. The deployment workflow does not override its
chain or ledger. The `L2_RPC_URL` secret serves the Worker's Starknet reads and the browser build. The `EVM_RPC_URL`
secret, also required, is an Alchemy URL whose key reads every EVM network the shop offers (`server/evm-nodes.ts`); a
missing or invalid one fails environment initialization. Each sign-in provider (Google, Apple, Discord, X) is offered
only when both its credentials are configured, and one set alone fails the environment; email code sign-in uses the
required Resend key. The deployment script supplies the required generated VAPID pair; the push contact, notifier
interval and account class are code constants. Operators configure and deploy the environment.

## Shared links

A player's post of a moment (today, a Frontier day from its day-done card) carries the player's own link for that
moment, `/s/<code>` (`@realms-world/identity`'s `ShareKind` and `sharePath`). `POST /api/shares` makes it once per
player, kind, game and moment and hands back the same code after; `POST /api/shares/invite` makes the player's one
invite link, ready before they hold a Faction, and answers it with the Faction its sharer plays now (no `aspect` while
Herald cannot say); `POST /api/shares/<code>/posted` records that the player opened the post. The landing posts
`/api/shares/<code>/visit` (public, on the per-client budget), which keeps the browser's first visit under its browser
id (the same cookie the referral check reads, given at the visit when the browser has none), with the tag the link
carried (`{ via }`, the link's own `?via=`: `x` from Post on X, `system` from a phone's Share), and answers who shared
which moment. An invite names the Faction its sharer plays when it is opened: in the open Season game, else the one they
picked before the season, else none (the friend picks); while Herald cannot read it the visit is kept and names no
`moment`, and `GET /api/shares/joined`, which founding reads, answers `503 aspect_unavailable`. Links shared under the
earlier per-game invite keep working and resolve the same way.

A friend joins through one claim, `POST /api/seal-code` with a share code: typed in the code field, or carried by the
landing, which keeps the first code its browser opened and posts it once an account is signed in there (at once when one
already is), again only while identity cannot answer. The claim joins an account in its first `INVITE_CODE_DAYS` days
(`@realms-world/identity`) with no referrer and no beaten Veil boss, never the sharer's own and never an account on a
browser the sharer was signed in on, once, dated when the account was made; a Herald that cannot say whether the account
beat one answers `503 season_unavailable`. A join counts as activated the first time one of the account's homes has
beaten its Veil boss in any of the listed shard's open Season games, as its Herald's `VeilBoss` rows say, whatever kind
of link brought it (a shared day or the invite). Only games that have not ended settle. A Herald that cannot answer
leaves its joins for the next read. A sharer's tally read settles that sharer's activations; the operator's report and
the minute cron settle every one.

Every activated friend pays the link's sharer and the friend `FRIEND_FRAGMENTS` each, once ever, in the game the friend
beat the boss in, and the sharer `LEADER_EXTRA_FRAGMENTS` more in the same payout while a referral leader, with no cap
(in `packages/types/src/constants/shop.ts`). One person counts once: a friend on a browser or a mailbox of the sharer's,
or of any friend already counted for anyone, activates but pays nothing; a refused payout counts nobody. An unpaid
payout is always sent to its own game, ended or not: the chain keys a credit by game, so only that game can say it took
the credit, and its refusal alone lets the friend's first boss in an open season pay it there. One already paid is never
paid again. The two sides are two `share_payouts` rows, written together and delivered apart, each with its credit's id
on chain (`friend:<friend>` for the sharer, `invited:<friend>` for the friend), and a deleted account loses only its
own. A sharer who deleted their account before the friend's boss leaves nothing to pay, since what told one person from
two went with it. Settlement sends unpaid rows to the relay's `ValueOperator.creditFragments`, which calls
`credit_fragments`, and marks a row paid once the relay accepts it. A refused or lost delivery is retried on the next
settle, and the chain pays an id once. A visit from the sharer's own browsers is never counted. A friend who opens the
link in one browser (X's in-app browser) and signs up in another is not the link's unless they type its code: the
landing keeps the code in the browser that opened it.

The link unfurls as its own. The Worker also takes the app's `/s/*` route. It serves the page the host serves, with its
title, description and address saying who shared which moment (`SHARED_MOMENT_WORDS`), and its `og:image` and
`twitter:image` naming the link's card once the sharer published one. The share sheet makes the card into a JPEG on the
device as it opens and publishes it (`PUT /api/shares/<code>/card`, the sharer only, at most 1 MB) only when the player
presses Post on X or Share; a sheet closed without that press publishes nothing. The card is kept in R2 (`SHARE_CARDS`,
the bucket its wrangler environment names, which setup creates) and served at `GET /api/shares/<code>/card` while its
link exists (a deleted account's links cascade, and its card is then refused whatever R2 holds), with a one-day public
cache. Publishing again replaces it. Until the card is kept, or for a code no link has, the page's own preview stands. A
crawler that read the link before its card landed holds the game's preview for as long as it caches the unfurl.

What a link exposes to anyone holding it: the sharer's current public name and the day (page title, landing, visit
answer), and once published the card's pixels (name, portrait, day, closing rank and move, up to 18 fight and find marks
and the six day totals). No map position, email, wallet address, key or event time. The code is unlisted, not an access
control.

- `GET /api/shares` (signed in): the account's
  `{links, posted, visits, joined, activated, friendsPaid, fragmentsEarned}`, its joins settled first; the minute cron
  delivers the payouts they earn.
- `GET /api/operator/shares` (operator token): every moment's funnel (`moments`: kind, chain, game, moment and its
  counts; every invite is one row, with no chain, game or moment), first visits from others' browsers by the tag their
  link carried (`firstVisitsByTag`: `x`, `system`, and null for none), the sharers who brought the most (`topSharers`,
  `TOP_SHARERS` in `server/shares.ts`), `settledAt` and `unsettledJoins`, the joins whose Herald could not answer. A tag
  names the button that made the link, not the app that carried it, and posts are not counted per tag, so visits by tag
  are not a rate per post.

```bash
curl -s -H "authorization: Bearer $OPERATOR_TOKEN" https://<identity origin>/api/operator/shares | jq '.moments[:7]'
```

## Referral leaders

A referral leader is one from the moment they are added until they are removed, in every season. Each friend of theirs
who beats a first Veil boss meanwhile pays them `LEADER_EXTRA_FRAGMENTS` on top of `FRIEND_FRAGMENTS`, in the one friend
payout (Shared links, above). The tables of Season 1's dollar bank (`referral_friends`, `referral_bank`, and `closed_at`
and `fixed_cents` of `referral_leaders`, migration 0073) stay as its record: only an account's deletion writes to them.

- `GET /api/operator/referral-leaders?name=<player name>` (operator token): the account with that name, whatever its
  case, as `{realmsId, name, leader}` (`404 unknown_account` for none): the way to find the `realmsId` the routes below
  take.
- `POST /api/operator/referral-leaders` (operator token, `{realmsId}`): makes the account a leader and mints them
  `LEADER_SEAL_CODES` Season Pass gift codes in the open Season game, ids `leader:<realmsId>:<n>` (once, however often
  it is sent; `409 no_season_game` while none is open). `DELETE` with the same body ends it: their next friends pay
  `FRIEND_FRAGMENTS`.
- `GET /api/shares/friends` answers a leader's `leader: {codes}` (the events of their own codes in
  `GET /api/seal-code/gifted`) beside their friends. Each friend carries their `realmsId`, the id Chat knows them by.

```bash
id=$(curl -s -H "authorization: Bearer $OPERATOR_TOKEN" \
  "https://<identity origin>/api/operator/referral-leaders?name=<player name>" | jq -r .realmsId)
curl -s -X POST -H "authorization: Bearer $OPERATOR_TOKEN" -H "content-type: application/json" \
  -d "{\"realmsId\":\"$id\"}" https://<identity origin>/api/operator/referral-leaders
```

## Operator credits

- `POST /api/operator/credits/{fragments,pack,direct-seal}` (operator token): credits a player by hand, as the rehearsal
  and playtest rewards do (`infra/s1-playtest/distribute.py` in the lanes evidence), through the relay's `ValueOperator`
  binding that settlement uses. Bodies: `fragments` `{chainId, gameId, realmsId, id, amount, label}`, `pack`
  `{chainId, gameId, realmsId, id, packId, label}`, `direct-seal` `{chainId, gameId, realmsId, id, label}`. The relay
  checks each body and answers its own refusal; the chain pays an `id` once. `label` (the reason the player reads, such
  as `S1 playtest`) is required; each credit is recorded once it lands and listed in the player's purchases and rewards
  (`GET /api/account/history`).
- `POST /api/operator/awards` (operator token, `{chainId, gameId, realmsId, id, kind, label}`, `kind` `seal` or
  `welcome-pack`): gives a Seal or a Welcome Pack under an award id, credited to the game when the player does not hold
  it, else a gift code they own. Each distinct `id` gives one; a resent `id` writes nothing new.

```bash
curl -s -X POST -H "authorization: Bearer $OPERATOR_TOKEN" -H "content-type: application/json" \
  -d '{"chainId":"0x1","gameId":7,"realmsId":"0x2","id":"playtest:fragments:ada","amount":500,"label":"Playtest"}' \
  https://<identity origin>/api/operator/credits/fragments
```

## Free Season Pass codes

- `POST /api/operator/seal-codes` (operator token, JSON `{label, count, expiresAt?}`): mints `1..200` formatted
  (`XXXX-XXXX`) Season Pass codes for `label` (`[a-z0-9-]{1,40}`, optional future Unix `expiresAt`), stores only their
  HMAC-SHA256 hashes keyed by `BETTER_AUTH_SECRET` in D1, and returns the plaintext codes with
  `cache-control: no-store`. Codes are derived deterministically from the operator secret and `label`, and inserted with
  `ON CONFLICT DO NOTHING`, so retrying a dropped request returns the exact same codes without adding rows. Reusing a
  `label` with a different `expiresAt` or after rotating the operator secret is refused with `409`
  (`label_expiry_mismatch` or `label_key_mismatch`) and inserts nothing. Changing `BETTER_AUTH_SECRET` voids every
  operator code not yet redeemed, as it signs every player out: their keyed hashes no longer match and their label can
  no longer be topped up. Mint a new label for the codes still owed; gift codes are re-hashed when their buyer next
  opens the gift list.
- `GET /api/operator/seal-codes` (operator token): returns `{labels: [{label, issued, redeemed, remaining, expired}]}`
  grouped by `label`.
- `GET /api/seal-code/gifted` (signed-in buyer, optional `?chain=&game=`): mints the buyer's own confirmed
  `GiftSealPurchase` rows from every Frontier game Herald lists (`/games/:gameId/gift-seals?buyer=<account>`), as one
  idempotent `seal_codes` row per `gift:<chainId>:<gameId>:<purchaseId>` event (storing only the keyed hash), and
  returns `{gifts: [{eventId, chainId, gameId, purchaseId, redeemed, redeemedAt, code}]}` with `cache-control: no-store`
  (`code` is `null` once redeemed; rotating `OPERATOR_TOKEN` transparently re-hashes any still unredeemed gift row so a
  buyer never loses an unclaimed gift). The minute cron's `mint bought gift Seals` step does the same for every buyer,
  live, rehearsal, ended and settled games alike, so a code needs no one to open the list.

```bash
curl -s -X POST -H "authorization: Bearer $OPERATOR_TOKEN" -H "content-type: application/json" \
  -d '{"label":"playtest-nov","count":25}' https://<identity origin>/api/operator/seal-codes
curl -s -H "authorization: Bearer $OPERATOR_TOKEN" https://<identity origin>/api/operator/seal-codes
```

A player redeems codes in the shop (`POST /api/seal-code`, accepting both `XXXX-XXXX` and unhyphenated forms, and
`/shop?code=<CODE>` prefills the form), within the account's `CODE_RATE_LIMIT` and the address's `PUBLIC_RATE_LIMIT`
budgets in `wrangler.jsonc`; a code stored before keyed hashes, under its plain SHA-256 hash, still redeems once. An
account holds one Welcome Pack code for good, and one Seal code not yet granted at a time. A Seal code binds to the
first season game (`frontier-*`) it grants in, never to a rehearsal. Once its Seal is granted the account may redeem
another, refused (409, unspent) while every open season game the account entered holds its Seal. The relay grants the
Seal as soon as the code is redeemed in an open Frontier game the account entered. The minute cron's
`deliver redeemed Seals` step grants it in an open game entered later that the code may still grant in: every rehearsal,
and the one season game it is bound to (or binds to now), never a second season game. It reads from Herald who entered
and who holds a Seal, whatever home they picked, and grants to those owed one. Entering a game grants nothing by itself.
Each grant is a `credit_seal` with the code's own id, so a retry after a lost answer is told from a Seal the player got
another way: it is recorded as granted (`season_granted_at`), while the other frees the code. A granted code never moves
and is held only while its game is open. One never granted moves to the next season game the account enters once its
game is no longer open, a redeployed chain's game included, without reading that game. The one case left: a Seal granted
whose every answer was lost until its game closed leaves its code free to grant in the next season. `GET /api/seal-code`
and each redeem answer say whether the account holds a code and, once granted in an open season, which one.

## Offers that wait for their moment, and the first purchase gift

Every offer, its price and its moment is a row of `config/source/frontier/offers.ts`. Before any price or payment, every
rail asks `server/shop-admission.ts`, which refuses an offer whose moment has not come (`offer_not_open`) or that is
already taken (`pack_already_claimed`), read from the game's rows on the shard. A pack that holds swords or shields is
not open while Blitz has no season (`CurrentSeason`), since the chain would refuse to deliver it. A Boon pack is
recorded with the game day it was bought on (`Boon:12`), so one paid after that day is still delivered for it. A pack
whose game ended before it arrived is kept for a refund like any other.

An account's first payment, on any rail and for anything, queues a row of `first_purchase_gifts` beside its receipt. The
minute cron sends the gift once that purchase is delivered, under one id for each account, and the chain gives it once.
A refunded payment brings none, nor does a redeemed code or an operator's credit.

## Fragments paid in LORDS

`GET /api/shop/fragments?chain&game&fragments=N` quotes N Fragments (a cent each, priced in LORDS by AVNU, rounded up to
5 LORDS) as one transfer of the environment's LORDS to its treasury, both read from `contracts/common/addresses/`, held
for ten minutes; an account buys at most `FRAGMENTS_A_DAY` a day. The player sends the transfer, then
`POST /api/shop/fragments/pay {quoteId, transactionHash}`: identity reads the receipt on the environment's L2, counts
the transfers of that token from the account's default or linked wallet to the treasury, records the payment in
`store_receipts` as `lords:<transaction>` and delivers the Fragments to the quote's game through the relay
(`credit_fragments`, the receipt as its id), so a retry pays once. The minute cron finishes what a request left open. A
payment that reverted or that no wallet of the account sent is refused; one below the quote, after the quote expired or
past the daily limit is kept for a refund. A transaction that succeeded and paid the treasury (on Ethereum and Solana,
that names it), but that no quote could be paid with, is refused and kept in `refused_payments`: its quote takes another
transaction, and the list's `reviews` name it, without a payer or an amount, until a quote claims it. A claimed Ethereum
or Solana payment its chain has not shown an hour after its quote's expiry is refused and kept the same way: it may
still land, or never. An Ethereum or Solana payment reported before its chain shows it is kept beside its quote
(`reported_tx_hash`), unclaimed, and the minute cron claims it once its chain shows it; one never reported is found
among the treasury's transfers, on Ethereum read ten finalized blocks at a time from where the last read ended
(`evm_treasury_scans`). A wallet's transfer pays one quote, whenever it was sent. The operator pays each refund by hand
from the list, then records the transfer that paid it, which takes it off the list; recording the same transfer again
changes nothing, and another transfer for a refund already recorded is refused:

```bash
curl -s -H "authorization: Bearer $OPERATOR_TOKEN" https://<identity origin>/api/operator/shop/refunds | jq '{refunds, reviews}'
curl -s -H "authorization: Bearer $OPERATOR_TOKEN" https://<identity origin>/api/operator/shop/refunds \
  -d '{"transactionHash":"<the payment>","refundTransaction":"<the transfer that refunded it>"}'
```

A review whose reason is `refused` is refunded in this order, never sending before it is closed:

1. Read it on its chain. Leave one the chain does not show while it may still land. If it owes nothing, post
   `{"dismiss":"<the payment>"}`: it leaves the list, until a player posts it again.
2. Close it. It moves to `refunds` as `unfulfilled_closed`, and no quote can be paid with it. `payment_settled` names
   what already happened to it: send nothing.

   ```bash
   curl -s -H "authorization: Bearer $OPERATOR_TOKEN" https://<identity origin>/api/operator/shop/refunds \
     -d '{"close":"<the payment>"}'
   ```

3. Send the money back.
4. Record the refund as above. `payment_open` means it was not closed.

Delivering a payment and closing it write the same `store_receipts` row, so only one of them happens.

## Public reads for the docs site

`GET /api/stats/accounts` returns one number, `{ "accounts": n }`: the accounts that signed in and were not deleted,
cached an hour per colo. It, `/api/directory` and `/api/profiles` are readable from the environment's docs site
(`docs.origin` in `deploy/first/environments.json`).

## A shop payment on no list

A payment answered 202 is kept only in the player's browser until its chain shows it. A refused one is in the list's
`reviews` (above) unless it never named the treasury or was dismissed. For a player who says they paid and whose payment
is on neither list:

1. Get the transaction's hash from the player. Without it, look for a transfer to the treasury
   (`contracts/common/addresses/`, or the rails of `packages/chain`) that matches no receipt in step 2.
2. Read its receipt. With `unfulfilled_unquoted` (also in `reviews`) go on: step 4 can still deliver it. Any other row
   means it is handled, delivered or owed a refund already: stop. The id is `lords:<hash>` (lowercase, no leading
   zeros), `evm:<chain id>:<hash>` or `sol:<signature>`.

   ```bash
   pnpm --dir apps/realms exec wrangler d1 execute DB --remote --env production \
     --command "SELECT outcome FROM store_receipts WHERE receipt = 'lords:<hash>'"
   ```

3. Find its quote. EVM USDC carries the quote's id, without dashes, in its calldata; ETH, the quote's `units` modulo
   10^9 in its value; Solana, the quote's id as its memo: look it up in `external_payment_quotes`. A LORDS transfer
   names only the wallet that sent it.
4. If it paid a quote of the player's, they submit it again for that quote (`POST /api/shop/external/pay` or
   `/api/shop/fragments/pay`), signed in, with the sending wallet linked for LORDS. Step 2 then says what became of it.
   It is safe to repeat.
5. If it is refused again and paid the treasury, it is now in `reviews`: follow the steps above. If it is not, it never
   named the treasury, and nothing is owed.

## Game sign-in

Run
`pnpm --dir apps/realms test server/worker.test.ts server/identity.test.ts server/game-login.test.ts server/routes.test.ts`
after building the workspace packages. The suite starts the bundled Worker, signs in by email and registers a test
passkey through the Play client. The wallet and signed assertion tests use D1 and substitute the chain operator.

In Play, open the payout wallet. Creating a Realms wallet uses one passkey. For a wallet created on the Play hostname,
enable game sign-in there, then use that passkey on the game page. The wallet lists enrolled device keys by their last
digits. Revoking a device removes its access to all games allowed by the registry. Closing a tab only loses the local
key. The registration, challenge and device payloads live in `packages/identity/src/game-login.ts`.

Apply the D1 migrations and deploy the private Worker in `game-operator.jsonc` before updating staging identity. Verify
`packages/identity/src/game-release.ts` against the reviewed release. Set `GAME_OPERATOR_RPC_URL` to its HTTPS RPC and
provision `GAME_GUARDIAN_KEY`, `GAME_SUBMITTER_ADDRESS` and `GAME_SUBMITTER_KEY` as Worker secrets. For the shard proxy,
set `GAME_OPERATOR_RPC_TOKEN` to a dedicated random secret on the Worker. Put the same token and submitter address alone
in the shard’s private `data/game-operator.env` (mode 0600, one KEY=value per line) and recreate the RPC container. An
empty file leaves public policy in effect. The token permits account deployment and device addition on the pinned chain.
It cannot revoke devices. Production has no game operator.

Run `bun test deploy/athanor/scripts/game-operator-policy.test.ts` from the repository root to exercise the proxy over
loopback. Run `pnpm --dir apps/realms test server/game-operator.test.ts` to check the Worker’s HTTPS headers.
