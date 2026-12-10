create table "partners" (
  "partner" text primary key,
  "account" text not null unique references "user" ("realmsId") on delete cascade
);
create table "partner_wallets" (
  "partner" text not null references "partners" ("partner") on delete cascade,
  "address" text not null check ("address" glob '0x[0-9a-f]*' and length("address") = 42),
  primary key ("partner", "address")
);
create table "partner_tags" (
  "account" text not null references "user" ("realmsId") on delete cascade,
  "partner" text not null references "partners" ("partner") on delete cascade,
  "wallet" text not null,
  "verified_at" integer not null,
  primary key ("account", "partner"),
  unique ("partner", "wallet")
);
