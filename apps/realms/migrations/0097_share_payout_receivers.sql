alter table "share_payouts" add column "receiver" text not null default 'sharer' check ("receiver" in ('sharer', 'friend'));
