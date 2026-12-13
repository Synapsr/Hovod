import { DeleteObjectsCommand, ListObjectsV2Command, type S3Client } from '@aws-sdk/client-s3';

/**
 * Reclaim logo objects that no settings row references.
 *
 * Every logo upload gets a unique key, so storage itself says what may be an
 * orphan: an object under the settings prefix that no row points to. Logo keys
 * are `settings/<settingsId>/<file>`, and only keys whose `<settingsId>` is a
 * row of this database are ever considered: settings ids are random, so the
 * logos of another installation sharing the bucket (or anything else stored
 * under the prefix) are never touched. Two more rules keep a live logo safe:
 *   - only objects older than `minAgeMs` (24 h in production) are considered, so
 *     an upload whose settings write is still pending (blocked by a lock, a slow
 *     disk, a lost connection) is left alone for a full day;
 *   - the references are read fresh, after each page has been listed and right
 *     before that page's deletions, so a reference written meanwhile is seen.
 *
 * Nothing here is held in memory between passes and several passes running at
 * once are harmless: each one only deletes what is unreferenced when it looks.
 */

export interface StoredObject {
  key: string;
  lastModified: Date | undefined;
}

export interface LogoReconcileDeps {
  /** The listed prefix, `settings/`. */
  prefix: string;
  /** Pages of the objects stored under the settings prefix. */
  listPages(): AsyncIterable<StoredObject[]>;
  /** The subset of `ids` that are settings rows of this database, read now. */
  knownSettingsIds(ids: string[]): Promise<Set<string>>;
  /** The subset of `keys` some settings row references, read now. */
  referenced(keys: string[]): Promise<Set<string>>;
  /** Delete `keys`; returns how many were deleted. */
  deleteKeys(keys: string[]): Promise<number>;
  now(): number;
  minAgeMs: number;
}

export interface LogoReconcileSummary {
  listed: number;
  deleted: number;
}

/**
 * The settings id a logo key belongs to (`settings/<id>/<file>`), or null for
 * any other shape, which the reconcile then leaves alone.
 */
export function logoOwnerId(key: string, prefix: string): string | null {
  if (!key.startsWith(prefix)) return null;
  const parts = key.slice(prefix.length).split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return parts[0];
}

export async function reconcileLogoObjects(deps: LogoReconcileDeps): Promise<LogoReconcileSummary> {
  let listed = 0;
  let deleted = 0;
  for await (const page of deps.listPages()) {
    listed += page.length;
    const cutoff = deps.now() - deps.minAgeMs;
    // An object without a timestamp is never old enough
    const old = page
      .filter((o) => o.lastModified !== undefined && o.lastModified.getTime() <= cutoff)
      .map((o) => o.key);
    if (old.length === 0) continue;
    // Only keys under a settings row of this database belong to this installation
    const owners = new Map(old.map((key) => [key, logoOwnerId(key, deps.prefix)] as const));
    const ids = [...new Set([...owners.values()].filter((id): id is string => id !== null))];
    if (ids.length === 0) continue;
    const known = await deps.knownSettingsIds(ids);
    const ours = old.filter((key) => { const id = owners.get(key); return id != null && known.has(id); });
    if (ours.length === 0) continue;
    const inUse = await deps.referenced(ours);
    const orphans = ours.filter((key) => !inUse.has(key));
    if (orphans.length > 0) deleted += await deps.deleteKeys(orphans);
  }
  return { listed, deleted };
}

/** ListObjectsV2 pages under `prefix`. */
export async function* listObjectPages(client: S3Client, bucket: string, prefix: string): AsyncGenerator<StoredObject[]> {
  let token: string | undefined;
  do {
    const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
    yield (page.Contents ?? [])
      .filter((o): o is typeof o & { Key: string } => typeof o.Key === 'string')
      .map((o) => ({ key: o.Key, lastModified: o.LastModified }));
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
}

/** DeleteObjects in one call (a listing page holds at most 1,000 keys). */
export async function deleteObjectKeys(
  client: S3Client, bucket: string, keys: string[], onError: (key: string, reason: string) => void,
): Promise<number> {
  const result = await client.send(new DeleteObjectsCommand({
    Bucket: bucket,
    Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
  }));
  for (const e of result.Errors ?? []) onError(e.Key ?? '?', e.Message ?? e.Code ?? 'unknown error');
  return keys.length - (result.Errors?.length ?? 0);
}
