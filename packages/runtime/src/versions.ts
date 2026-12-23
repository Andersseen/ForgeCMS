import { defineField } from '@forge-cms/core';
import type { AnyField, CmsUser, CollectionDefinition, Version } from '@forge-cms/core';
import type { AuthUser, UserRole } from '@forge-cms/auth';
import { hasAnyRole } from '@forge-cms/auth';
import type { DatabaseAdapter, DatabaseRecord, DatabaseWhere } from '@forge-cms/db';
import { isUniqueConstraintError as isDbUniqueConstraintError } from '@forge-cms/db';
import type { OperationContext } from './context.js';
import { AccessDeniedError, ConcurrentModificationError, NotFoundError } from './errors.js';
import { documentMatches } from './access.js';
import { checkAccess, statusConstraint } from './read-policy.js';
import { declaredContent, filterReadableFields } from './field-access.js';
import { FORGE_OWNED_KEYS } from './system-fields.js';

export interface ListVersionsArgs {
  collection: string;
  documentId: string;
  user?: CmsUser | null;
  overrideAccess?: boolean;
  limit?: number;
  offset?: number;
}

export interface GetVersionArgs {
  collection: string;
  versionId: string;
  user?: CmsUser | null;
  overrideAccess?: boolean;
}

export interface RestoreVersionArgs {
  collection: string;
  versionId: string;
  user?: CmsUser | null;
  overrideAccess?: boolean;
  /**
   * Optional revision guard (spec 117): the document's `updated_at` as the caller last saw it. The
   * restore is applied only if the document is unchanged since — the same compare-and-set `update()`
   * uses — otherwise it throws `ConcurrentModificationError` and writes nothing.
   */
  expectedUpdatedAt?: string;
}

export interface CreateVersionArgs {
  collection: string;
  documentId: string;
  data: Record<string, unknown>;
  user?: CmsUser | null;
  autosave?: boolean;
  label?: string;
}

function getCollectionOrThrow(ctx: OperationContext, slug: string): CollectionDefinition {
  const collection = ctx.getCollection(slug);
  if (!collection) throw new NotFoundError(`Collection '${slug}' not found`);
  return collection;
}

function versionsEnabled(collection: CollectionDefinition): boolean {
  return (
    collection.versions === true ||
    (typeof collection.versions === 'object' && collection.versions !== null)
  );
}

/**
 * Whether `versions: { autosave: true }` is set. Nothing in the runtime acts on it today (spec 062 §11):
 * automatic snapshots are always `autosave: false`; only a manual `createVersion({ autosave: true })`
 * sets the flag.
 */
function autosaveEnabled(collection: CollectionDefinition): boolean {
  if (typeof collection.versions === 'object' && collection.versions !== null) {
    return collection.versions.autosave === true;
  }
  return false;
}

/** What an access-checked caller may see of one document's history. */
interface HistoryAccess {
  owner: DatabaseRecord;
  /** The collection's read constraint: applied to every snapshot, not only to the current document. */
  where: DatabaseWhere | undefined;
  /** Whether snapshots that were never public are visible. */
  drafts: boolean;
}

/**
 * Who may see which version (specs 058, 120). Being able to read a document is not enough to read
 * everything it ever contained:
 *
 * 1. The caller must be able to read the current document, exactly as `findByID` decides it: collection
 *    denial is a `403`; a missing owner, a row outside the read constraint or a draft an anonymous caller may
 *    not see is a `404` (never confirming a hidden document exists).
 * 2. The read constraint must also match the snapshot itself — a document handed over to another owner or
 *    tenant does not take its earlier content along.
 * 3. On a `drafts: true` collection a snapshot that is not `published` is editorial material: it needs
 *    **update** access to the document ({@link mayEdit}). Everyone else sees published snapshots only.
 *
 * Only called when `overrideAccess === false`.
 */
