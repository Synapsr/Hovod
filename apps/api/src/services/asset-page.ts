import { and, asc, count, desc, eq, gt, gte, inArray, isNull, like, lt, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { assets, ASSET_STATUS, playbackSessions } from '@hovod/db';
import type { db as database } from '../db.js';
import { AppError } from '../middleware/error-handler.js';
import { periodStart, VIEW_COND } from './analytics.js';
import { decodeCursor, encodeCursor, escapeLikePattern, getThumbnailUrl } from './asset.js';
import { LIST_DEFAULT_LIMIT, hasAssetListFilters, metadataFilterConditions, type AssetListQuery } from './asset-list.js';

type Db = typeof database;
type Sort = AssetListQuery['sort'];

/** Columns returned by the list endpoint — the heavy JSON/TEXT columns are opt-in. */
const LIST_COLUMNS = {
  id: assets.id,
  orgId: assets.orgId,
  status: assets.status,
  sourceType: assets.sourceType,
  sourceKey: assets.sourceKey,
  sourceUrl: assets.sourceUrl,
  title: assets.title,
  playbackId: assets.playbackId,
  customThumbnailKey: assets.customThumbnailKey,
  durationSec: assets.durationSec,
  errorMessage: assets.errorMessage,
  createdAt: assets.createdAt,
  updatedAt: assets.updatedAt,
};

const LIST_COLUMNS_FULL = {
  ...LIST_COLUMNS,
  description: assets.description,
  metadata: assets.metadata,
  customMetadata: assets.customMetadata,
  publicSettings: assets.publicSettings,
};

async function statusCounts(db: Db, filters: SQL[]) {
  const rows = await db.select({ status: assets.status, total: count() })
    .from(assets).where(and(...filters)).groupBy(assets.status);
  const totals = new Map(rows.map(({ status, total }) => [status, total]));
  const get = (status: string) => totals.get(status) ?? 0;
  return {
    all: rows.reduce((sum, row) => sum + row.total, 0),
    ready: get(ASSET_STATUS.READY),
    processing: get(ASSET_STATUS.UPLOADED) + get(ASSET_STATUS.QUEUED) + get(ASSET_STATUS.PROCESSING),
    error: get(ASSET_STATUS.ERROR),
    waiting: get(ASSET_STATUS.CREATED),
  };
}

function recentViews(db: Db, orgId: string, ids?: string[]) {
  const s = alias(playbackSessions, 's');
  return db.select({ assetId: s.assetId, views: count().as('views') })
    .from(s)
    .where(and(
      eq(s.orgId, orgId),
      gte(s.startedAt, periodStart('30d')!),
      sql.raw(VIEW_COND),
      ids && inArray(s.assetId, ids),
    ))
    .groupBy(s.assetId);
}

type PageRow = Pick<typeof assets.$inferSelect, 'id' | 'title' | 'durationSec' | 'createdAt'> & {
  rankViews?: number;
};

function sortKey(sort: Sort, views: SQL<number>): {
  column: SQLWrapper;
  value: (row: PageRow) => string | number | null;
} {
  switch (sort) {
    case 'title':
    case '-title':
      return { column: assets.title, value: (row: PageRow) => row.title };
    case 'duration':
    case '-duration':
      return { column: assets.durationSec, value: (row: PageRow) => row.durationSec };
    case 'views':
    case '-views':
      return { column: views, value: (row: PageRow) => row.rankViews! };
    case 'created_at':
    case '-created_at':
      return { column: assets.createdAt, value: (row: PageRow) => row.createdAt.toISOString() };
  }
}

function pageOrder(sort: Sort, views: SQL<number>, token?: string) {
  const descending = sort.startsWith('-');
  const order = descending ? desc : asc;
  const after = descending ? lt : gt;
  const { column, value } = sortKey(sort, views);
  const cursorFor = (row: PageRow) => encodeCursor({ key: value(row), id: row.id }, sort);

  // Unknown durations follow all known values in either direction.
  const orderBy = [order(column), order(assets.id)];
  if (column === assets.durationSec) orderBy.unshift(asc(isNull(assets.durationSec)));
  if (!token) return { orderBy, cursorFor };

  const cursor = decodeCursor(token, sort);
  if (!cursor) throw new AppError(400, 'Invalid cursor');
  const nextId = after(assets.id, cursor.id);
  if (cursor.key === null) return { orderBy, cursorFor, where: and(isNull(assets.durationSec), nextId) };

  const key = column === assets.createdAt ? new Date(cursor.key) : cursor.key;
  const where = or(
    after(column, key),
    and(eq(column, key), nextId),
    column === assets.durationSec ? isNull(assets.durationSec) : undefined,
  );
  return { orderBy, cursorFor, where };
}

export async function listAssets(db: Db, orgId: string, query: AssetListQuery) {
  const { sort, limit = LIST_DEFAULT_LIMIT } = query;
  const filters = [eq(assets.orgId, orgId), ...metadataFilterConditions(query.metadataFilters)];
  if (query.sourceType) filters.push(eq(assets.sourceType, query.sourceType));
  if (query.q) filters.push(like(assets.title, `%${escapeLikePattern(query.q)}%`));

  // Ranking needs the whole organization's aggregate. Other sorts only look up
  // views for the returned ids, and only if the caller asked for them.
  const byViews = sort === 'views' || sort === '-views';
  const ranked = recentViews(db, orgId).as('ranked');
  const views = sql<number>`coalesce(${ranked.views}, 0)`.mapWith(Number);
  const { orderBy, cursorFor, where } = pageOrder(sort, views, query.cursor);
  const columns = query.fields === 'full' ? LIST_COLUMNS_FULL : LIST_COLUMNS;
  const selection = db.select({ ...columns, ...(byViews ? { rankViews: views } : {}) }).from(assets);
  const rows = await (byViews ? selection.leftJoin(ranked, eq(assets.id, ranked.assetId)) : selection)
    .where(and(...filters, query.status && inArray(assets.status, query.status), where))
    .orderBy(...orderBy)
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const counts = query.include?.includes('counts') ? await statusCounts(db, filters) : undefined;
  const unfiltered = !hasAssetListFilters(query);
  let total = unfiltered ? counts?.all : undefined;
  if (unfiltered && !counts) {
    const [row] = await db.select({ total: count() }).from(assets).where(eq(assets.orgId, orgId));
    total = row.total;
  }

  const includeViews = query.include?.includes('views');
  const pageViews = new Map<string, number>();
  if (includeViews && !byViews && page.length) {
    for (const row of await recentViews(db, orgId, page.map((asset) => asset.id))) {
      pageViews.set(row.assetId, row.views);
    }
  }

  return {
    data: page.map(({ rankViews, ...asset }) => ({
      ...asset,
      thumbnailUrl: getThumbnailUrl(asset.id, asset.status, asset.customThumbnailKey),
      hasCustomThumbnail: !!asset.customThumbnailKey,
      ...(includeViews ? { views30d: rankViews ?? pageViews.get(asset.id) ?? 0 } : {}),
    })),
    ...(counts && { counts }),
    pagination: {
      limit,
      hasMore,
      nextCursor: hasMore && last ? cursorFor(last) : null,
      ...(total === undefined ? {} : { total }),
    },
  };
}
