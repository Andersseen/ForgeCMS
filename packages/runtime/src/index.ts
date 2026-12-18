export type { AdapterSet, AdapterSetInput, ForgeCmsConfig } from './config.js';
export type { OperationContext } from './context.js';
export { ForgeCmsRuntime, type MigrationReport } from './runtime.js';
export {
  handleList,
  handleRead,
  handleCreate,
  handleUpdate,
  handleDelete,
  handleGlobalRead,
  handleGlobalUpdate,
  handleListVersions,
  handleGetVersion,
  handleRestoreVersion,
  handlePreview,
  type HandlerOptions,
  type UploadLimits,
  UPLOAD_PRESETS,
  EXPECTED_UPDATED_AT_HEADER,
  DEFAULT_LIMIT,
  MAX_LIMIT
} from './handlers.js';

// Serving stored files (spec 040)
export { handleFile, type FileHandlerOptions } from './files.js';
// Durable storage-cleanup intents and their reconciliation (spec 067)
export {
  reconcileStorage,
  DEFAULT_UPLOAD_GRACE_MS,
  type ReconcileStorageOptions,
  type ReconcileStorageReport
} from './storage-intents.js';

// Browser auth foundation: login/signup/logout/me handlers + CSRF (spec 053)
export {
  handleLogin,
  handleLoginCodeRequest,
  handleLoginCodeVerify,
  handleSignup,
  handleBootstrapAdmin,
  BOOTSTRAP_SECRET_HEADER,
  MIN_BOOTSTRAP_SECRET_LENGTH,
  type BootstrapAdminHandlerOptions,
  handleLogout,
  handleLogoutEverywhere,
  handleMe,
  authFailureResponse,
  type AuthHandlerOptions,
  type SignupHandlerOptions,
  type AuthAttempt,
  type AuthAttemptDecision,
  type AuthAttemptThrottle
} from './auth-handlers.js';
export {
  handleListUsers,
  handleCreateUser,
  handleUpdateUser,
  handleDeleteUser,
  type UsersHandlerOptions,
  type UserAdminAuth
} from './users-handlers.js';
export {
  createForgeRouter,
  type ForgeRouter,
  type ForgeRouterOptions,
  type ForgeRouterRequest,
  type ForgeRouterRoutes
} from './router.js';
// Certified login/signup throttles: portable (database) and Cloudflare Rate Limiting bindings (spec 106)
export {
  DatabaseAuthThrottle,
  rateLimitBindingAuthThrottle,
  type AuthThrottleLimit,
  type AuthThrottleLimits,
  type DatabaseAuthThrottleOptions,
  type RateLimitBinding,
  type RateLimitBindingAuthThrottleOptions
} from './auth-throttle.js';
export { assertCsrfSafe } from './csrf.js';
// Bounded JSON bodies for auth routes (spec 069)
export {
  readBoundedJsonObject,
  DEFAULT_AUTH_MAX_BODY_BYTES,
  type ReadBoundedJsonOptions
} from './body.js';

// Field defaults and auto-slugs (spec 040)
export { applyFieldDefaults, applyAutoSlugs } from './defaults.js';

// Local API (spec 019) — the transport-free way to run CMS operations from server code.
export {
  find,
  findByID,
  findOne,
  count,
  create,
  update,
  deleteDocument,
  restoreVersion,
  preview,
  type PaginatedDocs,
  type BaseOperationArgs,
  type FindArgs,
  type FindByIDArgs,
  type FindOneArgs,
  type CountArgs,
  type CreateArgs,
  type UpdateArgs,
  type DeleteArgs,
  type PreviewArgs
} from './operations.js';

// Globals — singleton documents (site-wide config: nav, footer, SEO defaults).
export {
  getGlobal,
  updateGlobal,
  type GlobalBaseArgs,
  type GetGlobalArgs,
  type UpdateGlobalArgs
} from './globals.js';

// Versions — document history, diff, restore. `restoreVersion` itself is exported from
// `operations.js` (spec 058 §2 — it routes through the module's own `update()`).
export {
  listVersions,
  getVersion,
  createVersion,
  versionsEnabled,
  autosaveEnabled,
  type ListVersionsArgs,
  type GetVersionArgs,
  type RestoreVersionArgs,
  type CreateVersionArgs
} from './versions.js';

// Localization — i18n fields, locale resolution, fallback chain.
export {
  resolveLocale,
  getLocalizedValue,
  setLocalizedValue,
  isLocalizedCollection,
  isLocalizedField,
  extractLocaleFromRequest,
  resolveLocalizedDocument,
  storeLocalizedDocument
} from './localization.js';

// Relation integrity — cascade, restrict, set-null on delete.
export {
  findRelationFields,
  findReferencingDocuments,
  checkDeleteRestrictions,
  handleCascadeDelete,
  handleSetNullOnDelete,
  findOrphanedDocuments
} from './relation-integrity.js';
export { validateRelationSchema } from './relation-lifecycle.js';

export {
  ForgeError,
  NotFoundError,
  InvalidInputError,
  InvalidQueryError,
  UnknownFieldError,
  ValidationFailedError,
  UnauthorizedError,
  AccessDeniedError,
  CsrfError,
  UniqueConstraintError,
  AuthManagedCollectionError,
  ConcurrentModificationError,
  PayloadTooLargeError,
  RateLimitedError,
  isForgeError,
  toApiErrorBody,
  type ForgeErrorCode,
  type ForgeApiErrorBody
} from './errors.js';

export { populateRecord, populateRecords } from './populate.js';

// Schema metadata for clients (the admin UI builds its form from this).
export {
  describeCollection,
  describeCollections,
  describeFields,
  describeGlobal,
  describeGlobals,
  type CollectionDescription,
  type GlobalDescription,
  type FieldDescription,
  type BlockDescription
} from './describe.js';

// Access control (spec 020)
export {
  resolveAccess,
  resolveFieldAccess,
  mergeWhere,
  documentMatches,
  type AccessDecision
} from './access.js';

// Hook pipeline (spec 021)
export {
  runBeforeOperationHooks,
  runAfterOperationHooks,
  runBeforeValidateHooks,
  runBeforeChangeHooks,
  runAfterChangeHooks,
  runBeforeReadHooks,
  runAfterReadHooks,
  runBeforeDeleteHooks,
  runAfterDeleteHooks,
  runFieldHooks
} from './hooks.js';

export { filterReadableFields, assertWritableFields, FieldAccessError } from './field-access.js';

export {
  API_KEY_NAME_MAX_LENGTH,
  handleCreateApiKey,
  handleDeleteApiKey,
  handleGetApiKey,
  handleListApiKeys,
  handleRevokeApiKey,
  type ApiKeyAdminGate,
  type ApiKeyHandlerOptions,
  type ApiKeyManagementConfig,
  type ApiKeyManager
} from './api-key-handlers.js';