async function historyAccess(
  ctx: OperationContext,
  collection: CollectionDefinition,
  documentId: string,
  user: CmsUser | null,
  writeRoles: UserRole[] | undefined
): Promise<HistoryAccess> {
  const owner = await ctx.adapters.database.findById(collection.slug, documentId);
  if (!owner) throw new NotFoundError(`Document '${documentId}' not found`);

  const decision = await checkAccess(collection, 'read', {
    user,
    overrideAccess: false,
    id: documentId,
    doc: owner
  });
  if (decision.where && !documentMatches(owner, decision.where)) {
    throw new NotFoundError(`Document '${documentId}' not found`);
  }

  // Matches `findByID`'s own default: a single document known by id is visible to any authenticated
  // caller regardless of draft status; anonymous callers only ever see published documents.
  const status = statusConstraint(collection, undefined, user, false, 'all');
  if (status && !documentMatches(owner, status)) {
    throw new NotFoundError(`Document '${documentId}' not found`);
  }
  return {
    owner,
    where: decision.where,
    drafts: collection.drafts !== true || (await mayEdit(collection, owner, user, writeRoles))
  };
}

/**
 * Whether the caller has update access to `owner`. A collection without an `access.update` rule leaves that
 * decision to the HTTP route's write roles; the Local API has no route, so it uses the default ones.
 */
async function mayEdit(
  collection: CollectionDefinition,
  owner: DatabaseRecord,
  user: CmsUser | null,
  writeRoles: UserRole[] | undefined
): Promise<boolean> {
  if (collection.access?.update === undefined) {
    return user !== null && hasAnyRole(user as AuthUser, writeRoles ?? ['admin', 'editor']);
  }
  try {
    const decision = await checkAccess(collection, 'update', {
      user,
      overrideAccess: false,
      id: owner.id as string,
      data: {},
      doc: owner
    });
    return !decision.where || documentMatches(owner, decision.where);
  } catch (err) {
    if (err instanceof AccessDeniedError) return false;
    throw err;
  }
}

/** The snapshot as the document row it was, for a read constraint. A field it lacks matches no value. */
function snapshotRow(version: Version, owner: DatabaseRecord): DatabaseRecord {
  return {
    ...version.data,
    id: version.documentId,
    created_at: owner.created_at,
    updated_at: version.createdAt
  };
}

function isVisible(version: Version, access: HistoryAccess): boolean {
  if (!access.drafts && version.data._status !== 'published') return false;
  return !access.where || documentMatches(snapshotRow(version, access.owner), access.where);
}

async function readableVersion(
  version: Version,
  collection: CollectionDefinition,
  user: CmsUser | null
): Promise<Version> {
  const data = declaredContent(collection, version.data);
  return { ...version, data: await filterReadableFields(data, collection, user) };
}

/**
 * Refuses an access-checked restore of a snapshot the caller may not read (spec 120): the restore returns
 * the document, so it would otherwise hand out content {@link getVersion} hides. Update access itself is
 * decided by `update()`; a caller who may write but not read gets nothing back, as for any other write.
 */
export async function assertRestorable(
  ctx: OperationContext,
  collection: CollectionDefinition,
  version: Version,
  user: CmsUser | null
): Promise<void> {
  const owner = await ctx.adapters.database.findById(collection.slug, version.documentId);
  if (!owner) return;
  let where: DatabaseWhere | undefined;
  try {
    ({ where } = await checkAccess(collection, 'read', {
      user,
      overrideAccess: false,
      id: version.documentId,
      doc: owner
    }));
  } catch (err) {
    if (err instanceof AccessDeniedError) return;
    throw err;
  }
  if (!isVisible(version, { owner, where, drafts: true })) {
    throw new NotFoundError(`Version '${version.id}' not found`);
  }
}

const HISTORY_SCAN_PAGE = 100;

/**
 * Lists all versions of a document, newest first. With `overrideAccess: false`, only the versions the caller
 * may see ({@link historyAccess}); `limit`/`offset` then count those.
 *
 * `writeRoles` is for the HTTP layer: the roles its update route accepts when the collection has no
 * `access.update` rule.
 */
