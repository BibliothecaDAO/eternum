insert or ignore into "opening_progress" ("owner", "season", "moment", "kind")
select distinct u."realmsId", '', 'season-thanked', 'seen'
from "operator_credits" c
join "user" u on lower(u."realmsId") = lower(c."realms_id")
where c."id" like 'season-1-thanks:%' and c."status" = 'done';
