create table "gift_reveal" ("opened_at" integer not null);

insert into "gift_reveal" ("opened_at") values (cast(strftime('%s', 'now') as integer));
