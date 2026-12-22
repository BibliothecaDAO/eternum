create table "wallet_cancels" (
  "realms_id" text not null,
  "nonce" text not null,
  "sent_at" integer not null,
  "transaction_hash" text,
  primary key ("realms_id", "nonce")
);
create table "wallet_recovery_pushes" (
  "attempt" text not null,
  "subscription_id" text not null,
  "realms_id" text not null,
  "created_at" integer not null,
  primary key ("attempt", "subscription_id")
);
create table "wallet_recovery_check" (
  "id" integer primary key check ("id" = 1),
  "tried_at" integer not null,
  "failing_since" integer
);
create table "wallet_recovery_alerts" (
  "id" text primary key,
  "line" text not null,
  "sent_at" integer
);
