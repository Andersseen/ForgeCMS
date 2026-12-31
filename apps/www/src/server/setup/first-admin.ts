import type { UsersCollectionAuthAdapter } from '@forge-cms/auth';

export interface FirstAdminEnv {
  FORGE_ADMIN_EMAIL?: string;
  /** Delete this secret once the account exists: it is read only while there are no users. */
  FORGE_ADMIN_PASSWORD?: string;
}

const MIN_LENGTH = 12;

/**
 * Creates the administrator of an installation that has no users (spec 132), from two secrets only the
 * owner of the deployment can set. `bootstrapAdmin` decides "no users" inside the write, so this can never
 * reset a password or add a second administrator. A refusal is logged without either value and never stops
 * the site: its public pages do not depend on this account.
 */
export async function createFirstAdmin(
  auth: UsersCollectionAuthAdapter,
  env: FirstAdminEnv | undefined
): Promise<void> {
  // A pasted value often carries a line break. Spaces inside a passphrase stay.
  const email = env?.FORGE_ADMIN_EMAIL?.trim();
  const password = env?.FORGE_ADMIN_PASSWORD?.replace(/[\r\n]+$/, '');
  if (!email || !password) return;

  try {
    const result =
      password.length < MIN_LENGTH && !(await auth.hasUsers())
        ? { ok: false as const, reason: 'weak-password' }
        : await auth.bootstrapAdmin({ email, password });
    if (!result.ok && result.reason !== 'already-initialized') {
      console.error(`First administrator not created: ${result.reason}`);
    }
  } catch (error) {
    // Only the kind of failure: a message could repeat a value.
    console.error(
      `First administrator not created: ${error instanceof Error ? error.name : 'unknown error'}`
    );
  }
}
