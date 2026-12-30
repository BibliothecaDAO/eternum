export async function seedSettledFragments(db: D1Database, owner: string, fragments: number, moment: number) {
  const intentId = `pi_seed_${owner}_${fragments}_${moment}`;
  await db.batch([
    db
      .prepare(
        `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "cents", "status", "created_at")
         VALUES (?1, ?2, '0x1', 7, ?3, ?3, 'succeeded', ?4)`,
      )
      .bind(intentId, owner, fragments, moment),
    db
      .prepare(
        `INSERT INTO "store_receipts" ("receipt", "product", "received_at", "owner", "outcome")
         VALUES (?1, 'stripe', ?2, ?3, 'fragments')`,
      )
      .bind(`stripe:${intentId}`, moment, owner),
  ]);
}