export async function listVersions(
  ctx: OperationContext,
  args: ListVersionsArgs,
  writeRoles?: UserRole[]
): Promise<Version[]> {
  const collection = getCollectionOrThrow(ctx, args.collection);
  if (!versionsEnabled(collection)) {
    throw new Error(`Collection '${args.collection}' does not have versions enabled`);
  }

  const user = args.user ?? null;
  const access =
    args.overrideAccess === false
      ? await historyAccess(ctx, collection, args.documentId, user, writeRoles)
      : undefined;
  const readPage = async (
    where: DatabaseWhere,
    page: { limit?: number; offset?: number }
  ): Promise<Version[]> =>
    (
      await ctx.adapters.database.findMany({
        collection: versionsCollectionSlug(collection.slug),
        where,
        sort: 'versionNumber',
        order: 'desc',
        ...page
      })
    ).map(toVersion);

  let versions: Version[];
  if (!access || (access.drafts && !access.where)) {
    versions = await readPage(
      { documentId: args.documentId },
      {
        ...(args.limit !== undefined && { limit: args.limit }),
        ...(args.offset !== undefined && { offset: args.offset })
      }
    );
  } else {
    // Visibility depends on the snapshot's JSON, which no query can address: walk the history newest first
    // and stop as soon as the requested page is full.
    const offset = args.offset ?? 0;
    const end = args.limit === undefined ? Number.POSITIVE_INFINITY : offset + args.limit;
    const visible: Version[] = [];
    let before: number | undefined;
    while (visible.length < end) {
      const page = await readPage(
        {
          documentId: args.documentId,
          ...(before !== undefined && { versionNumber: { lt: before } })
        },
        { limit: HISTORY_SCAN_PAGE }
      );
      visible.push(...page.filter((version) => isVisible(version, access)));
      before = page.at(-1)?.versionNumber;
      if (page.length < HISTORY_SCAN_PAGE) break;
    }
    versions = visible.slice(offset, end);
  }
  if (!access) return versions;
  return Promise.all(versions.map((version) => readableVersion(version, collection, user)));
}

/**
 * Gets a specific version by id. `overrideAccess: true` (the default, matching every other Local API
 * method) returns the raw, unfiltered snapshot with no owner-visibility check — used internally by
 * {@link import('./operations.js').restoreVersion}, where the authoritative access gate is the
 * subsequent `update()` call, not this read. With `overrideAccess: false`, a version the caller may not see
 * ({@link historyAccess}) is a `404`, like one that does not exist.
 */
export async function getVersion(
  ctx: OperationContext,
  args: GetVersionArgs,
  writeRoles?: UserRole[]
): Promise<Version> {
  const collection = getCollectionOrThrow(ctx, args.collection);
  if (!versionsEnabled(collection)) {
    throw new Error(`Collection '${args.collection}' does not have versions enabled`);
  }

  const versionsCollection = `_versions_${args.collection}`;
  const record = await ctx.adapters.database.findById(versionsCollection, args.versionId);
  if (!record) throw new NotFoundError(`Version '${args.versionId}' not found`);

  const version = toVersion(record);
  const user = args.user ?? null;
  const overrideAccess = args.overrideAccess !== false;
  if (overrideAccess) return version;

  const access = await historyAccess(ctx, collection, version.documentId, user, writeRoles);
  if (!isVisible(version, access)) throw new NotFoundError(`Version '${args.versionId}' not found`);
  return readableVersion(version, collection, user);
}

/** Attempts (in total) manual {@link createVersion} makes to allocate a version number under contention. */
const MAX_MANUAL_VERSION_ATTEMPTS = 3;

/**
 * Creates a version of a document by hand (trusted Local API only — there is no HTTP route). Stores
 * `data` verbatim: no hooks, no access check, no check that the owner document still exists, and — since
 * nothing guarantees the caller passed full content — the row is not marked as a full snapshot, so a
 * restore of it only applies the fields it contains (spec 062 §7).
 *
 * The version number is `latest + 1`, made safe by the unique `(documentId, versionNumber)` index: when
 * another writer takes that number first, the latest is re-read and the insert retried, at most
 * {@link MAX_MANUAL_VERSION_ATTEMPTS} times in total, then {@link ConcurrentModificationError}. Retrying
 * is safe here — and only here — because nothing but the number changes between attempts: no document
 * write, no consumer code. Automatic snapshots are not created through this function; see
 * `operations.ts`, which writes them in the same atomic batch as the document.
 */
