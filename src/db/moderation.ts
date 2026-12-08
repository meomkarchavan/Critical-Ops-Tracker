import { desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminAuditLogs,
  tournamentMatches,
  tournaments,
  tournamentTeams,
  users,
} from './schema.ts';

export async function logAdminAction(params: {
  adminUid: string;
  action: string;
  targetType: string;
  targetId: string | number;
  note?: string;
}): Promise<void> {
  try {
    await db.insert(adminAuditLogs).values({
      adminUid: params.adminUid,
      action: params.action.slice(0, 80),
      targetType: params.targetType.slice(0, 40),
      targetId: String(params.targetId).slice(0, 80),
      note: (params.note ?? '').slice(0, 400),
    });
  } catch (err) {
    console.warn('logAdminAction failed:', err instanceof Error ? err.message : err);
  }
}

export async function listAdminAuditLogs(limit = 50) {
  const rows = await db
    .select({
      id: adminAuditLogs.id,
      adminUid: adminAuditLogs.adminUid,
      adminEmail: users.email,
      adminName: users.displayName,
      action: adminAuditLogs.action,
      targetType: adminAuditLogs.targetType,
      targetId: adminAuditLogs.targetId,
      note: adminAuditLogs.note,
      createdAt: adminAuditLogs.createdAt,
    })
    .from(adminAuditLogs)
    .leftJoin(users, eq(adminAuditLogs.adminUid, users.uid))
    .orderBy(desc(adminAuditLogs.createdAt))
    .limit(Math.min(Math.max(limit, 1), 100));

  return rows.map((r) => ({
    id: r.id,
    adminUid: r.adminUid,
    adminLabel: r.adminName || r.adminEmail || r.adminUid,
    action: r.action,
    targetType: r.targetType,
    targetId: r.targetId,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function listDisputedTournamentMatches() {
  const rows = await db
    .select({
      id: tournamentMatches.id,
      tournamentId: tournamentMatches.tournamentId,
      tournamentSlug: tournaments.slug,
      tournamentTitle: tournaments.title,
      roundNumber: tournamentMatches.roundNumber,
      matchIndex: tournamentMatches.matchIndex,
      teamAId: tournamentMatches.teamAId,
      teamBId: tournamentMatches.teamBId,
      verifiedCopsMatchId: tournamentMatches.verifiedCopsMatchId,
      status: tournamentMatches.status,
    })
    .from(tournamentMatches)
    .innerJoin(tournaments, eq(tournamentMatches.tournamentId, tournaments.id))
    .where(eq(tournamentMatches.status, 'disputed'))
    .orderBy(desc(tournamentMatches.id))
    .limit(50);

  if (rows.length === 0) return [];

  const teamIds = Array.from(
    new Set(
      rows
        .flatMap((r) => [r.teamAId, r.teamBId])
        .filter((id): id is number => typeof id === 'number')
    )
  );
  const teamMap = new Map<number, { id: number; name: string; tag: string }>();
  if (teamIds.length > 0) {
    const tRows = await db
      .select({ id: tournamentTeams.id, name: tournamentTeams.name, tag: tournamentTeams.tag })
      .from(tournamentTeams)
      .where(inArray(tournamentTeams.id, teamIds));
    for (const tr of tRows) teamMap.set(tr.id, tr);
  }

  return rows.map((r) => ({
    id: r.id,
    tournamentId: r.tournamentId,
    tournamentSlug: r.tournamentSlug,
    tournamentTitle: r.tournamentTitle,
    roundNumber: r.roundNumber,
    matchIndex: r.matchIndex,
    teamA: r.teamAId ? (teamMap.get(r.teamAId) ?? null) : null,
    teamB: r.teamBId ? (teamMap.get(r.teamBId) ?? null) : null,
    verifiedCopsMatchId: r.verifiedCopsMatchId,
    status: r.status,
  }));
}

export async function resetDisputedTournamentMatch(matchId: number) {
  const [updated] = await db
    .update(tournamentMatches)
    .set({
      status: 'pending',
      verifiedCopsMatchId: null,
      winnerTeamId: null,
      scoreA: null,
      scoreB: null,
      verifiedAt: null,
    })
    .where(eq(tournamentMatches.id, matchId))
    .returning();

  if (!updated) {
    throw new Error('Tournament match not found.');
  }
  return updated;
}
