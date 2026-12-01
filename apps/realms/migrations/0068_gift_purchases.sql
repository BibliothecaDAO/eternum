alter table "fragment_quotes" add column "gift" integer not null default 0 check ("gift" in (0, 1));
alter table "external_payment_quotes" add column "gift" integer not null default 0 check ("gift" in (0, 1));
alter table "direct_shop_fulfillments" add column "gift" integer not null default 0 check ("gift" in (0, 1));
