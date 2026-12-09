insert into "refused_payments" ("receipt", "rail", "tx_hash", "owner", "refused_at")
select q."receipt", q."rail", q."tx_hash", q."owner", unixepoch()
from "external_payment_quotes" q
where q."receipt" is not null and q."tx_hash" is not null and q."refused" = 0
  and (q."rail" = 'solana' or (q."rail" = 'evm' and lower(q."token") <> lower('0x686f2404e77Ab0d9070a46cdfb0B7feCDD2318b0')))
  and not exists (select 1 from "store_receipts" r where r."receipt" = q."receipt")
on conflict ("receipt") do nothing;

update "external_payment_quotes" set "refused" = 1, "tx_hash" = null, "receipt" = null
where "refused" = 0 and "receipt" in (
  select k."receipt" from "refused_payments" k
  where not exists (select 1 from "store_receipts" r where r."receipt" = k."receipt")
);