export async function createVersion(
  ctx: OperationContext,
  args: CreateVersionArgs
): Promise<Version> {
  const collection = getCollectionOrThrow(ctx, args.collection);
  if (!versionsEnabled(collection)) {
    throw new Error(`Collection '${args.collection}' does not have versions enabled`);
  }

  for (let attempt = 1; ; attempt++) {
    const latest = await readLatestVersionNumber(
      ctx.adapters.database,
      collection,
      args.documentId
    );
    const record = buildVersionRecord({
      documentId: args.documentId,
      versionNumber: latest + 1,
      data: args.data,
      user: args.user ?? null,
      full: false,
      ...(args.autosave !== undefined && { autosave: args.autosave }),
      ...(args.label !== undefined && { label: args.label })
    });

    try {
      const created = await ctx.adapters.database.create(
        versionsCollectionSlug(collection.slug),
        record
      );
      return toVersion(created);
    } catch (err) {
      if (!isVersionIdentityConflict(err, collection)) throw err;
      if (attempt >= MAX_MANUAL_VERSION_ATTEMPTS) {
        throw new ConcurrentModificationError(collection.slug, args.documentId);
      }
    }
  }
}

// --- spec 062: version table, full snapshots, restore diff ---------------------------------------

/** Marker stored in `snapshotFormat` on every automatic snapshot written since spec 062. */
const FULL_SNAPSHOT = 'full';

export function versionsCollectionSlug(collectionSlug: string): string {
  return `_versions_${collectionSlug}`;
}

/**
 * The internal collection that stores a versioned collection's history. The compound unique
 * `(documentId, versionNumber)` index is the version-identity invariant every automatic write relies
 * on for serialization (spec 062 §1/§3); `snapshotFormat` tells a full snapshot from a pre-062 patch.
 */
export function versionCollectionDefinition(collectionSlug: string): CollectionDefinition {
  const fields: Record<string, AnyField> = {
    documentId: defineField.text({ required: true }),
    versionNumber: defineField.number({ required: true }),
    data: defineField.json({ required: true }),
    createdAt: defineField.date({ required: true }),
    createdBy: defineField.text(),
    autosave: defineField.boolean(),
    label: defineField.text(),
    snapshotFormat: defineField.text()
  };
  return {
    slug: versionsCollectionSlug(collectionSlug),
    fields,
    indexes: [{ fields: ['documentId', 'versionNumber'], unique: true }]
  };
}

/** Whether `err` is the version table's `(documentId, versionNumber)` unique index rejecting a write. */
export function isVersionIdentityConflict(err: unknown, collection: CollectionDefinition): boolean {
  return (
    isDbUniqueConstraintError(err) && err.collection === versionsCollectionSlug(collection.slug)
  );
}

/** The highest committed version number of a document, `0` when it has none. */
export async function readLatestVersionNumber(
  database: DatabaseAdapter,
  collection: CollectionDefinition,
  documentId: string
): Promise<number> {
  const [latest] = await database.findMany({
    collection: versionsCollectionSlug(collection.slug),
    where: { documentId },
    sort: 'versionNumber',
    order: 'desc',
    limit: 1
  });
  const value = latest?.versionNumber;
  return typeof value === 'number' ? value : 0;
}

/**
 * The restorable content of a document (spec 062 §5): every field the collection declares — `null`
 * when unset, so restoring can clear it — plus `_status` on a drafts collection. Never `id`,
 * timestamps, `_storageKey` or undeclared keys.
 */
export function buildSnapshot(
  collection: CollectionDefinition,
  content: Record<string, unknown>
): Record<string, unknown> {
  const snapshot: Record<string, unknown> = {};
  for (const name of Object.keys(collection.fields)) {
    snapshot[name] = content[name] ?? null;
  }
  if (collection.drafts === true && content._status !== undefined) {
    snapshot._status = content._status;
  }
  return snapshot;
}

export function buildVersionRecord(input: {
  documentId: string;
  versionNumber: number;
  data: Record<string, unknown>;
  user: CmsUser | null;
  /** `true` for automatic snapshots built with {@link buildSnapshot}. */
  full: boolean;
  autosave?: boolean;
  label?: string;
}): DatabaseRecord {
  return {
    id: crypto.randomUUID(),
    documentId: input.documentId,
    versionNumber: input.versionNumber,
    data: JSON.stringify(input.data),
    createdAt: new Date().toISOString(),
    createdBy: input.user?.id ?? null,
    autosave: input.autosave ?? false,
    ...(input.full && { snapshotFormat: FULL_SNAPSHOT }),
    ...(input.label !== undefined && { label: input.label })
  };
}

/** A version as restore needs it: the public shape plus whether its data is a full snapshot. */
export interface RestorableVersion {
  version: Version;
  full: boolean;
}

