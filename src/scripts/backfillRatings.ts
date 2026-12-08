import 'dotenv/config';
import { backfillAllMatchRatings } from '../db/ratings.ts';
import { refreshPlayerStreaksAndMilestones } from '../db/goals.ts';
import { db } from '../db/index.ts';
import { registeredPlayers } from '../db/schema.ts';

async function main() {
  console.log('Starting idempotent Phase 1 ratings, streaks & milestones backfill...');
  const result = await backfillAllMatchRatings();
  console.log(
    `Ratings backfill complete: ${result.matchesProcessed} matches, ${result.ratingsUpserted} player ratings, ${result.playersRefreshed} player summaries.`
  );

  const players = await db
    .select({ copsUserId: registeredPlayers.copsUserId })
    .from(registeredPlayers);

  for (const p of players) {
    await refreshPlayerStreaksAndMilestones(p.copsUserId);
  }
  console.log(`Streaks & milestones refreshed for ${players.length} registered players.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
