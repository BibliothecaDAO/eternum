# Guardian Worker

The guardian approves device changes on Realms accounts: it signs
`poseidon('REALMS_DEVICE_CHANGE', chain_id, account, action, device_key, counter)` for the identity Worker and exposes
no public signing operation. It also co-signs a default wallet's outside execution (a Ready 0.5 account owned by the
player's passkey, with this key as its guardian): it rebuilds the SNIP-12 message from the execution's fields. Of the
calls to the wallet itself it signs only a lost passkey's recovery, each step alone in its execution: the owner escape's
start and finish (the account holds them 7 days apart, and the identity Worker starts one only after an emailed code)
and its cancel, which needs the owner's passkey too. Its two private keys are its only secrets: one approves devices,
the other co-signs wallets. The config ships without routes or a workers.dev address; identity signs through the
`GUARDIAN` service binding. Health is read through identity at `/api/guardian`.

The owner-operated deployment script creates and persists both keys once per environment and installs them as Worker
secrets. `GUARDIAN_PRIVATE_KEY` co-signs wallets and is never replaced, as every default wallet's address contains it.
`DEVICE_GUARDIAN_PRIVATE_KEY` approves devices: on a permanent chain it is replaced by naming the new public key in
Games; Season 1's chain keeps the key it started with. Neither key nor its storage directory belongs in the repository.
The guardian must exist before identity’s service binding is installed.

## Checks

The committed config has no public routes and keeps workers.dev off:

```sh
curl -si https://realms-guardian-staging.<account>.workers.dev/ | head -1
```

Every shard's manifest carries the guardian public key and account class that the identity Worker publishes:

```sh
curl -s https://play.dev-realms.party/api/guardian
curl -s <herald>/manifest | jq '{guardianPublicKey, accountClassHash}'
```

Every HTTP path answers 404. Device signing and public-key RPC methods remain available only through service bindings.
