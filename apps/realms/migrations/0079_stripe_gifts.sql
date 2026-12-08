alter table "stripe_payment_intents" add column "gift" integer not null default 0 check ("gift" in (0, 1));
