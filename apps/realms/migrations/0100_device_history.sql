DELETE FROM "session"
WHERE EXISTS (
  SELECT 1 FROM "user" u JOIN "revoked_devices" r ON r."realmsId" = u."realmsId"
  WHERE u."id" = "session"."userId" AND r."revokedAt" >= ROUND(unixepoch("session"."createdAt", 'subsec') * 1000)
);
