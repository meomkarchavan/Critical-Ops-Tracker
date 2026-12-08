import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { matches, registeredPlayers, vaultEntries, vaultUpvotes } from './schema.ts';
import { MAPS_BY_ID } from '../lib/constants.ts';
import {
  sanitizeTags,
  sanitizeText,
  validateClipUrl,
  type ClipProvider,
} from '../lib/phase3Helpers.ts';

export interface VaultEntryDTO {
  id: number;
  entryType: 'replay' | 'clip';
  matchId: string | null;
  replayId: string | null;
  clipUrl: string | null;
  clipProvider: ClipProvider | null;
  clipEmbedId: string | null;
  mapId: number | null;
  mapName: string | null;
  title: string;
  note: string;
  tags: string[];
  submitterCopsUserId: number;
  submitterIgn: string;
  upvoteCount: number;
  reportCount: number;
  isHidden: boolean;
  upvotedByViewer: boolean;
  matchScore: { scoreTeam0: number; scoreTeam1: number; endedAt: number } | null;
  createdAt: string;
}

function hydrateVaultEntry(
  row: typeof vaultEntries.$inferSelect,
  upvotedSet: Set<number>,
  matchById: Map<string, { scoreTeam0: number; scoreTeam1: number; endedAt: number }>
): VaultEntryDTO {
  const clipCheck = row.clipUrl ? validateClipUrl(row.clipUrl) : null;
  const tags = row.tags
    ? row.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  return {
    id: row.id,
    entryType: row.entryType === 'clip' ? 'clip' : 'replay',
    matchId: row.matchId,
    replayId: row.replayId,
    clipUrl: row.clipUrl,
    clipProvider: clipCheck?.valid ? clipCheck.provider : null,
    clipEmbedId: clipCheck?.valid ? clipCheck.embedId : null,
    mapId: row.mapId,
    mapName: row.mapId != null ? (MAPS_BY_ID[row.mapId] ?? `Map #${row.mapId}`) : null,
    title: row.title,
    note: row.note,
    tags,
    submitterCopsUserId: row.submitterCopsUserId,
    submitterIgn: row.submitterIgn,
    upvoteCount: row.upvoteCount,
    reportCount: row.reportCount,
    isHidden: row.isHidden,
    upvotedByViewer: upvotedSet.has(row.id),
    matchScore: row.matchId ? (matchById.get(row.matchId) ?? null) : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listVaultEntries(options: {
  type?: 'all' | 'replay' | 'clip';
  mapId?: number | null;
  sort?: 'top' | 'new';
  tag?: string;
  matchId?: string;
  viewerUid?: string | null;
  limit?: number;
}): Promise<VaultEntryDTO[]> {
  const conditions = [eq(vaultEntries.isHidden, false)];

  if (options.type === 'replay' || options.type === 'clip') {
    conditions.push(eq(vaultEntries.entryType, options.type));
  }
  if (typeof options.mapId === 'number' && Number.isInteger(options.mapId) && options.mapId > 0) {
    conditions.push(eq(vaultEntries.mapId, options.mapId));
  }
  if (options.matchId && options.matchId.trim()) {
    conditions.push(eq(vaultEntries.matchId, options.matchId.trim()));
  }

  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const orderClause =
    options.sort === 'top'
      ? [desc(vaultEntries.upvoteCount), desc(vaultEntries.createdAt)]
      : [desc(vaultEntries.createdAt)];

  const rows = await db
    .select()
    .from(vaultEntries)
    .where(and(...conditions))
    .orderBy(...orderClause)
    .limit(limit);

  const tagFilter = options.tag?.trim().toLowerCase();
  const filtered = tagFilter
    ? rows.filter((r) =>
        r.tags
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .includes(tagFilter)
      )
    : rows;

  const entryIds = filtered.map((r) => r.id);
  const upvotedSet = new Set<number>();
  if (options.viewerUid && entryIds.length > 0) {
    const upvotes = await db
      .select({ entryId: vaultUpvotes.entryId })
      .from(vaultUpvotes)
      .where(
        and(
          eq(vaultUpvotes.userUid, options.viewerUid),
          inArray(vaultUpvotes.entryId, entryIds)
        )
      );
    for (const u of upvotes) upvotedSet.add(u.entryId);
  }

  const matchIds = Array.from(
    new Set(filtered.map((r) => r.matchId).filter((id): id is string => Boolean(id)))
  );
  const matchById = new Map<string, { scoreTeam0: number; scoreTeam1: number; endedAt: number }>();
  if (matchIds.length > 0) {
    const mRows = await db
      .select({
        id: matches.id,
        scoreTeam0: matches.scoreTeam0,
        scoreTeam1: matches.scoreTeam1,
        endedAt: matches.endedAt,
      })
      .from(matches)
      .where(inArray(matches.id, matchIds));
    for (const m of mRows) {
      matchById.set(m.id, {
        scoreTeam0: m.scoreTeam0,
        scoreTeam1: m.scoreTeam1,
        endedAt: m.endedAt,
      });
    }
  }

  return filtered.map((row) => hydrateVaultEntry(row, upvotedSet, matchById));
}

export async function createVaultEntry(
  userUid: string,
  input: {
    entryType: 'replay' | 'clip';
    matchId?: string | null;
    replayId?: string | null;
    clipUrl?: string | null;
    mapId?: number | null;
    title: string;
    note?: string;
    tags?: string;
  }
): Promise<VaultEntryDTO> {
  // Verify user owns at least one verified IGN
  const verifiedPlayers = await db
    .select({
      copsUserId: registeredPlayers.copsUserId,
      username: registeredPlayers.username,
    })
    .from(registeredPlayers)
    .where(
      and(
        eq(registeredPlayers.ownerUid, userUid),
        eq(registeredPlayers.isVerified, true)
      )
    )
    .limit(1);

  if (verifiedPlayers.length === 0) {
    throw new Error('A verified Critical Ops IGN is required to submit to the Replay Vault.');
  }
  const submitter = verifiedPlayers[0];

  const entryType = input.entryType === 'clip' ? 'clip' : 'replay';
  const title = sanitizeText(input.title, 120);
  if (title.length < 3) {
    throw new Error('Title must be at least 3 characters.');
  }
  const note = sanitizeText(input.note ?? '', 600);
  const tags = sanitizeTags(input.tags ?? '');

  let matchId: string | null = input.matchId?.trim() || null;
  let replayId: string | null = sanitizeText(input.replayId ?? '', 120) || null;
  let mapId: number | null =
    typeof input.mapId === 'number' && Number.isInteger(input.mapId) && input.mapId > 0
      ? input.mapId
      : null;
  let clipUrl: string | null = null;

  if (matchId) {
    const [mRow] = await db
      .select({
        id: matches.id,
        replayId: matches.replayId,
        mapId: matches.mapId,
      })
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);

    if (!mRow) {
      // Allow submitting even if match wasn't archived yet by clearing invalid FK reference
      matchId = null;
    } else {
      if (!replayId && mRow.replayId) replayId = mRow.replayId;
      if (mapId == null && mRow.mapId) mapId = mRow.mapId;
    }
  }

  if (entryType === 'clip') {
    const validation = validateClipUrl(input.clipUrl);
    if (!validation.valid || !validation.normalizedUrl) {
      throw new Error(validation.error ?? 'Invalid clip URL.');
    }
    clipUrl = validation.normalizedUrl;
  } else {
    if (!replayId) {
      throw new Error('A Replay ID (or archived Match ID with a replay) is required.');
    }
  }

  const [inserted] = await db
    .insert(vaultEntries)
    .values({
      entryType,
      matchId,
      replayId,
      clipUrl,
      mapId,
      title,
      note,
      tags,
      submitterUid: userUid,
      submitterCopsUserId: submitter.copsUserId,
      submitterIgn: submitter.username,
    })
    .returning();

  return hydrateVaultEntry(inserted, new Set(), new Map());
}

export async function toggleVaultUpvote(
  entryId: number,
  userUid: string
): Promise<{ entryId: number; upvoted: boolean; upvoteCount: number }> {
  return await db.transaction(async (tx) => {
    const [entry] = await tx
      .select({ id: vaultEntries.id, isHidden: vaultEntries.isHidden })
      .from(vaultEntries)
      .where(eq(vaultEntries.id, entryId))
      .limit(1);

    if (!entry || entry.isHidden) {
      throw new Error('Vault entry not found.');
    }

    const deleted = await tx
      .delete(vaultUpvotes)
      .where(
        and(eq(vaultUpvotes.entryId, entryId), eq(vaultUpvotes.userUid, userUid))
      )
      .returning({ entryId: vaultUpvotes.entryId });

    if (deleted.length > 0) {
      const [updated] = await tx
        .update(vaultEntries)
        .set({
          upvoteCount: sql`GREATEST(0, ${vaultEntries.upvoteCount} - 1)`,
        })
        .where(eq(vaultEntries.id, entryId))
        .returning({ upvoteCount: vaultEntries.upvoteCount });
      return {
        entryId,
        upvoted: false,
        upvoteCount: updated?.upvoteCount ?? 0,
      };
    }

    await tx
      .insert(vaultUpvotes)
      .values({ entryId, userUid })
      .onConflictDoNothing();

    const [updated] = await tx
      .update(vaultEntries)
      .set({
        upvoteCount: sql`${vaultEntries.upvoteCount} + 1`,
      })
      .where(eq(vaultEntries.id, entryId))
      .returning({ upvoteCount: vaultEntries.upvoteCount });

    return {
      entryId,
      upvoted: true,
      upvoteCount: updated?.upvoteCount ?? 1,
    };
  });
}

export async function reportVaultEntry(
  entryId: number
): Promise<{ id: number; reportCount: number }> {
  const [updated] = await db
    .update(vaultEntries)
    .set({
      reportCount: sql`${vaultEntries.reportCount} + 1`,
    })
    .where(eq(vaultEntries.id, entryId))
    .returning({ id: vaultEntries.id, reportCount: vaultEntries.reportCount });

  if (!updated) {
    throw new Error('Vault entry not found.');
  }
  return updated;
}

export async function listAdminVaultEntries(): Promise<VaultEntryDTO[]> {
  const rows = await db
    .select()
    .from(vaultEntries)
    .orderBy(desc(vaultEntries.reportCount), desc(vaultEntries.createdAt))
    .limit(100);

  return rows.map((row) => hydrateVaultEntry(row, new Set(), new Map()));
}

export async function moderateVaultEntry(
  entryId: number,
  action: { isHidden?: boolean; resetReports?: boolean }
): Promise<VaultEntryDTO> {
  const patch: Partial<typeof vaultEntries.$inferInsert> = {};
  if (typeof action.isHidden === 'boolean') patch.isHidden = action.isHidden;
  if (action.resetReports) patch.reportCount = 0;

  const [updated] = await db
    .update(vaultEntries)
    .set(patch)
    .where(eq(vaultEntries.id, entryId))
    .returning();

  if (!updated) {
    throw new Error('Vault entry not found.');
  }

  return hydrateVaultEntry(updated, new Set(), new Map());
}
