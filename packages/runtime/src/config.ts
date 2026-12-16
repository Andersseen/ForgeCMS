import type { CollectionDefinition, CollectionRegistry, GlobalDefinition } from '@forge-cms/core';
import type { DatabaseAdapter } from '@forge-cms/db';
import type { AuthAdapter } from '@forge-cms/auth';
import type { StorageAdapter } from '@forge-cms/storage';

/** The adapters a runtime exposes. `storage` is always present: a text-only configuration gets {@link NO_STORAGE}. */
export interface AdapterSet {
  database: DatabaseAdapter;
  auth: AuthAdapter;
  storage: StorageAdapter;
}

/**
 * The adapters a host supplies (spec 113). `storage` may be omitted when no collection has
 * `upload: true`; a configuration with uploads and no storage is refused when the runtime is created.
 */
export interface AdapterSetInput {
  database: DatabaseAdapter;
  auth: AuthAdapter;
  storage?: StorageAdapter;
}

export interface ForgeCmsConfig<
  TEnv = unknown,
  TCollections extends CollectionRegistry = CollectionDefinition[]
> {
  /** Schema definitions for all collections */
  collections: TCollections;
  /** Singleton documents (site-wide config: nav, footer, SEO defaults). */
  globals?: GlobalDefinition[];
  /** Adapter instances (must be initialised separately or via runtime.init()) */
  adapters: AdapterSetInput;
  /** Cloudflare/environment bindings passed to adapters */
  env?: TEnv;
}