/** Raw (trusted, unfiltered) version read for restore — `getVersion` does not expose the format marker. */
export async function readVersionForRestore(
  ctx: OperationContext,
  collection: CollectionDefinition,
  versionId: string
): Promise<RestorableVersion> {
  const record = await ctx.adapters.database.findById(
    versionsCollectionSlug(collection.slug),
    versionId
  );
  if (!record) throw new NotFoundError(`Version '${versionId}' not found`);
  return { version: toVersion(record), full: record.snapshotFormat === FULL_SNAPSHOT };
}

/**
 * What a restore sets (spec 062 §6). A full snapshot sets every *currently* declared field — a field the
 * snapshot lacks did not exist then, so it becomes `null` (and fails current validation if it is now
 * required). A legacy/manual snapshot may be a patch, so only the declared fields it contains are set.
 * System metadata and undeclared keys are dropped either way.
 */
export function restoreTarget(
  collection: CollectionDefinition,
  restorable: RestorableVersion
): Record<string, unknown> {
  const data = restorable.version.data;
  const target: Record<string, unknown> = {};
  for (const name of Object.keys(collection.fields)) {
    if (name in data) target[name] = data[name];
    else if (restorable.full) target[name] = null;
  }
  if (collection.drafts === true && data._status !== undefined) target._status = data._status;
  // Adapter/system metadata is never restorable content (spec 062 §5, spec 063).
  for (const key of FORGE_OWNED_KEYS) delete target[key];
  return target;
}

/** Only the target fields whose value differs from the current document. */
export function diffAgainst(
  target: Record<string, unknown>,
  current: Record<string, unknown>
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(target)) {
    if (!sameValue(value, current[key])) patch[key] = value;
  }
  return patch;
}

function comparable(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(comparable);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, comparable((value as Record<string, unknown>)[key])])
    );
  }
  return value;
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));
}

/** One duplicated version identity found by {@link findDuplicateVersionIdentities}. */
export interface DuplicateVersionIdentity {
  documentId: string;
  versionNumber: number;
  rows: number;
}

const DUPLICATE_SCAN_PAGE = 500;

/**
 * Scans a version table for `(documentId, versionNumber)` pairs held by more than one row — history the
 * pre-062 read-then-insert race could produce, and which blocks the unique index (spec 062 §8). Reads
 * only; never repairs. Pages through the table in identity order with the ordinary adapter API, so it
 * works on every adapter (an upgrade/diagnostic path, not a hot path).
 */
export async function findDuplicateVersionIdentities(
  database: DatabaseAdapter,
  versionsCollection: string
): Promise<DuplicateVersionIdentity[]> {
  const duplicates: DuplicateVersionIdentity[] = [];
  let previous: { documentId: string; versionNumber: number; rows: number } | undefined;

  for (let offset = 0; ; offset += DUPLICATE_SCAN_PAGE) {
    const page = await database.findMany({
      collection: versionsCollection,
      sort: [
        { field: 'documentId', order: 'asc' },
        { field: 'versionNumber', order: 'asc' },
        { field: 'id', order: 'asc' }
      ],
      limit: DUPLICATE_SCAN_PAGE,
      offset
    });

    for (const row of page) {
      const documentId = String(row.documentId);
      const versionNumber = Number(row.versionNumber);
      if (
        previous &&
        previous.documentId === documentId &&
        previous.versionNumber === versionNumber
      ) {
        previous.rows++;
        if (previous.rows === 2) duplicates.push(previous);
      } else {
        previous = { documentId, versionNumber, rows: 1 };
      }
    }
    if (page.length < DUPLICATE_SCAN_PAGE) return duplicates;
  }
}

function toVersion(record: DatabaseRecord): Version {
  const data = typeof record.data === 'string' ? JSON.parse(record.data) : record.data;

  return {
    id: record.id as string,
    documentId: record.documentId as string,
    versionNumber: record.versionNumber as number,
    data: data as Record<string, unknown>,
    createdAt: record.createdAt as string,
    createdBy: (record.createdBy as string) ?? null,
    autosave: (record.autosave as boolean) ?? false,
    ...(record.label !== undefined && { label: record.label as string })
  };
}

export { versionsEnabled, autosaveEnabled };
