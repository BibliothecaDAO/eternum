create table "shop_conversions" (
  "id" integer primary key autoincrement,
  "ran_at" integer not null,
  "usdc_sold" text not null,
  "swap_transaction" text,
  "lords_split" text not null,
  "treasury_wei" text not null,
  "burner_wei" text not null,
  "split_transaction" text
);
